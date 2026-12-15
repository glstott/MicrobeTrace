import { Inject, Injectable, InjectionToken, OnDestroy, Optional } from '@angular/core';
import { merge, Subject, Subscription } from 'rxjs';
import { CommonService } from './common.service';
import { CommonStoreService } from './common-store.services';
import { projectExplicitNetworkGroups } from './network-grouping.model';
import type { CohortEditorDraft } from './analytical-cohorts.model';
import { AnalyticalDraftsService } from './analytical-drafts.service';
import { BUILT_IN_ASSESSMENT_REVISION, createHullAssessments } from './analytical-hulls-assessments.model';
import { HullPolygonAppearance, normalizeHullPolygonAppearance } from './analytical-hulls-appearance.model';
import {
  AnalyticalHullGroup, buildAnalyticalHullGroups, computeHullSummary, HullAnalysisContext,
  HullBaseline, HullCohort, HullCohortMembership, HullCohortDateCriteria, HullCohortSource, HullConfig, HullProvider, HullRendererGroup, HullSelectionMode, HullState, HullSummary, HullWorkspaceRequest,
  hullBaselinesEqual, hullComparableDistances, hullDistanceInputRevision, hullEntityCount, hullKey, hullNodeId, normalizeHullState,
  previewHullConfiguration, validateHullBaseline, validateHullCohorts,
} from './analytical-hulls.model';

export const HULL_PROVIDERS = new InjectionToken<readonly HullProvider[]>('Analytical hull metric providers');
export const HULL_COHORT_SOURCES = new InjectionToken<readonly HullCohortSource[]>('Analytical hull cohort sources');
export interface HullViewBridge {
  regroup?(field: string): Promise<void> | void;
  redraw(): void;
  selection(ids: Set<string>): void;
  focus(ids: string[]): void;
  position(id: string): { x: number; y: number } | undefined;
  updatePosition(id: string, position: { x: number; y: number }): void;
}
interface CohortUndo {
  expected: string;
  cohorts: HullCohort[];
  released: Record<'collapsed' | 'locked' | 'compared', string[]>;
  inspectedId: string;
  label: string;
}

/** Application-wide analysis; renderer connections have a separate lifetime. */
@Injectable({ providedIn: 'root' })
export class AnalyticalHullsService implements OnDestroy {
  state: HullState;
  context: HullAnalysisContext;
  groups: AnalyticalHullGroup[] = [];
  byId = new Map<string, AnalyticalHullGroup>();
  cohortMembershipRevision = 0;
  private cohortMembershipKey = '';
  private recordCohorts = new Map<string, readonly HullCohortMembership[]>();
  private readonly noCohorts: readonly HullCohortMembership[] = [];
  nodes = new Map<string, any>();
  inspectedId = '';
  message = '';
  pendingProviders = new Set<string>();
  projectionNotes = new Map<string, string>();
  readonly changes = new Subject<void>();
  readonly inspectionRequested = new Subject<string>();
  readonly boundaryInspectionRequested = new Subject<readonly string[]>();
  readonly configurationRequested = new Subject<string>();
  readonly workspaceRequested = new Subject<void>();
  readonly networkFocusRequested = new Subject<string>();
  private workspaceRequest?: HullWorkspaceRequest;
  get cohortDrafts(): Map<string, CohortEditorDraft> { return this.drafts.cohortDrafts; }
  cohortEditingId = '';
  private session: any;
  private bridge?: HullViewBridge;
  private subscriptions = new Subscription();
  private cache = new Map<string, HullSummary>();
  private builtInAssessments?: ReturnType<typeof createHullAssessments>;
  private jobs = new Map<string, AbortController>();
  private reads = new Map<string, Promise<void>>();
  private layoutLocks = new Set<string>();
  private defaultsPending = false;
  private distanceLinks: any[] = [];
  private projectedMembers = new Map<string, string[]>();
  private renderedMembers = new Map<string, string[]>();
  private lastAggregatePositions = new Map<string, { x: number; y: number }>();
  private internalRelationships = new Map<string, string[]>();
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  private initialized = false;
  private cohortUndo?: CohortUndo;
  private removedBaseline?: { snapshot: HullBaseline; owner: HullState };
  private readonly namespace = '.analytical-hulls-' + Math.random().toString(36).slice(2);
  constructor(public common: CommonService, private store: CommonStoreService,
    @Optional() @Inject(HULL_PROVIDERS) private providers: readonly HullProvider[] | null,
    @Optional() @Inject(HULL_COHORT_SOURCES) private sources: readonly HullCohortSource[] | null,
    public drafts: AnalyticalDraftsService = new AnalyticalDraftsService()) {
    this.common.cohortFilterResolver = this.resolveCohortFilter;
  }

  /** Resolve applied definitions directly, including before a restored session's first visibility update. */
  private readonly resolveCohortFilter = (groupId: string) => {
    const session = this.common.session, saved = session.state?.['analyticalHulls'];
    const state = saved === this.state ? this.state : normalizeHullState(saved);
    const cohort = this.appliedCohorts(state).find(value =>
      state.datasetId + ':cohort:' + encodeURIComponent(value.id) === groupId);
    return cohort && { label: cohort.name, nodeIds: cohort.nodeIds };
  };

  private appliedCohorts(state: HullState): HullCohort[] {
    const cohorts = state.cohorts.map(c => ({ ...c, id: 'import:' + c.id }));
    (this.sources || []).forEach(source => {
      try { validateHullCohorts([...source.cohorts(this.common.session)]).forEach(c =>
        cohorts.push({ ...c, id: JSON.stringify(['source', source.id, c.id]) })); }
      catch { this.message = 'A shared cohort source is unavailable.'; }
    });
    try { validateHullCohorts((this.common.session as any).investigation?.cohorts || []).forEach(c =>
      cohorts.push({ ...c, id: JSON.stringify(['investigation', c.id]) })); }
    catch { this.message = 'Shared cohorts contain invalid definitions and were not loaded.'; }
    return cohorts;
  }

  showOnlyCohort(groupId: string): boolean {
    this.initialize(); this.sync();
    const group = this.byId.get(groupId);
    if (group?.source !== 'cohort') return false;
    this.common.setCohortFilter({ groupId, label: group.label });
    this.sync(); this.changes.next(); return true;
  }
  clearCohortFilter(updateNetwork = true): void {
    this.common.setCohortFilter(undefined, updateNetwork);
    this.sync(); this.changes.next();
  }

  initialize(): void {
    if (this.initialized || this.disposed) return;
    this.initialized = true;
    const refresh = () => this.schedule();
    this.subscriptions.add(merge(this.store.networkUpdated$, this.store.settingsLoaded$, this.store.clusterUpdate$,
      this.store.styleFileApplied$, this.store.warningsChanged$).subscribe(refresh));
    $(document).on('node-selected' + this.namespace + ' node-visibility' + this.namespace
      + ' network-visuals-updated' + this.namespace, refresh);
    this.sync();
  }
  attach(bridge: HullViewBridge): () => void {
    this.initialize();
    this.bridge = bridge;
    this.sync();
    this.changes.next();
    return () => {
      if (this.bridge !== bridge) return;
      this.bridge = undefined;
      this.projectedMembers.clear(); this.renderedMembers.clear();
      this.lastAggregatePositions.clear(); this.projectionNotes.clear();
      this.changes.next();
    };
  }
  get hasRenderer(): boolean { return !!this.bridge; }
  openWorkspace(request: HullWorkspaceRequest = { task: 'results' }): void {
    this.initialize(); this.workspaceRequest = { ...request }; this.workspaceRequested.next();
  }
  openSelectionCohort(): boolean {
    this.initialize(); this.sync();
    if (!this.selectedOriginalIds().length) return false;
    this.openWorkspace({ task: 'cohorts', createFromSelection: true });
    return true;
  }
  takeWorkspaceRequest(): HullWorkspaceRequest | undefined {
    const request = this.workspaceRequest; this.workspaceRequest = undefined; return request;
  }
  private distanceInputRevision(config: HullConfig): string {
    return hullDistanceInputRevision(this.common.session.data.links || this.distanceLinks, config.distanceField);
  }
  previewConfiguration(config: HullConfig) {
    return previewHullConfiguration({ ...this.context, config, distanceInputRevision: this.distanceInputRevision(config) },
      this.nodes, this.distanceLinks);
  }
  private schedule(): void {
    if (this.disposed || this.timer) return;
    this.timer = setTimeout(() => { this.timer = undefined; this.sync(); this.changes.next(); }, 0);
  }
  sync(): void {
    if (this.disposed) return;
    const session: any = this.common.session;
    if (!session?.data) return;
    if (this.session !== session || this.state !== session.state?.analyticalHulls) {
      this.cancel();
      this.cohortUndo = undefined;
      this.removedBaseline = undefined;
      this.cohortDrafts.clear(); this.cohortEditingId = '';
      this.session = session;
      this.defaultsPending = !session.state?.analyticalHulls;
      try { this.state = normalizeHullState(session.state?.analyticalHulls, session.style?.widgets); }
      catch (error) {
        this.state = normalizeHullState(null, session.style?.widgets);
        this.state.recovery = [{ kind: 'damaged-state', issues: ['Saved analytical settings could not be read: ' + (error as Error).message],
          originalState: session.state?.analyticalHulls ?? null }];
      }
      session.state.analyticalHulls = this.state;
      this.drafts.bindSession(this.state);
      this.context = undefined;
      this.lastAggregatePositions.clear();
    }
    if (this.cohortUndo && this.cohortUndo.expected !== this.localCohortSignature) this.cohortUndo = undefined;
    const widgets = session.style?.widgets || {};
    const original: any[] = session.data.nodes || [];
    if (this.defaultsPending && original.length) {
      const inherited = normalizeHullState(null, widgets).config;
      this.state.config.dateField = inherited.dateField;
      this.state.config.locationField = inherited.locationField;
      this.state.config.distanceMetric = inherited.distanceMetric;
      this.defaultsPending = false;
    }
    this.common.refreshCohortFilter?.();
    const included = new Set<string>(this.common.getVisibleNodes().map(hullNodeId));
    const layers = session.investigation?.edgeLayers || [];
    const links = this.common.getVisibleLinksForCurrentTimeline().filter(l => {
      const origins = Array.isArray(l.origin) ? l.origin : l.origin == null ? [] : [l.origin];
      return included.has(hullNodeId(l.source)) && included.has(hullNodeId(l.target))
        && (!origins.length || origins.some(o => layers.find(layer => layer.source === o)?.enabled !== false));
    });
    const field = String(widgets['polygons-foci'] || 'cluster');
    const scope = {
      threshold: widgets['link-threshold'], metric: widgets['link-sort-variable'],
      layers: session.investigation?.edgeLayers?.map(l => [l.source, l.enabled]) || [],
      filter: session.state.networkSubsetFilter, nearestNeighbor: widgets['link-show-nn'],
      cohortFilter: session.state['analyticalCohortFilter'],
      minimumSize: widgets['cluster-minimum-size'], timelineField: widgets['timeline-date-field'],
      timelineStart: session.state.timeStart, timelineEnd: session.state.timeEnd,
    };
    const cohorts = this.appliedCohorts(this.state);
    const config = this.state.config;
    const fields = [...new Set([field, config.kindField, config.parentField, config.dateField, config.locationField,
      config.quality?.sequenceField,
      ...Object.values(config.idFields), ...config.missingFields.map(f => f.field),
      ...(this.providers || []).flatMap(p => [...p.nodeFields || []])])].filter(Boolean);
    const providerLinkFields = [...new Set((this.providers || []).flatMap(p => [...p.linkFields || []]))];
    const rawDistances = this.common.getAnalyticalHullDistanceLinks();
    const distances = rawDistances.filter(link => {
      const origins = this.common.getLinkDistanceOrigins(link);
      return !origins.length || origins.some(o => layers.find(l => l.source === o)?.enabled !== false);
    });
    const distanceInputRevision = this.distanceInputRevision(config);
    const baseline = this.state.baselines?.find(value => value.id === config.baselineId);
    const revision = hullKey([BUILT_IN_ASSESSMENT_REVISION, config, scope, cohorts, baseline, session.data.nodeFields, distanceInputRevision, [...included].sort(),
      original.map(n => [hullNodeId(n), ...fields.map(f => n[f])]),
      links.map(l => [l.id, hullNodeId(l.source), hullNodeId(l.target), l.origin, l._originAll,
        ...providerLinkFields.map(field => l[field])]),
      distances.map(l => [l.id, hullNodeId(l.source), hullNodeId(l.target), l[config.distanceField], l.distanceOrigins,
        l.distanceMetric, l._investigationDistanceMetric]),
      (this.providers || []).map(p => [p.id, p.revision])]);
    if (this.context?.revision === revision && this.context.nodes === original) return;
    this.cancel();
    this.nodes = new Map(original.map(n => [hullNodeId(n), n]));
    Object.keys(this.state.positions).forEach(id => { if (!this.nodes.has(id)) delete this.state.positions[id]; });
    this.distanceLinks = distances;
    this.context = { revision, distanceInputRevision, nodes: original, links, includedIds: included, config, scope,
      baseline, datasetId: this.state.datasetId, nodeFields: session.data.nodeFields };
    this.builtInAssessments = createHullAssessments(this.context, this.nodes);
    this.groups = buildAnalyticalHullGroups(this.context, field, cohorts, this.state.datasetId);
    this.byId = new Map(this.groups.map(g => [g.id, g]));
    this.rememberComparisonLabels();
    this.lastAggregatePositions.forEach((_, id) => {
      if (!this.byId.has(id.replace(/^hull-aggregate:/, ''))) this.lastAggregatePositions.delete(id);
    });
    this.groups.forEach(g => {
      if (g.source !== 'cohort') {
        try { g.color = (widgets['polygons-color-show'] ? this.common.temp.style.polygonColorMap(g.label) : widgets['polygon-color']) || '#2563eb'; }
        catch { /* Existing palettes may not contain a newly computed cluster yet. */ }
      } else g.color = '#9a45ba';
    });
    const cohortGroups = this.groups.filter(group => group.source === 'cohort');
    const membershipKey = JSON.stringify(cohortGroups.map(group => [group.id, group.label, group.color, group.loadedIds]));
    if (membershipKey !== this.cohortMembershipKey) {
      this.cohortMembershipKey = membershipKey;
      const memberships = new Map<string, HullCohortMembership[]>();
      cohortGroups.forEach(group => group.loadedIds.forEach(id => {
        if (!memberships.has(id)) memberships.set(id, []);
        memberships.get(id)!.push({ id: group.id, label: group.label, color: group.color });
      }));
      this.recordCohorts = memberships;
      this.cohortMembershipRevision++;
    }
    // Changed clusters release constraints. Unresolved comparisons remain visible.
    this.state.collapsed = this.state.collapsed.filter(id => this.byId.has(id));
    this.state.locked = this.state.locked.filter(id => this.byId.has(id));
    const claimed = new Set<string>();
    this.state.collapsed = this.state.collapsed.filter(id => {
      const ids = this.byId.get(id)!.includedIds;
      if (ids.some(n => claimed.has(n))) {
        this.message = 'Membership changed: an overlapping group was expanded.';
        return false;
      }
      ids.forEach(n => claimed.add(n));
      return true;
    });
    this.updateLocks();
    this.changes.next();
  }
  configure(): void {
    const normalized = normalizeHullState(this.state);
    Object.assign(this.state, normalized);
    this.context = undefined;
    this.sync();
    this.bridge?.redraw();
  }
  get polygonAppearance(): HullPolygonAppearance {
    return normalizeHullPolygonAppearance(this.common.session.style.widgets['analytical-group-appearance']);
  }
  get hasVisibleBoundaries(): boolean {
    return this.groups.some(group => group.includedIds.length > 0 && !this.state.collapsed.includes(group.id)
      && (group.source === 'cohort' ? this.state.showCohorts : this.common.session.style.widgets['polygons-show'] === true));
  }
  setPolygonAppearance(change: Partial<HullPolygonAppearance>): void {
    this.common.session.style.widgets['analytical-group-appearance'] = normalizeHullPolygonAppearance({ ...this.polygonAppearance, ...change });
    this.bridge?.redraw(); this.changes.next();
  }
  captureBaseline(name: string): HullBaseline {
    this.sync();
    if (!this.nodes.size) throw new Error('Load original records before capturing a baseline.');
    return this.addBaseline({ id: 'baseline-' + crypto.randomUUID(), name, capturedAt: new Date().toISOString(),
      datasetId: this.state.datasetId, recordIds: [...this.nodes.keys()] });
  }
  addBaseline(value: unknown, expectedState = this.state): HullBaseline {
    this.sync();
    if (expectedState !== this.state) throw new Error('The session changed. Review the baseline before importing.');
    const snapshot = validateHullBaseline(value);
    const existing = this.state.baselines?.find(baseline => baseline.id === snapshot.id);
    if (existing && !hullBaselinesEqual(existing, snapshot))
      throw new Error('A different baseline has this ID. Import it as a new copy instead.');
    if (!existing) {
      this.state.baselines = [...this.state.baselines || [], snapshot]; this.configure();
    }
    return existing || snapshot;
  }
  deleteBaseline(id: string): void {
    const snapshot = this.state.baselines?.find(baseline => baseline.id === id);
    if (!snapshot) return;
    this.removedBaseline = { snapshot, owner: this.state };
    this.state.baselines = this.state.baselines.filter(baseline => baseline.id !== id);
    // Retain the selected ID as unresolved; never silently choose another snapshot.
    this.configure();
  }
  get canUndoBaselineDelete(): boolean {
    return this.removedBaseline?.owner === this.state && !this.state.baselines?.some(baseline => baseline.id === this.removedBaseline.snapshot.id);
  }
  undoBaselineDelete(): void {
    if (!this.canUndoBaselineDelete) return;
    const snapshot = this.removedBaseline.snapshot; this.removedBaseline = undefined; this.addBaseline(snapshot);
  }
  get localCohortSignature(): string { return JSON.stringify(this.state?.cohorts || []); }
  /** Saved memberships use exact original IDs and do not depend on current filters or drafts. */
  cohortsForRecord(id: string): readonly HullCohortMembership[] { return this.recordCohorts.get(id) || this.noCohorts; }
  get cohortUndoLabel(): string { return this.cohortUndo?.label || ''; }
  localCohortGroupId(id: string): string { return this.state.datasetId + ':cohort:' + encodeURIComponent('import:' + id); }
  selectedOriginalIds(): string[] { return [...this.nodes].filter(([, node]) => node.selected === true).map(([id]) => id); }
  createLocalCohort(name: string, nodeIds: string[], dateCriteria?: HullCohortDateCriteria): string {
    this.sync();
    const cohort = { id: 'cohort-' + crypto.randomUUID(), name, nodeIds, ...(dateCriteria ? { dateCriteria } : {}) };
    this.replaceLocalCohorts([...this.state.cohorts, cohort], 'Created ' + name, this.localCohortSignature);
    this.inspectGroup(this.localCohortGroupId(cohort.id));
    return cohort.id;
  }
  updateLocalCohort(cohort: HullCohort, original: HullCohort, expectedState = this.state): void {
    this.sync();
    if (expectedState !== this.state) throw new Error('The session changed. Reload the cohort before editing.');
    const current = this.state.cohorts.find(value => value.id === original.id);
    if (cohort.id !== original.id || !current || JSON.stringify(current) !== JSON.stringify(original))
      throw new Error('This cohort changed. Reload its saved definition before editing.');
    this.replaceLocalCohorts(this.state.cohorts.map(value => value.id === cohort.id ? cohort : value),
      'Updated ' + cohort.name, this.localCohortSignature);
  }
  deleteLocalCohort(original: HullCohort, expectedState = this.state): void {
    this.sync();
    if (expectedState !== this.state) throw new Error('The session changed. Reload the cohort before deleting.');
    const current = this.state.cohorts.find(value => value.id === original.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(original))
      throw new Error('This cohort changed. Reload its saved definition before deleting.');
    this.replaceLocalCohorts(this.state.cohorts.filter(value => value.id !== original.id),
      'Deleted ' + original.name, this.localCohortSignature);
  }
  replaceLocalCohorts(cohorts: HullCohort[], label: string, expected: string, expectedState = this.state): void {
    this.sync();
    if (expectedState !== this.state) throw new Error('The session changed. Review the cohort definitions again.');
    if (expected !== this.localCohortSignature) throw new Error('Local cohorts changed. Review the updated import preview.');
    const next = validateHullCohorts(cohorts);
    if (JSON.stringify(next) === this.localCohortSignature) return;
    const before = validateHullCohorts(this.state.cohorts), inspectedId = this.inspectedId;
    const keys = ['collapsed', 'locked', 'compared'] as const;
    const flags = Object.fromEntries(keys.map(key => [key, [...this.state[key]]])) as CohortUndo['released'];
    this.cohortUndo = undefined;
    this.message = '';
    this.assignLocalCohorts(next);
    const note = this.message;
    this.cohortUndo = { expected: this.localCohortSignature, cohorts: before, inspectedId, label,
      released: Object.fromEntries(keys.map(key => [key, flags[key].filter(id => !this.state[key].includes(id))])) as CohortUndo['released'] };
    this.message = label + '. Undo is available for the most recent cohort change.' + (note ? ' ' + note : '');
    this.changes.next();
  }
  undoCohortChange(): void {
    this.sync();
    const undo = this.cohortUndo;
    if (!undo) return;
    this.cohortUndo = undefined;
    (['collapsed', 'locked', 'compared'] as const).forEach(key => {
      this.state[key] = [...new Set([...this.state[key], ...undo.released[key]])];
    });
    this.message = ''; this.assignLocalCohorts(undo.cohorts);
    if (!this.byId.has(this.inspectedId) && this.byId.has(undo.inspectedId)) this.inspectedId = undo.inspectedId;
    this.message = 'Undid: ' + undo.label + '.' + (this.message ? ' ' + this.message : ''); this.changes.next();
  }
  private assignLocalCohorts(next: HullCohort[]): void {
    const kept = new Set(next.map(cohort => cohort.id));
    const removed = new Set(this.state.cohorts.filter(cohort => !kept.has(cohort.id)).map(cohort => this.localCohortGroupId(cohort.id)));
    (['collapsed', 'locked', 'compared'] as const).forEach(key => this.state[key] = this.state[key].filter(id => !removed.has(id)));
    this.state.cohorts = next;
    this.configure();
    if (!this.byId.has(this.inspectedId)) this.inspectedId = '';
  }
  async setGrouping(field: string): Promise<void> {
    this.common.session.style.widgets['polygons-foci'] = field;
    await this.bridge?.regroup?.(field);
    if (!this.disposed) this.configure();
  }
  async setGroupVisibility(show: boolean): Promise<void> {
    this.common.session.style.widgets['polygons-show'] = show;
    await this.setGrouping(String(this.common.session.style.widgets['polygons-foci'] || 'cluster'));
  }
  inspectGroup(id: string, reveal = false): void {
    if (typeof id !== 'string' || !this.byId.has(id)) return;
    this.inspectedId = id; this.changes.next();
    if (reveal) { this.inspectionRequested.next(id); this.openWorkspace({ task: 'groups' }); }
  }
  inspectBoundaryGroups(ids: readonly string[]): void {
    this.initialize(); this.sync();
    const current = [...new Set(ids)].filter(id => this.byId.has(id));
    if (current.length === 1) this.inspectGroup(current[0], true);
    else if (current.length > 1) this.boundaryInspectionRequested.next(current);
  }
  get inspected(): AnalyticalHullGroup | undefined { return this.byId.get(this.inspectedId); }
  get fields(): string[] { return this.common.session.data.nodeFields || []; }
  distanceValues(id: string): number[] {
    const group = this.byId.get(id);
    return group ? hullComparableDistances(group.includedIds.map(id => this.nodes.get(id)).filter(Boolean),
      this.distanceLinks, this.state.config).values : [];
  }
  counts(group: AnalyticalHullGroup, selected = false, loaded = false) {
    const ids = loaded ? group.loadedIds : group.includedIds;
    return hullEntityCount(selected ? ids.filter(id => this.nodes.get(id)?.selected === true) : ids, this.nodes, this.state.config);
  }
  summary(id: string): HullSummary | undefined {
    const group = this.byId.get(id);
    if (!group || !this.context) return undefined;
    if (this.cache.has(id)) return this.cache.get(id);
    const result = computeHullSummary(this.context, group, this.nodes, this.distanceLinks);
    Object.assign(result.metrics, this.builtInAssessments?.(group, result));
    this.cache.set(id, result);
    // At most 128 full per-group results; comparison summaries are read one page at a time.
    if (this.cache.size > 128) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest); this.jobs.get(oldest)?.abort(); this.jobs.delete(oldest);
      this.pendingProviders.delete(oldest); this.reads.delete(oldest);
    }
    const context = this.context;
    const controller = new AbortController();
    this.jobs.set(id, controller);
    const applicable = (this.providers || []).filter(p => p.metrics.length);
    if (!applicable.length) { this.jobs.delete(id); return result; }
    this.pendingProviders.add(id);
    const read = Promise.allSettled(applicable.map(async provider => {
      const providerController = new AbortController();
      let timer: ReturnType<typeof setTimeout>;
      let abort: () => void;
      try {
        const stopped = new Promise<never>((_, reject) => {
          abort = () => { reject(new Error('Assessment superseded.')); providerController.abort(); };
          controller.signal.addEventListener('abort', abort, { once: true });
          timer = setTimeout(() => { reject(new Error('Shared assessment timed out.')); providerController.abort(); }, 30000);
        });
        const metrics = await Promise.race([provider.analyze(context, group, providerController.signal), stopped]);
        this.sync();
        if (controller.signal.aborted || this.context !== context || this.disposed) return;
        provider.metrics.forEach(key => {
          // Registration order is the explicit authority when integrations overlap.
          if (applicable.find(p => p.metrics.includes(key)) !== provider) return;
          const m = metrics[key];
          const finiteValues = (value: any): boolean => typeof value === 'number' ? Number.isFinite(value)
            : value && typeof value === 'object' ? Object.values(value).every(finiteValues) : true;
          if (!m || !['available', 'partial', 'unavailable', 'not-assessed'].includes(m.status)
            || typeof m.definition !== 'string' || typeof m.unit !== 'string' || !finiteValues(m)
            || (['available', 'partial'].includes(m.status) && m.value == null)
            || (m.assessed !== undefined && m.eligible !== undefined && m.assessed > m.eligible)) {
            result.issues.push(provider.id + ': invalid ' + key + ' result was not used.');
            return;
          }
          result.metrics[key] = { ...m, affectedIds: m.affectedIds?.filter(id => group.includedIds.includes(id)),
            provenance: { providerId: provider.id, providerRevision: provider.revision, inputRevision: context.revision } };
        });
      } catch (error) {
        if (!controller.signal.aborted && this.context === context) result.issues.push(provider.id + ': ' + (error as Error).message);
      } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', abort); }
    })).then(() => {
      if (controller.signal.aborted || this.context !== context || this.disposed) return;
      this.jobs.delete(id); this.pendingProviders.delete(id); this.changes.next();
    });
    this.reads.set(id, read);
    return result;
  }
  async resolvedSummary(id: string): Promise<HullSummary | undefined> {
    const context = this.context, result = this.summary(id);
    await this.reads.get(id);
    if (this.context !== context) throw new Error('Analytical inputs changed during export.');
    return result;
  }
  select(group: AnalyticalHullGroup, add: boolean, loaded: boolean): void {
    this.selectRecords(loaded ? group.loadedIds : group.includedIds, add ? 'add' : 'replace');
  }
  /** Combine exact original IDs with the shared selection, including originals hidden by filters. */
  selectRecords(recordIds: readonly string[], mode: HullSelectionMode = 'replace'): void {
    const matching = new Set(recordIds.filter(id => this.nodes.has(id)));
    const selected = this.selectedOriginalIds();
    const ids = mode === 'replace' ? matching : mode === 'add' ? new Set([...selected, ...matching])
      : new Set(selected.filter(id => mode === 'remove' ? !matching.has(id) : matching.has(id)));
    this.nodes.forEach((n, id) => n.selected = ids.has(id));
    (this.common.session.data.nodeFilteredValues || []).forEach(n => n.selected = ids.has(hullNodeId(n)));
    this.bridge?.selection(ids);
    $(document).trigger('node-selected');
    window.dispatchEvent(new Event('node-selected'));
    this.changes.next();
  }
  toggleCompare(id: string): void {
    if (!this.state.compared.includes(id) && !this.byId.has(id)) return;
    this.state.compared = this.state.compared.includes(id) ? this.state.compared.filter(x => x !== id) : [...this.state.compared, id];
    this.rememberComparisonLabels();
    this.changes.next();
  }
  comparisonLabel(id: string): string {
    return this.byId.get(id)?.label || this.state.comparisonLabels?.[id] || 'Unresolved group';
  }
  private rememberComparisonLabels(): void {
    const labels = Object.create(null);
    this.state.compared.forEach(id => {
      const label = this.byId.get(id)?.label || this.state.comparisonLabels?.[id];
      if (label) labels[id] = label;
    });
    this.state.comparisonLabels = labels;
  }
  replaceComparison(id: string, replacementId: string, expectedState = this.state): boolean {
    this.sync();
    let error = '';
    if (this.state !== expectedState) error = 'The session changed. Choose the comparison replacement again.';
    else if (!this.state.compared.includes(id) || this.byId.has(id)) error = 'This comparison is no longer unresolved. Review the current comparison.';
    else if (!this.byId.has(replacementId)) error = 'That replacement is no longer available. Choose a current group.';
    else if (this.state.compared.includes(replacementId)) error = 'That group is already in the comparison. Choose another group or remove the unresolved comparison.';
    if (error) { this.message = error; this.changes.next(); return false; }
    const previous = this.comparisonLabel(id), replacement = this.byId.get(replacementId)!;
    this.state.compared = this.state.compared.map(value => value === id ? replacementId : value);
    this.rememberComparisonLabels();
    this.message = 'Replaced comparison “' + previous + '” with “' + replacement.label + '”.';
    this.changes.next();
    return true;
  }
  toggleCollapse(group: AnalyticalHullGroup): void {
    if (this.state.collapsed.includes(group.id)) this.state.collapsed = this.state.collapsed.filter(id => id !== group.id);
    else {
      if (!group.includedIds.length) { this.message = 'No included members to collapse.'; return; }
      const members = new Set(group.includedIds);
      const conflict = this.groups.find(g => this.state.collapsed.includes(g.id) && g.includedIds.some(id => members.has(id)));
      if (conflict) { this.message = 'Expand ' + conflict.label + ' before collapsing this overlapping group.'; this.changes.next(); return; }
      this.state.collapsed.push(group.id);
    }
    this.bridge?.redraw(); this.changes.next();
  }
  toggleLock(group: AnalyticalHullGroup): void {
    this.state.locked = this.state.locked.includes(group.id) ? this.state.locked.filter(id => id !== group.id) : [...this.state.locked, group.id];
    this.updateLocks(); this.changes.next();
  }
  focus(group: AnalyticalHullGroup): void { this.bridge?.focus(group.includedIds); }
  private updateLocks(): void {
    this.layoutLocks = new Set(this.groups.filter(g => this.state.locked.includes(g.id)).flatMap(g => g.includedIds));
  }
  lockedIds(): ReadonlySet<string> { return this.layoutLocks; }
  setRenderedMembership(nodes: readonly any[]): void {
    this.renderedMembers.clear();
    nodes.forEach(node => {
      if (Array.isArray(node.collapsedMemberIds)) this.renderedMembers.set(hullNodeId(node), node.collapsedMemberIds);
    });
  }
  isLayoutLocked(id: string): boolean {
    return this.layoutLocks.has(id)
      || (this.projectedMembers.get(id) || this.renderedMembers.get(id) || []).some(member => this.layoutLocks.has(member));
  }
  descriptors(renderedNodes: any[]): HullRendererGroup[] {
    const appearance = this.polygonAppearance;
    const byOriginal = new Map<string, string>();
    const byRenderedId = new Map(renderedNodes.map(n => [hullNodeId(n), n]));
    this.projectionNotes.clear();
    renderedNodes.forEach(n => (n.collapsedMemberIds || [hullNodeId(n)]).forEach(id => byOriginal.set(String(id), hullNodeId(n))));
    return this.groups.filter(g => g.source === 'cohort' ? this.state.showCohorts : this.common.session.style.widgets['polygons-show'] === true)
      .filter(g => !this.state.collapsed.includes(g.id))
      .map((g): HullRendererGroup | null => {
        const projectedIds = [...new Set(g.includedIds.map(id => byOriginal.get(id)).filter(Boolean))];
        const included = new Set(g.includedIds);
        if (projectedIds.some(id => (byRenderedId.get(id)?.collapsedMemberIds || []).some(member => !included.has(String(member))))) {
          this.projectionNotes.set(g.id, 'Some members are inside an aggregate containing other records. Expand that aggregate or disable distance collapse to display this boundary.');
          return null;
        }
        let opacity = 1;
        if (g.source !== 'cohort') {
          const key = g.source === 'cluster' ? String(Number(g.label.replace('Cluster ', '')) - 1) : g.label;
          const widgets = this.common.session.style.widgets;
          try {
            g.color = (widgets['polygons-color-show'] ? this.common.temp.style.polygonColorMap(key) : widgets['polygon-color']) || '#2563eb';
            const configured = Number(this.common.temp.style.polygonAlphaMap(key));
            if (Number.isFinite(configured)) opacity = Math.max(0, Math.min(1, configured));
          } catch { /* New categories may not yet have a palette entry. */ }
        }
        return { id: g.id, label: g.label, color: appearance.colorMode === 'custom' ? appearance.color : g.color, opacity, appearance,
          nodeIds: projectedIds };
      }).filter((g): g is HullRendererGroup => g !== null);
  }
  project(data: { nodes: any[]; links: any[] }): { nodes: any[]; links: any[] } {
    this.sync();
    const collapsed = this.groups.filter(g => this.state.collapsed.includes(g.id) && g.includedIds.length);
    this.projectedMembers.clear();
    if (!collapsed.length) return data;
    const original = new Map(data.nodes.map(n => [hullNodeId(n), n]));
    const rawLinks = new Map(data.links.map((l, i) => [String(l.id ?? 'hull-relationship-' + i), l]));
    const projection = projectExplicitNetworkGroups([...original.keys()],
      [...rawLinks].map(([id, l]) => ({ id, source: hullNodeId(l.source), target: hullNodeId(l.target), directed: !!l.directed, values: l })),
      collapsed.map(g => ({ id: 'hull-aggregate:' + g.id, memberIds: g.includedIds })));
    this.internalRelationships = projection.internalRelationshipIdsByAggregateGroupId;
    const nodes = projection.nodes.map(n => {
      if (n.kind === 'entity') return original.get(n.id);
      const g = collapsed.find(g => 'hull-aggregate:' + g.id === n.id)!;
      const members = n.memberEntityIds.map(id => original.get(id));
      this.projectedMembers.set(n.id, n.memberEntityIds);
      const points = members.map(m => this.bridge?.position(hullNodeId(m)) || m)
        .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
      const p = this.lastAggregatePositions.get(n.id) || { x: points.reduce((a, p) => a + p.x, 0) / (points.length || 1),
        y: points.reduce((a, p) => a + p.y, 0) / (points.length || 1) };
      this.lastAggregatePositions.set(n.id, p);
      return { ...members[0], id: n.id, _id: n.id, ...p, group: undefined, cluster: undefined,
        rendererGroupAggregate: true, rendererGroupId: g.id, isCollapsedAggregate: true,
        collapsedMemberIds: n.memberEntityIds, totalCount: members.length,
        label: g.label + ' (' + (this.counts(g).count ?? 'unavailable') + ' ' + this.state.config.unit + ')',
        nodeSize: 20 * Math.sqrt(members.length), selected: members.every(m => m.selected),
        internalRelationshipIds: this.internalRelationships.get(n.id), counts: [] };
    });
    const links = projection.links.map(l => {
      const result = { ...rawLinks.get(l.memberRelationshipIds[0]),
        id: l.id, source: l.source, target: l.target, memberRelationshipIds: l.memberRelationshipIds,
        relationshipCount: l.relationshipCount, analyticalAggregateLink: true };
      if (l.relationshipCount > 1) {
        ['distance', 'tn93', 'snps', this.state.config.distanceField].forEach(field => delete result[field]);
      }
      return result;
    });
    return { nodes, links };
  }
  moved(id: string, p: { x: number; y: number }): void {
    const members = this.projectedMembers.get(id);
    if (!members) return;
    const prior = this.lastAggregatePositions.get(id);
    if (prior) members.forEach(member => {
      const pos = this.bridge?.position(member) || this.nodes.get(member);
      if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return;
      const next = { x: pos.x + p.x - prior.x, y: pos.y + p.y - prior.y };
      this.state.positions[member] = next; this.bridge?.updatePosition(member, next);
    });
    this.lastAggregatePositions.set(id, { ...p });
  }
  evidence(includeCatalog = true): any {
    return JSON.parse(JSON.stringify({ version: 1, scope: this.context.scope, configuration: this.state.config, revision: this.context.revision,
      baseline: this.context.baseline,
      groups: includeCatalog ? this.groups.map(g => ({ ...g, counts: this.counts(g) })) : undefined, comparisons: this.state.compared,
      comparisonLabels: this.state.comparisonLabels,
      definitions: 'Hull geometry represents membership, not geography, transmission direction, or epidemiological relatedness.' }));
  }
  private cancel(): void {
    this.jobs.forEach(job => job.abort()); this.jobs.clear(); this.reads.clear(); this.pendingProviders.clear(); this.cache.clear();
  }
  ngOnDestroy(): void {
    if (this.common.cohortFilterResolver === this.resolveCohortFilter) this.common.cohortFilterResolver = undefined;
    this.cohortDrafts.clear(); this.cohortEditingId = '';
    this.disposed = true; if (this.timer) clearTimeout(this.timer);
    this.cancel(); this.subscriptions.unsubscribe(); $(document).off(this.namespace);
    this.changes.complete(); this.inspectionRequested.complete(); this.boundaryInspectionRequested.complete(); this.configurationRequested.complete();
    this.workspaceRequested.complete(); this.networkFocusRequested.complete(); this.workspaceRequest = undefined;
    this.bridge = undefined; this.nodes.clear(); this.groups = []; this.byId.clear();
    this.recordCohorts.clear();
    this.projectedMembers.clear(); this.lastAggregatePositions.clear(); this.internalRelationships.clear();
    this.renderedMembers.clear();
    this.layoutLocks.clear();
    this.projectionNotes.clear();
  }
}
