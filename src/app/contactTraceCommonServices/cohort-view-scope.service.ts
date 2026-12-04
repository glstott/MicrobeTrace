import { Injectable, OnDestroy } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { CommonService } from './common.service';
import { AnalyticalHullsService } from './analytical-hulls.service';
import { hullNodeId } from './analytical-hulls.model';

export const COHORT_VIEWS = ['Table', 'Map', 'Epi Curve'] as const;
export type CohortView = typeof COHORT_VIEWS[number];
interface SavedCohortView { groupId: string; label: string; }

/** Destination-specific scopes reference applied cohorts; they never change global filters or selection. */
@Injectable({ providedIn: 'root' })
export class CohortViewScopeService implements OnDestroy {
  readonly changes = new Subject<CohortView>();
  readonly openRequested = new Subject<CohortView>();
  private subscription?: Subscription;
  private session: any;
  private revisions = new Map<CohortView, string>();
  constructor(private hulls: AnalyticalHullsService) {}
  get common(): CommonService { return this.hulls.common; }

  initialize(): void {
    if (this.subscription) return;
    this.hulls.initialize();
    this.subscription = this.hulls.changes.subscribe(() => this.sync());
    this.sync();
  }
  private saved(view: CohortView): SavedCohortView | undefined {
    const scopes = this.common.session?.state?.['analyticalCohortViews'];
    if (scopes == null) return;
    const invalid = { groupId: '', label: 'Unavailable saved cohort' };
    if (typeof scopes !== 'object' || Array.isArray(scopes)) return invalid;
    if (!Object.prototype.hasOwnProperty.call(scopes, view)) return;
    const scope = scopes[view];
    return scope && typeof scope.groupId === 'string' && scope.groupId && typeof scope.label === 'string'
      ? scope : invalid;
  }
  scope(view: CohortView) {
    const saved = this.saved(view); if (!saved) return undefined;
    const group = this.hulls.byId.get(saved.groupId);
    const cohort = group?.source === 'cohort' ? group : undefined;
    return { ...saved, label: cohort?.label || saved.label, available: !!cohort,
      loaded: cohort?.loadedIds.length || 0, included: cohort?.includedIds.length || 0,
      unresolved: cohort?.unresolvedIds.length || 0 };
  }
  private sync(): void {
    if (this.session !== this.common.session) { this.session = this.common.session; this.revisions.clear(); }
    COHORT_VIEWS.forEach(view => {
      const scope = this.scope(view), group = scope && this.hulls.byId.get(scope.groupId);
      if (scope?.available) this.saved(view)!.label = scope.label;
      const shared = this.common.isCohortFilterActive?.();
      const revision = JSON.stringify([scope, group?.loadedIds, (scope || shared) && this.hulls.context?.revision,
        this.common.session.state?.['analyticalCohortFilter']]);
      if (revision !== this.revisions.get(view)) {
        this.revisions.set(view, revision); this.changes.next(view);
      }
    });
  }
  open(view: CohortView, groupId: string): boolean {
    this.initialize(); this.hulls.sync();
    const group = this.hulls.byId.get(groupId);
    if (!group || group.source !== 'cohort' || !COHORT_VIEWS.includes(view)) return false;
    this.write(view, { groupId, label: group.label });
    this.openRequested.next(view); return true;
  }
  clear(view: CohortView): void { this.write(view, undefined); }
  private write(view: CohortView, scope?: SavedCohortView): void {
    const state = this.common.session.state as any, previous = state.analyticalCohortViews;
    const scopes = previous && typeof previous === 'object' && !Array.isArray(previous) ? { ...previous }
      : previous == null ? {} : Object.fromEntries(COHORT_VIEWS.map(name => [name, { groupId: '', label: 'Unavailable saved cohort' }]));
    if (scope) scopes[view] = scope; else delete scopes[view];
    state.analyticalCohortViews = scopes; this.sync();
  }
  nodes<T>(view: CohortView, nodes: T[]): T[] {
    const saved = this.saved(view); if (!saved) return nodes;
    const group = this.hulls.byId.get(saved.groupId);
    const ids = new Set(group?.source === 'cohort' ? group.loadedIds : []);
    return nodes.filter(node => ids.has(hullNodeId(node)));
  }
  links<T extends { source: any; target: any }>(view: CohortView, links: T[]): T[] {
    if (!this.saved(view)) return links;
    const ids = new Set(this.nodes(view, this.common.getVisibleNodes()).map(hullNodeId));
    return links.filter(link => ids.has(hullNodeId(link.source)) && ids.has(hullNodeId(link.target)));
  }
  suggestedDateField(view: CohortView): string {
    const scope = this.scope(view); if (!scope?.available) return '';
    const group = this.hulls.byId.get(scope.groupId);
    const cohort = this.hulls.state.cohorts.find(value => 'import:' + value.id === group?.sourceId);
    const field = cohort?.dateCriteria?.field || this.hulls.state.config.dateField;
    return this.common.session.data.nodeFields.includes(field) ? field : '';
  }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); this.changes.complete(); this.openRequested.complete(); }
}
