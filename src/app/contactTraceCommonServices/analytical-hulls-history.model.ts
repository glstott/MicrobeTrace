import { AnalyticalHullGroup, HullAnalysisContext, HullConfig, HullSummary, hullMetricText, normalizeHullState, parseExactHullDate } from './analytical-hulls.model';
import type { HullResultPlot } from './analytical-hulls-results.model';
import { buildHullMetadataPlots, hullMetadataKind, hullPlotPercentage } from './analytical-hulls-comparison.model';

export const HULL_HISTORY_KEY = 'analyticalGroupSnapshots';
export const HULL_SNAPSHOT_FORMAT = 'microbetrace-analytical-snapshot';
export const HULL_SNAPSHOT_MAX_BYTES = 10 * 1024 * 1024;
export const HULL_HISTORY_MAX_BYTES = 100 * 1024 * 1024;
export const HULL_HISTORY_MAX_SNAPSHOTS = 100;
export const HULL_SNAPSHOT_NAME_LIMIT = 200;
export interface HullHistoricalGroup { group: AnalyticalHullGroup; summary: HullSummary; }
export interface HullHistoricalSnapshot {
  version: 1; id: string; name: string; capturedAt: string;
  context: { datasetId: string; revision: string; config: HullConfig; scope: Record<string, unknown>;
    includedPopulationIds: string[]; fields: string[]; datePolicy: 'calendar-utc-v2' };
  groups: HullHistoricalGroup[];
  records: { id: string; values: Record<string, unknown> }[];
}
export interface HullSnapshotDifference {
  available: boolean; reason: string; warnings: string[]; membership: HullResultPlot;
  summaries: { id: string; label: string; before: string; after: string; difference: number | null; unit: string; detail: string }[];
}
const object = (value: any) => value && typeof value === 'object' && !Array.isArray(value);
function ids(value: any, name: string): string[] {
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string' || !id.trim()) || new Set(value).size !== value.length)
    throw new Error(name + ' must contain unique, nonblank original IDs.');
  return [...value];
}
export function cloneHullSnapshotValue<T>(value: T): T { return JSON.parse(JSON.stringify(value)); }

/** JSON object order is not part of a historical analytical definition. */
function sameHistoricalValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((value, index) => sameHistoricalValue(value, right[index]));
  if (!object(left) || !object(right)) return false;
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>, keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b, key)
    && sameHistoricalValue(a[key], b[key]));
}

/** Validate imported/session history without repairing away historical evidence. */
export function validateHullHistoricalSnapshot(raw: unknown): HullHistoricalSnapshot {
  const text = JSON.stringify(raw);
  if (!text || new TextEncoder().encode(JSON.stringify({ format: HULL_SNAPSHOT_FORMAT, version: 1, snapshot: raw })).length > HULL_SNAPSHOT_MAX_BYTES)
    throw new Error('Each snapshot must be at most 10 MB including its JSON envelope.');
  const value = JSON.parse(text);
  if (!object(value) || value.version !== 1 || typeof value.id !== 'string' || !value.id.trim()
    || typeof value.name !== 'string' || !value.name.trim()) throw new Error('Unsupported or incomplete analytical snapshot.');
  const captured = typeof value.capturedAt === 'string' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.capturedAt) ? parseExactHullDate(value.capturedAt) : null;
  if (!captured || captured.dateOnly) throw new Error('Snapshot capture time must include a timezone.');
  const context = value.context;
  if (!object(context) || typeof context.datasetId !== 'string' || !context.datasetId.trim() || typeof context.revision !== 'string'
    || context.datePolicy !== 'calendar-utc-v2' || !object(context.config) || !object(context.scope)) throw new Error('Snapshot analytical context is missing or unsupported.');
  const config = normalizeHullState({ version: 1, datasetId: context.datasetId, config: context.config });
  if (config.recovery?.length) throw new Error('Snapshot configuration is damaged; historical inputs were not changed or applied.');
  ids(context.includedPopulationIds, 'Snapshot population'); ids(context.fields, 'Snapshot fields');
  if (!Array.isArray(value.groups) || !value.groups.length || value.groups.length > 100) throw new Error('Snapshots need 1–100 resolved groups.');
  if (!Array.isArray(value.records)) throw new Error('Snapshot historical field values are missing.');
  const records = new Set<string>(), fields = new Set<string>(context.fields);
  value.records.forEach(record => {
    if (!object(record) || typeof record.id !== 'string' || !record.id.trim() || records.has(record.id) || !object(record.values)
      || Object.keys(record.values).some(field => !fields.has(field))) throw new Error('Snapshot has invalid or duplicate historical records.');
    if (context.fields.some(field => !Object.prototype.hasOwnProperty.call(record.values, field)))
      throw new Error('Snapshot historical records must contain every captured field; use null for missing observations.');
    records.add(record.id);
  });
  const groupIds = new Set<string>(), population = new Set(context.includedPopulationIds);
  value.groups.forEach(entry => {
    const group = entry?.group, summary = entry?.summary;
    if (!object(group) || typeof group.id !== 'string' || !group.id || groupIds.has(group.id) || typeof group.label !== 'string'
      || !['metadata', 'cluster', 'cohort'].includes(group.source) || !object(summary) || summary.groupId !== group.id
      || summary.revision !== context.revision || !object(summary.metrics) || !Array.isArray(summary.issues)) throw new Error('Snapshot group or frozen summary is invalid.');
    groupIds.add(group.id);
    const loaded = new Set(ids(group.loadedIds, 'Loaded membership'));
    ids(group.unresolvedIds, 'Unresolved membership');
    ids(group.includedIds, 'Included membership').forEach(id => {
      if (!loaded.has(id) || !records.has(id) || !population.has(id)) throw new Error('Snapshot membership lacks its historical record or population context.');
    });
    Object.values(summary.metrics).forEach((metric: any) => {
      if (!object(metric) || !['available', 'partial', 'unavailable', 'not-assessed'].includes(metric.status)
        || typeof metric.unit !== 'string' || typeof metric.definition !== 'string') throw new Error('Snapshot contains an invalid frozen metric.');
    });
  });
  return { ...value, name: value.name.trim(), capturedAt: captured.iso };
}

/** Compare exact historical memberships; current data is used only by selection actions in the UI. */
export function compareHullHistoricalSnapshots(before?: HullHistoricalSnapshot, after?: HullHistoricalSnapshot,
  beforeGroupId = '', afterGroupId = '', allowForeign = false, metadataField = ''): HullSnapshotDifference {
  const membership: HullResultPlot = { id: 'snapshot-membership', title: 'Changes in included original records', kind: 'bar', unit: 'original records', categoryLabel: 'Membership status', rows: [],
    action: 'select-records', empty: '', note: 'Uses memberships frozen at capture time. Removed records can be absent from the currently loaded or included data.' };
  const result: HullSnapshotDifference = { available: false, reason: '', warnings: [], membership, summaries: [] };
  const old = before?.groups.find(entry => entry.group.id === beforeGroupId), next = after?.groups.find(entry => entry.group.id === afterGroupId);
  if (!before || !after || !old || !next) { result.reason = 'Choose two saved snapshots and a group from each. Groups are matched only by exact identity, never by name.'; return result; }
  if (before.id === after.id) { result.reason = 'Choose two different snapshots.'; return result; }
  if (before.context.datasetId !== after.context.datasetId && !allowForeign) { result.reason = 'These snapshots use different datasets. Confirm that original IDs identify the same records before comparing.'; return result; }
  if (before.context.datasetId !== after.context.datasetId) result.warnings.push('Different datasets: membership differences assume stable original record IDs.');
  if (before.capturedAt > after.capturedAt) result.warnings.push('The “before” snapshot was captured after the “after” snapshot; differences follow the chosen direction.');
  const sameConfig = sameHistoricalValue(before.context.config, after.context.config);
  if (!sameConfig) result.warnings.push('Analytical configuration changed. Summary differences may reflect changed definitions; numerical deltas are withheld.');
  if (!sameHistoricalValue(before.context.scope, after.context.scope)
    || JSON.stringify([...before.context.includedPopulationIds].sort()) !== JSON.stringify([...after.context.includedPopulationIds].sort()))
    result.warnings.push('Included population or filters changed. Membership differences describe the saved scopes, not necessarily new or deleted records.');
  if (old.group.id !== next.group.id) result.warnings.push('Different group identities were explicitly chosen; labels are descriptive only.');
  const a = new Set(old.group.includedIds), b = new Set(next.group.includedIds), union = new Set([...a, ...b]);
  const sets = [['Retained', [...a].filter(id => b.has(id))], ['Added', [...b].filter(id => !a.has(id))], ['Removed', [...a].filter(id => !b.has(id))]] as const;
  membership.rows = sets.map(([label, affectedIds]) => ({ id: label.toLowerCase(), label, value: affectedIds.length, total: union.size, affectedIds,
    detail: before.name + ' → ' + after.name + '. Share uses the union of both included memberships (' + union.size + ' originals).',
    exportValues: { before_snapshot_id: before.id, after_snapshot_id: after.id, before_group_id: old.group.id, after_group_id: next.group.id,
      before_included: a.size, after_included: b.size, original_ids_json: JSON.stringify(affectedIds) } }));
  result.summaries = [{ id: 'included-records', label: 'Included original records', before: String(a.size), after: String(b.size),
    difference: b.size - a.size, unit: 'original records', detail: 'Exact saved membership sizes.' }];
  const keys = new Set([...Object.keys(old.summary.metrics), ...Object.keys(next.summary.metrics)]);
  const labels: Record<string, string> = { size: 'Included size', dates: 'Date range', locations: 'Location composition', distance: 'Complete-pair median',
    knownDistance: 'Available-pair median', missingness: 'Missingness by field', growthDated: 'Dated growth', growthObserved: 'Newly observed records', qc: 'Data quality checks' };
  keys.forEach(id => {
    const left = old.summary.metrics[id], right = next.summary.metrics[id];
    const valid = (metric: typeof left) => metric && ['available', 'partial'].includes(metric.status) && typeof metric.value === 'number' && Number.isFinite(metric.value);
    const sameDefinition = left?.definition === right?.definition && left?.provenance?.providerId === right?.provenance?.providerId
      && left?.provenance?.providerRevision === right?.provenance?.providerRevision;
    result.summaries.push({ id, label: labels[id] || id, before: hullMetricText(left), after: hullMetricText(right),
      unit: !left || !right ? 'Not captured in both snapshots' : left.unit === right.unit ? left.unit : 'Units changed',
      difference: sameConfig && sameDefinition && valid(left) && valid(right) && left.unit === right.unit ? right.value - left.value : null,
      detail: 'Before: ' + (left?.status || 'not captured') + (left?.eligible !== undefined ? ' · ' + (left.assessed ?? 0) + '/' + left.eligible + ' assessed' : '')
        + (left?.reason ? ' · ' + left.reason : '') + '\nAfter: ' + (right?.status || 'not captured')
        + (right?.eligible !== undefined ? ' · ' + (right.assessed ?? 0) + '/' + right.eligible + ' assessed' : '') + (right?.reason ? ' · ' + right.reason : '') });
  });
  if (metadataField) {
    if (!before.context.fields.includes(metadataField) || !after.context.fields.includes(metadataField)) {
      result.warnings.push('Field “' + metadataField + '” was not captured in both snapshots. Its historical comparison is unavailable.');
    } else {
      const populations = [before, after].map((snapshot, index) => {
        const group = [old, next][index].group;
        const nodes = new Map(snapshot.records.map(record => [record.id, { ...record.values, id: record.id }]));
        const context: HullAnalysisContext = { revision: snapshot.context.revision, datasetId: snapshot.context.datasetId, config: snapshot.context.config,
          scope: snapshot.context.scope, nodes: [...nodes.values()], includedIds: new Set(group.includedIds), nodeFields: snapshot.context.fields, links: [] };
        return { nodes, context, group };
      });
      const combined = new Map(populations.flatMap((population, index) => [...population.nodes]
        .filter(([id]) => population.context.includedIds.has(id)).map(([id, node]) => [index + ':' + id, node] as const)));
      const kind = hullMetadataKind({ ...populations[0].context, includedIds: new Set(combined.keys()) }, combined, metadataField);
      const plots = populations.map(population => buildHullMetadataPlots(population.context, [population.group], population.nodes,
        { metadataField, metadataKind: kind, valueMode: 'counts' })[0]);
      const rowKey = (row: typeof plots[0]['rows'][0]) => row.id || row.label;
      const entries = plots.map(plot => new Map(plot.rows.map(row => [rowKey(row), row])));
      const rowIds = new Set([...entries[0].keys(), ...entries[1].keys()]);
      rowIds.forEach(id => {
        const a = entries[0].get(id), b = entries[1].get(id), numeric = kind === 'numeric';
        const left = numeric ? a?.value ?? null : a?.value ?? 0, right = numeric ? b?.value ?? null : b?.value ?? 0;
        const leftShare = hullPlotPercentage({ value: left, total: old.group.includedIds.length, label: '', detail: '' });
        const rightShare = hullPlotPercentage({ value: right, total: next.group.includedIds.length, label: '', detail: '' });
        const show = (value: number | null, total: number, share: number | null) => numeric ? value === null ? 'Unavailable' : String(value)
          : value + '/' + total + (share === null ? ' (share unavailable)' : ' (' + Number(share.toFixed(2)) + '%)');
        result.summaries.push({ id: 'snapshot-metadata:' + JSON.stringify([metadataField, id]), label: metadataField + ' · ' + (a?.label || b?.label),
          before: show(left, old.group.includedIds.length, leftShare), after: show(right, next.group.includedIds.length, rightShare),
          difference: !sameConfig ? null : numeric ? left !== null && right !== null ? right - left : null
            : leftShare !== null && rightShare !== null ? rightShare - leftShare : null,
          unit: numeric ? metadataField : 'percentage points',
          detail: 'Computed exclusively from captured field values. Automatic interpretation across both saved groups: ' + kind
            + '. Before: ' + plots[0].note + '\nAfter: ' + plots[1].note });
      });
    }
  }
  result.available = true; return result;
}
