import { Inject, Injectable, InjectionToken, Optional } from '@angular/core';
import { AnalyticalHullsService } from './analytical-hulls.service';
import { HullSummary, hullKey } from './analytical-hulls.model';
import { hullMetadataSignature } from './analytical-hulls-comparison.model';
import { cloneHullSnapshotValue, HULL_HISTORY_KEY, HULL_HISTORY_MAX_BYTES, HULL_HISTORY_MAX_SNAPSHOTS, HULL_SNAPSHOT_FORMAT, HULL_SNAPSHOT_MAX_BYTES, HULL_SNAPSHOT_NAME_LIMIT, HullHistoricalSnapshot, validateHullHistoricalSnapshot } from './analytical-hulls-history.model';

export interface HullHistoryLimits { maxBytes: number; maxSnapshots: number; }
export const DEFAULT_HULL_HISTORY_LIMITS: HullHistoryLimits = Object.freeze({ maxBytes: HULL_HISTORY_MAX_BYTES, maxSnapshots: HULL_HISTORY_MAX_SNAPSHOTS });
export const HULL_HISTORY_LIMITS = new InjectionToken<HullHistoryLimits>('Analytical snapshot history limits', { providedIn: 'root', factory: () => DEFAULT_HULL_HISTORY_LIMITS });
const jsonBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
const historyEnvelopeBytes = jsonBytes({ version: 1, snapshots: [] });
const snapshotEnvelopeBytes = jsonBytes({ format: HULL_SNAPSHOT_FORMAT, version: 1, snapshot: {} }) - 2;
function freezeHistoryValue<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeHistoryValue); Object.freeze(value);
  }
  return value;
}

@Injectable({ providedIn: 'root' })
export class AnalyticalHullHistoryService {
  private owner?: object;
  private raw?: unknown;
  private cached: readonly HullHistoricalSnapshot[] = [];
  private sizes = new WeakMap<HullHistoricalSnapshot, number>();
  private storedBytes = historyEnvelopeBytes;
  private deleted?: { snapshot: HullHistoricalSnapshot; index: number; previousBytes: number; previousCount: number };
  private readonly limits: HullHistoryLimits;
  constructor(private hulls: AnalyticalHullsService, @Optional() @Inject(HULL_HISTORY_LIMITS) limits?: HullHistoryLimits) {
    this.limits = limits || DEFAULT_HULL_HISTORY_LIMITS;
  }
  snapshots(): readonly HullHistoricalSnapshot[] {
    const owner = this.hulls.common.session.state, raw = owner[HULL_HISTORY_KEY];
    if (this.owner === owner && this.raw === raw) return this.cached;
    // Undo belongs to this exact session/history, never an incoming replacement.
    this.deleted = undefined;
    let snapshots: HullHistoricalSnapshot[] = [];
    if (raw != null) {
      if (raw.version !== 1 || !Array.isArray(raw.snapshots)) throw new Error('Saved snapshot history is unreadable or uses an unsupported version. The original history has been preserved.');
      snapshots = raw.snapshots.map(validateHullHistoricalSnapshot);
      if (new Set(snapshots.map(snapshot => snapshot.id)).size !== snapshots.length) throw new Error('Saved snapshot IDs conflict. The original history has been preserved.');
    }
    freezeHistoryValue(raw);
    this.owner = owner; this.raw = raw; this.cached = freezeHistoryValue(snapshots);
    this.storedBytes = raw == null ? historyEnvelopeBytes : jsonBytes(raw); return this.cached;
  }
  private rawBytes(snapshot: HullHistoricalSnapshot): number {
    let bytes = this.sizes.get(snapshot);
    if (bytes === undefined) { bytes = jsonBytes(snapshot); this.sizes.set(snapshot, bytes); }
    return bytes;
  }
  snapshotBytes(snapshot: HullHistoricalSnapshot): number { return this.rawBytes(snapshot) + snapshotEnvelopeBytes; }
  private historyBytes(snapshots: readonly HullHistoricalSnapshot[]): number {
    return historyEnvelopeBytes + snapshots.reduce((total, snapshot) => total + this.rawBytes(snapshot), 0) + Math.max(0, snapshots.length - 1);
  }
  usage() {
    const snapshots = this.snapshots(), bytes = this.storedBytes;
    return { count: snapshots.length, bytes, ...this.limits, overLimit: snapshots.length > this.limits.maxSnapshots || bytes > this.limits.maxBytes };
  }
  deletedSnapshot(): HullHistoricalSnapshot | undefined { this.snapshots(); return this.deleted?.snapshot; }
  private commit(snapshots: readonly HullHistoricalSnapshot[], ceiling: HullHistoryLimits = this.limits): void {
    const bytes = this.historyBytes(snapshots);
    if (snapshots.length > ceiling.maxSnapshots || bytes > ceiling.maxBytes)
      throw new Error('Snapshot history is full. Export and delete saved snapshots before adding or restoring more.');
    const owner = this.hulls.common.session.state;
    const raw = freezeHistoryValue({ version: 1, snapshots: [...snapshots] });
    owner[HULL_HISTORY_KEY] = raw; this.owner = owner; this.raw = raw; this.cached = raw.snapshots;
    this.storedBytes = bytes;
    this.hulls.changes.next();
  }
  rename(id: string, name: string): HullHistoricalSnapshot {
    const snapshots = this.snapshots(), current = snapshots.find(snapshot => snapshot.id === id);
    if (!current) throw new Error('This snapshot is no longer available.');
    const trimmed = this.name(name);
    if (trimmed === current.name) return current;
    const next = { ...current, name: trimmed };
    this.sizes.set(next, this.rawBytes(current) + jsonBytes(trimmed) - jsonBytes(current.name));
    if (this.snapshotBytes(next) > HULL_SNAPSHOT_MAX_BYTES) throw new Error('Each snapshot must be at most 10 MB including its JSON envelope.');
    const usage = this.usage();
    // Existing oversized histories remain manageable, but cannot grow further.
    this.commit(snapshots.map(snapshot => snapshot === current ? next : snapshot), {
      maxBytes: Math.max(this.limits.maxBytes, usage.bytes), maxSnapshots: Math.max(this.limits.maxSnapshots, usage.count),
    });
    return next;
  }
  remove(id: string): HullHistoricalSnapshot {
    const snapshots = this.snapshots(), index = snapshots.findIndex(snapshot => snapshot.id === id);
    if (index < 0) throw new Error('This snapshot is no longer available.');
    const usage = this.usage(), previous = this.deleted;
    this.deleted = { snapshot: snapshots[index], index, previousBytes: usage.bytes, previousCount: usage.count };
    try {
      this.commit(snapshots.filter(snapshot => snapshot.id !== id), {
        maxBytes: Math.max(this.limits.maxBytes, usage.bytes), maxSnapshots: Math.max(this.limits.maxSnapshots, usage.count),
      });
    } catch (error) { this.deleted = previous; throw error; }
    return snapshots[index];
  }
  undoDelete(): HullHistoricalSnapshot {
    const snapshots = this.snapshots(), deleted = this.deleted;
    if (!deleted) throw new Error('There is no snapshot deletion to undo in this session.');
    const existing = snapshots.find(snapshot => snapshot.id === deleted.snapshot.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(deleted.snapshot))
      throw new Error('A different snapshot already has this ID. Existing history was preserved; the deleted snapshot can still be downloaded.');
    const next = [...snapshots];
    if (!existing) next.splice(Math.min(deleted.index, next.length), 0, deleted.snapshot);
    // Recovery may return a legacy history to its previous size, but cannot use
    // Undo plus intervening captures/imports to bypass the storage limit.
    const ceiling = { maxBytes: Math.max(this.limits.maxBytes, deleted.previousBytes), maxSnapshots: Math.max(this.limits.maxSnapshots, deleted.previousCount) };
    const previous = this.deleted; this.deleted = undefined;
    try { this.commit(next, ceiling); } catch (error) { this.deleted = previous; throw error; }
    return existing || deleted.snapshot;
  }
  private name(value: string): string {
    const name = value.trim();
    if (!name) throw new Error('Give the snapshot a name.');
    if (name.length > HULL_SNAPSHOT_NAME_LIMIT) throw new Error('Snapshot names must be at most 200 characters.');
    return name;
  }
  private append(snapshot: HullHistoricalSnapshot): HullHistoricalSnapshot {
    const snapshots = this.snapshots(), existing = snapshots.find(value => value.id === snapshot.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(snapshot)) throw new Error('A different snapshot already has this ID. Existing history was preserved.');
    if (existing) return existing;
    this.commit([...snapshots, snapshot]); return snapshot;
  }
  importSnapshot(value: unknown): HullHistoricalSnapshot { this.hulls.sync(); return this.append(validateHullHistoricalSnapshot(value)); }
  async capture(name: string, metadataField = '', signal?: AbortSignal): Promise<HullHistoricalSnapshot> {
    this.hulls.sync(); this.snapshots();
    const snapshotName = this.name(name);
    const usage = this.usage();
    if (usage.count >= usage.maxSnapshots || usage.bytes >= usage.maxBytes)
      throw new Error('Snapshot history is full. Export and delete saved snapshots before adding more.');
    if (metadataField && !this.hulls.fields.includes(metadataField) && ![...this.hulls.nodes.values()].some(node => Object.prototype.hasOwnProperty.call(node, metadataField)))
      throw new Error('The additional field is not currently loaded. Choose a loaded field or clear it before capturing.');
    const owner = this.hulls.state, sessionState = this.hulls.common.session.state, context = this.hulls.context;
    const ids = [...owner.compared], groups = ids.map(id => this.hulls.byId.get(id));
    if (!groups.length || groups.length > 100 || groups.some(group => !group)) throw new Error('Choose 1–100 resolved comparison groups before saving a snapshot.');
    const signature = () => hullKey(ids.map(id => this.hulls.byId.get(id)));
    const membershipSignature = signature(), metadataSignature = hullMetadataSignature(context, this.hulls.nodes, metadataField);
    const fields = [...new Set([context.config.dateField, context.config.locationField, context.config.kindField, context.config.parentField,
      ...Object.values(context.config.idFields), ...context.config.missingFields.map(field => field.field), metadataField].filter((field): field is string => !!field))];
    const members = new Set(groups.flatMap(group => group!.includedIds));
    const snapshot: HullHistoricalSnapshot = cloneHullSnapshotValue({ version: 1, id: 'snapshot-' + crypto.randomUUID(), name: snapshotName, capturedAt: new Date().toISOString(),
      context: { datasetId: owner.datasetId, revision: context.revision, config: context.config, scope: context.scope,
        includedPopulationIds: [...context.includedIds], fields, datePolicy: 'calendar-utc-v2' }, groups: [],
      records: [...members].map(id => ({ id, values: Object.fromEntries(fields.map(field => [field, this.hulls.nodes.get(id)?.[field] ?? null])) })) });
    const frozenGroups = cloneHullSnapshotValue(groups);
    for (const group of frozenGroups) {
      if (signal?.aborted) throw new Error('Snapshot capture cancelled.');
      const summary = await new Promise<HullSummary | undefined>((resolve, reject) => {
        const cancelled = () => { signal?.removeEventListener('abort', cancelled); reject(new Error('Snapshot capture cancelled.')); };
        if (signal?.aborted) { cancelled(); return; }
        signal?.addEventListener('abort', cancelled, { once: true });
        this.hulls.resolvedSummary(group!.id).then(value => { signal?.removeEventListener('abort', cancelled); resolve(value); },
          error => { signal?.removeEventListener('abort', cancelled); reject(error); });
      });
      this.hulls.sync();
      if (signal?.aborted || this.hulls.state !== owner || this.hulls.common.session.state !== sessionState || this.hulls.context !== context
        || signature() !== membershipSignature || JSON.stringify(owner.compared) !== JSON.stringify(ids)
        || hullMetadataSignature(context, this.hulls.nodes, metadataField) !== metadataSignature || summary?.revision !== context.revision)
        throw new Error('Analysis changed during capture. Review the current groups and capture again.');
      snapshot.groups.push({ group: group!, summary: cloneHullSnapshotValue(summary) });
    }
    return this.append(validateHullHistoricalSnapshot(snapshot));
  }
}
