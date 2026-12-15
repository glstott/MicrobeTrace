import { CommonModule } from '@angular/common';
import { CohortViewActionsComponent } from '../shared/cohort-view-controls.component';
import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseComponentDirective } from '@app/base-component.directive';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullGroup, HullMetric, HullSelectionMode, HullSummary, HullWorkspaceTask, hullMetricText } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { buildHullComparisonPlots, buildHullResultPlots, HullDateInterval, HullResultPlot, HullResultRow } from '@app/contactTraceCommonServices/analytical-hulls-results.model';
import { ComponentContainer } from 'golden-layout';
import { Subscription } from 'rxjs';
import type { HullResultsExportSource } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';
import { AnalyticalHullInspectorComponent } from '../TwoDComponent/analytical-hull-inspector.component';
import { HULL_OVERVIEW_COLUMNS, HullOverviewKey, HullOverviewMetrics, HullOverviewSort, hullOverviewMetrics, sortHullOverview } from '@app/contactTraceCommonServices/analytical-hulls-overview.model';
import { DEFAULT_HULL_RESULTS_VIEW_PREFERENCES, HULL_RESULTS_VIEW_PREFERENCES_KEY, normalizeHullResultsViewPreferences } from '@app/contactTraceCommonServices/analytical-hulls-view-preferences.model';
import { HullMetadataKind, HullResultValueMode, hullMetadataSignature, hullPlotDisplayValue } from '@app/contactTraceCommonServices/analytical-hulls-comparison.model';
import { AnalyticalFieldSelectComponent } from '../TwoDComponent/analytical-field-select.component';
import { AnalyticalGroupComparisonsComponent } from './analytical-group-comparisons.component';
import { AnalyticalGroupHistoryComponent } from './analytical-group-history.component';
import { HullHistoryViewPreferences, normalizeHullHistoryViewPreferences } from '@app/contactTraceCommonServices/analytical-hulls-view-preferences.model';

@Component({
  selector: 'app-analytical-hulls-results', standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [CommonModule, FormsModule, AnalyticalHullResultPlotComponent, AnalyticalHullInspectorComponent, CohortViewActionsComponent, AnalyticalFieldSelectComponent, AnalyticalGroupComparisonsComponent, AnalyticalGroupHistoryComponent],
  templateUrl: './analytical-hulls-results.component.html', styleUrls: ['./analytical-hulls-results.component.scss'],
})
export class AnalyticalHullsResultsComponent extends BaseComponentDirective implements OnInit, AfterViewInit, OnDestroy {
  static readonly componentTypeName = 'Analytical Groups';
  @ViewChild(AnalyticalHullInspectorComponent) inspector?: AnalyticalHullInspectorComponent;
  @ViewChild('detailHeading') detailHeading?: ElementRef<HTMLElement>;
  @ViewChild('resultsRoot') resultsRoot?: ElementRef<HTMLElement>;
  @ViewChild('comparisonControls') comparisonControls?: ElementRef<HTMLElement>;
  @ViewChild(AnalyticalGroupComparisonsComponent) extendedComparisons?: AnalyticalGroupComparisonsComponent;
  @ViewChild(AnalyticalGroupHistoryComponent) historicalComparisons?: AnalyticalGroupHistoryComponent;
  historyChoices = normalizeHullHistoryViewPreferences();
  scope: 'all' | 'comparison' = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.scope;
  activeTask: HullWorkspaceTask = 'results';
  displayMode: 'tables' | 'visualizations' = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.displayMode;
  overviewMeasure: HullOverviewKey = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.overviewMeasure;
  dateInterval: HullDateInterval = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.dateInterval;
  readonly dateIntervals = [{ value: 'auto', label: 'Automatic' }, { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }];
  readonly comparisonAnalyses = [{ id: 'dates', label: 'Date distribution' }, { id: 'locations', label: 'Location composition' },
    { id: 'distances', label: 'Genetic distance distribution' }, { id: 'missingness', label: 'Missingness by field' },
    { id: 'growth', label: 'First-dated entities by window' }, { id: 'surveillance', label: 'Newly observed records' },
    { id: 'metadata', label: 'Metadata field' }, { id: 'reference', label: 'Group versus reference population' },
    { id: 'overlaps', label: 'Pairwise and combination overlaps' }, { id: 'trends', label: 'Growth across multiple periods' },
    { id: 'snapshots', label: 'Changes between saved snapshots' }];
  comparisonPlotId: string = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.comparisonPlotId;
  comparisonValueMode: HullResultValueMode = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.comparisonValueMode;
  metadataField = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.metadataField;
  metadataKind: HullMetadataKind = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.metadataKind;
  referenceTargetId = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.referenceTargetId;
  referenceMode = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.referenceMode;
  referenceGroupId = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.referenceGroupId;
  overlapView = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.overlapView;
  comparisonPage = 0;
  comparisonCount = 0;
  comparisonRowPage = 0;
  comparisonRowCount = 0;
  comparisonMaximum = 1;
  comparisonMinimum = 0;
  comparisonSelectionMessage = '';
  comparisonCards: { id: string; label: string; plot?: HullResultPlot; metadata: Record<string, unknown> }[] = [];
  private comparisonKey = '';
  private comparisonMetrics: HullMetric[] = [];
  search = '';
  page = 0;
  readonly pageSize = 12;
  count = 0;
  selectedGroupId = '';
  summary?: HullSummary;
  plots: HullResultPlot[] = [];
  catalog: HullResultPlot = { id: 'sizes', title: 'Group overview', unit: 'records', kind: 'bar', rows: [], note: '', empty: 'No matching groups.', action: 'inspect' };
  metadata: Record<string, unknown> = {};
  catalogMetadata: Record<string, unknown> = {};
  selectionMessage = '';
  selectionMode: HullSelectionMode = 'replace';
  selectedRecordCount = 0;
  readonly selectionDescriptions: Record<HullSelectionMode, string> = {
    replace: 'Replace the shared selection with the original records matching a result.',
    add: 'Add matching original records, preserving selected records elsewhere and outside the current filters.',
    remove: 'Remove matching original records, preserving the rest of the shared selection.',
    intersect: 'Keep only currently selected original records matching a result. This can leave no records selected.',
  };
  readonly overviewColumns = HULL_OVERVIEW_COLUMNS;
  sortBy: HullOverviewSort = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.sortBy;
  sortDirection: 'asc' | 'desc' = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.sortDirection;
  ranking = false;
  rankedCount = 0;
  rankingTotal = 0;
  rankingError = '';
  private overviewContext: unknown;
  private overviewMetrics = new Map<string, HullOverviewMetrics>();
  private rankingGeneration = 0;
  private rankingKey = '';
  private sortFocus?: HullOverviewSort;
  private selectionNotice?: { groupId: string; plotId: string; field: string; rowIndex: number;
    matchingIds: string[]; selectedIds: string[]; message: string };
  readonly metrics = [['size', 'Included size'], ['dates', 'Date range'], ['locations', 'Locations'],
    ['distance', 'Complete-pair median'], ['knownDistance', 'Available-pair median'], ['missingness', 'Missingness'],
    ['growthDated', 'Dated growth'], ['growthObserved', 'Newly observed'], ['qc', 'QC assessment']];
  private subscription = new Subscription();
  private timer?: ReturnType<typeof setTimeout>;
  private navigationTimer?: ReturnType<typeof setTimeout>;
  private focusFrame?: number;
  private visible = true;
  private disposed = false;
  private inspectedId = '';
  private plotKey = '';
  private plotMetrics: HullMetric[] = [];
  private owner: unknown;
  private preferenceState?: object;
  private preferenceValue?: unknown;
  private readonly shown = () => { this.visible = true; this.schedule(); };
  private readonly hidden = () => { this.visible = false; this.stopRanking(); };
  constructor(@Inject(BaseComponentDirective.GoldenLayoutContainerInjectionToken) private container: ComponentContainer,
    element: ElementRef, public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    super(element.nativeElement);
  }
  ngOnInit(): void {
    this.hulls.initialize();
    this.subscription.add(this.hulls.changes.subscribe(() => this.schedule()));
    this.subscription.add(this.hulls.workspaceRequested.subscribe(() => this.queueNavigation()));
    this.container.on('show', this.shown); this.container.on('hide', this.hidden);
    this.refresh();
  }
  ngAfterViewInit(): void { this.queueNavigation(); }
  private queueNavigation(): void {
    if (this.disposed || this.navigationTimer !== undefined) return;
    this.navigationTimer = setTimeout(() => {
      this.navigationTimer = undefined; if (this.disposed) return;
      this.applyWorkspaceRequest(); this.cd.detectChanges();
    }, 0);
  }
  applyWorkspaceRequest(): void {
    if (!this.inspector) return;
    const request = this.hulls.takeWorkspaceRequest();
    if (!request) return;
    if (this.focusFrame !== undefined) cancelAnimationFrame(this.focusFrame);
    if (request.task === 'cohorts' && request.createFromSelection) this.inspector.createCohortFromSelection();
    else if (request.review && (request.task === 'cohorts' || request.task === 'configuration')) this.inspector.reviewUnsavedChanges(request.task);
    else if (request.task === 'configuration') this.inspector.configureSection(request.section || 'identity');
    else if (request.task === 'groups') this.inspector.showGroups();
    else this.inspector.setTask(request.task);
  }
  onTaskChanged(task: HullWorkspaceTask): void {
    this.activeTask = task;
    if (task !== 'results') this.stopRanking();
    this.schedule();
  }
  focusNetwork(group: AnalyticalHullGroup): void { this.hulls.networkFocusRequested.next(group.id); }
  override setVisibility(visible: boolean): void {
    super.setVisibility(visible); this.visible = visible;
    if (visible) this.schedule(); else this.stopRanking();
  }
  onLoadNewData(): void { this.hulls.sync(); this.schedule(); }
  onFilterDataChange(): void { this.onLoadNewData(); }
  loadSettings(): void { this.onLoadNewData(); }
  goldenLayoutComponentResize(): void { this.schedule(); }
  private schedule(): void {
    if (this.disposed || !this.visible || this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (!this.disposed && this.visible) {
        if (this.activeTask === 'results') this.refresh();
        this.cd.detectChanges();
      }
    }, 0);
  }
  get group() { return this.hulls.byId.get(this.selectedGroupId); }
  get selectionPlotId(): string { return this.selectionNotice?.plotId || ''; }
  get lastPage(): number { return Math.max(0, Math.ceil(this.count / this.pageSize) - 1); }
  private restoreViewPreferences(): void {
    const state = this.hulls.common.session.state;
    const value = state?.[HULL_RESULTS_VIEW_PREFERENCES_KEY];
    if (this.preferenceState === state && this.preferenceValue === value) return;
    this.preferenceState = state; this.preferenceValue = value;
    const preferences = normalizeHullResultsViewPreferences(value);
    this.displayMode = preferences.displayMode; this.scope = preferences.scope;
    this.sortBy = preferences.sortBy; this.sortDirection = preferences.sortDirection;
    this.overviewMeasure = preferences.overviewMeasure; this.dateInterval = preferences.dateInterval;
    this.comparisonPlotId = preferences.comparisonPlotId;
    this.comparisonValueMode = preferences.comparisonValueMode;
    this.metadataField = preferences.metadataField; this.metadataKind = preferences.metadataKind;
    this.referenceTargetId = preferences.referenceTargetId; this.referenceMode = preferences.referenceMode;
    this.referenceGroupId = preferences.referenceGroupId; this.overlapView = preferences.overlapView;
    this.historyChoices = preferences.history;
    this.stopRanking(); this.page = 0; this.comparisonPage = 0; this.comparisonRowPage = 0;
    this.plotKey = ''; this.comparisonKey = '';
  }
  private saveViewPreferences(): void {
    const state = this.hulls.common.session.state;
    // A late event from a replaced view must not overwrite the incoming session.
    if (!state || state !== this.preferenceState || state[HULL_RESULTS_VIEW_PREFERENCES_KEY] !== this.preferenceValue) {
      this.restoreViewPreferences(); return;
    }
    const preferences = normalizeHullResultsViewPreferences({ version: 1,
      displayMode: this.displayMode, scope: this.scope, sortBy: this.sortBy, sortDirection: this.sortDirection,
      overviewMeasure: this.overviewMeasure, dateInterval: this.dateInterval, comparisonPlotId: this.comparisonPlotId,
      comparisonValueMode: this.comparisonValueMode, metadataField: this.metadataField, metadataKind: this.metadataKind,
      referenceTargetId: this.referenceTargetId, referenceMode: this.referenceMode, referenceGroupId: this.referenceGroupId, overlapView: this.overlapView,
      history: this.historyChoices });
    state[HULL_RESULTS_VIEW_PREFERENCES_KEY] = preferences;
    this.preferenceValue = preferences;
  }
  filter(): void { this.saveViewPreferences(); this.page = 0; this.comparisonPage = 0; this.comparisonRowPage = 0; this.stopRanking(); this.sortFocus = undefined; this.rankingError = ''; this.refresh(); }
  setDisplayMode(mode: 'tables' | 'visualizations'): void { this.displayMode = mode; this.saveViewPreferences(); this.refresh(); }
  changeOverviewMeasure(): void { this.saveViewPreferences(); this.refresh(); }
  get overviewMeasureLabel(): string { return this.overviewColumns.find(column => column.key === this.overviewMeasure)!.label; }
  changeDateInterval(): void { this.saveViewPreferences(); this.plotKey = ''; this.comparisonRowPage = 0; this.refresh(); }
  changeComparisonAnalysis(): void { this.saveViewPreferences(); this.comparisonRowPage = 0; this.refresh(); }
  changeComparisonValues(): void { this.saveViewPreferences(); this.refresh(); }
  get isExtendedComparison(): boolean { return this.comparisonPlotId === 'reference' || this.comparisonPlotId === 'overlaps'; }
  get isHistoricalComparison(): boolean { return this.comparisonPlotId === 'trends' || this.comparisonPlotId === 'snapshots'; }
  changeHistoryChoices(choices: HullHistoryViewPreferences): void { this.historyChoices = choices; this.saveViewPreferences(); }
  changeExtendedComparison(choices: { referenceTargetId: string; referenceMode: 'remaining' | 'group'; referenceGroupId: string; overlapView: 'pairs' | 'combinations' }): void {
    Object.assign(this, choices); this.saveViewPreferences();
  }
  get numericMetadataComparison(): boolean { return this.comparisonPlotId === 'metadata' && this.comparisonCards.some(card => card.plot?.kind === 'box'); }
  get lastComparisonPage(): number { return Math.max(0, Math.ceil(this.comparisonCount / 4) - 1); }
  get lastComparisonRowPage(): number { return Math.max(0, Math.ceil(this.comparisonRowCount / this.pageSize) - 1); }
  changeComparisonPage(delta: number): void {
    this.comparisonPage = Math.max(0, Math.min(this.lastComparisonPage, this.comparisonPage + delta));
    this.comparisonRowPage = 0; this.refresh();
  }
  changeSort(): void { this.sortDirection = this.sortBy === 'name' ? 'asc' : 'desc'; this.filter(); }
  sortColumn(key: HullOverviewSort): void {
    if (this.sortBy === key) this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    else { this.sortBy = key; this.sortDirection = key === 'name' ? 'asc' : 'desc'; }
    this.filter();
    if (this.ranking) this.sortFocus = key;
  }
  cancelRanking(): void { this.sortBy = 'name'; this.changeSort(); }
  sortState(key: HullOverviewSort): 'none' | 'ascending' | 'descending' {
    return this.sortBy !== key ? 'none' : this.sortDirection === 'asc' ? 'ascending' : 'descending';
  }
  get sortLabel(): string { return this.overviewColumns.find(column => column.key === this.sortBy)?.label || 'Group name'; }
  private stopRanking(): void { ++this.rankingGeneration; this.rankingKey = ''; this.ranking = false; }
  private async rankGroups(ids: string[], key: string): Promise<void> {
    const context = this.hulls.context, generation = ++this.rankingGeneration;
    this.rankingKey = key; this.ranking = true; this.rankedCount = 0; this.rankingTotal = ids.length;
    const current = () => !this.disposed && generation === this.rankingGeneration && this.hulls.context === context;
    try {
      for (const id of ids) {
        if (!current()) return;
        if (this.hulls.byId.has(id) && !this.overviewMetrics.has(id)) {
          const summary = await this.hulls.resolvedSummary(id);
          if (!current()) return;
          if (summary) this.overviewMetrics.set(id, hullOverviewMetrics(summary));
        }
        this.rankedCount++;
        if (this.rankedCount % 10 === 0) {
          this.cd.markForCheck(); await new Promise(resolve => setTimeout(resolve, 0));
        }
      }
      if (!current()) return;
      this.ranking = false; this.rankingKey = ''; this.refresh(); this.cd.markForCheck();
      const focus = this.sortFocus; this.sortFocus = undefined;
      if (focus && focus === this.sortBy) {
        if (this.focusFrame !== undefined) cancelAnimationFrame(this.focusFrame);
        this.focusFrame = requestAnimationFrame(() => {
          if (document.activeElement === document.body) this.resultsRoot?.nativeElement
            .querySelector<HTMLButtonElement>('[data-overview-sort="' + focus + '"]')?.focus();
        });
      }
    } catch (error) {
      if (!current()) return;
      this.ranking = false; this.rankingKey = ''; this.rankingError = 'Could not sort groups. ' + (error as Error).message;
      this.cd.markForCheck();
    }
  }
  changePage(delta: number): void { this.page = Math.max(0, Math.min(this.lastPage, this.page + delta)); this.refresh(); }
  refresh(): void {
    this.restoreViewPreferences();
    const context = this.hulls.context;
    if (!context) return;
    if (this.overviewContext !== context) {
      this.overviewContext = context; this.stopRanking(); this.overviewMetrics.clear(); this.rankingError = '';
    }
    if (this.owner !== this.hulls.state) {
      this.owner = this.hulls.state; this.selectedGroupId = ''; this.inspectedId = ''; this.page = 0; this.plotKey = ''; this.selectionMessage = ''; this.selectionNotice = undefined;
      this.selectionMode = 'replace';
      this.comparisonPage = 0; this.comparisonRowPage = 0; this.comparisonKey = '';
    }
    const query = this.search.trim().toLocaleLowerCase();
    let ids = (this.scope === 'comparison' ? this.hulls.state.compared : this.hulls.groups.map(group => group.id))
      .filter(id => !query || (this.hulls.comparisonLabel(id) + ' ' + (this.hulls.byId.get(id)?.source || '')).toLocaleLowerCase().includes(query));
    const rankingKey = JSON.stringify([this.scope, this.sortBy, this.search, ids]);
    if (this.sortBy !== 'name' && ids.some(id => this.hulls.byId.has(id) && !this.overviewMetrics.has(id))) {
      if (this.rankingKey !== rankingKey && !this.rankingError) void this.rankGroups(ids, rankingKey);
    } else if (this.ranking) this.stopRanking();
    ids = sortHullOverview(ids, this.ranking || this.rankingError ? 'name' : this.sortBy, this.sortDirection,
      id => this.hulls.comparisonLabel(id), this.overviewMetrics);
    this.count = ids.length; this.page = Math.min(this.page, this.lastPage);
    if (this.inspectedId !== this.hulls.inspectedId) { this.inspectedId = this.hulls.inspectedId; this.selectedGroupId = this.inspectedId; }
    if (!ids.includes(this.selectedGroupId) || !this.hulls.byId.has(this.selectedGroupId)) this.selectedGroupId = ids.find(id => this.hulls.byId.has(id)) || '';
    const displayed = ids.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
    if (!this.ranking && !this.rankingError) {
      this.catalogMetadata = { revision: context.revision, scope: context.scope, configuration: this.hulls.state.config,
        groups: this.scope, search: this.search, page: this.page + 1, totalGroups: this.count,
        sortBy: this.sortBy, sortDirection: this.sortDirection, measure: this.overviewMeasure };
      const measureUnit = this.overviewMeasure === 'qc' ? 'checks with findings'
        : this.overviewMeasure === 'growthObserved' ? 'original records' : this.hulls.state.config.unit;
      this.catalog = { ...this.catalog, unit: measureUnit,
        note: 'Groups ' + (ids.length ? this.page * this.pageSize + 1 : 0) + '–' + (this.page * this.pageSize + displayed.length)
          + ' of ' + ids.length + '. Ordered by ' + this.sortLabel.toLowerCase() + ' (' + (this.sortDirection === 'asc' ? 'ascending' : 'descending')
          + '). ' + (this.sortBy === 'name' ? '' : 'Unavailable results are last. ') + 'Groups may overlap. Showing '
          + this.overviewMeasureLabel.toLowerCase() + (this.overviewMeasure === 'growthDated' ? ' in the current window' : '') + '.',
        empty: this.scope === 'comparison' ? 'No matching comparison groups. Add groups in the Groups tab.' : 'No matching groups. Change Group by in Groups or create a cohort in Cohorts.',
        rows: displayed.map(id => {
          const group = this.hulls.byId.get(id), summary = this.hulls.summary(id);
          const fresh = summary ? hullOverviewMetrics(summary) : undefined;
          if (fresh && !this.hulls.pendingProviders.has(id)) this.overviewMetrics.set(id, fresh);
          // Full summaries can be evicted while ranking a large catalog. Keep the resolved scalar values
          // visible while any shared assessments are reloaded for this page's detailed summaries.
          const overview = this.overviewMetrics.get(id) || fresh;
          const metric = overview?.[this.overviewMeasure];
          return { label: this.hulls.comparisonLabel(id), id: group?.id, value: metric?.value ?? null,
            unit: metric?.unit || measureUnit, status: metric?.status,
            overview, pendingAssessments: this.hulls.pendingProviders.has(id),
            detail: group ? group.source + ' · ' + group.includedIds.length + ' included original records; ' + group.unresolvedIds.length + ' unresolved references.'
              + ' ' + (metric?.definition || '') + (metric?.eligible !== undefined ? ' ' + (metric.assessed || 0) + '/' + metric.eligible + ' ' + (metric.populationUnit || 'eligible inputs') + ' assessed.' : '')
              + (metric?.comparison ? ' ' + metric.comparison + '.' : '') + (metric?.reason ? ' ' + metric.reason : '')
              : 'Unresolved comparison. Choose a replacement in Groups.' };
        }) };
      const units = [...new Set(this.catalog.rows.filter(row => row.value !== null).map(row => row.unit))];
      if (units.length === 1) this.catalog.unit = units[0]!;
      else if (units.length > 1) this.catalog.unit = 'Mixed units — see result details';
    }
    const group = this.group;
    this.summary = group ? this.hulls.summary(group.id) : undefined;
    const key = context.revision + ':' + (group?.id || '') + ':' + this.dateInterval;
    const metrics = this.summary ? ['dates', 'locations', 'distance', 'knownDistance', 'missingness', 'growthDated', 'growthObserved', 'qc']
      .map(key => this.summary!.metrics[key]) : [];
    if (key !== this.plotKey || metrics.some((metric, index) => metric !== this.plotMetrics[index])) {
      this.plotKey = key; this.plotMetrics = metrics;
      this.plots = group && this.summary ? buildHullResultPlots(context, group, this.hulls.nodes, this.summary, this.hulls.distanceValues(group.id), { dateInterval: this.dateInterval }) : [];
      this.metadata = { revision: context.revision, scope: context.scope, configuration: this.hulls.state.config,
        groupId: group?.id, group: group?.label, includedOriginalRecords: group?.includedIds.length, dateInterval: this.dateInterval,
        assessments: Object.fromEntries(Object.entries(this.summary?.metrics || {}).map(([key, metric]) =>
          [key, { provenance: metric.provenance, parameters: metric.parameters }])) };
    }
    this.refreshComparison(ids);
    this.updateSelectionMessage(); this.cd.markForCheck();
  }
  private refreshComparison(ids: string[]): void {
    if (this.scope !== 'comparison') return;
    if (this.isExtendedComparison || this.isHistoricalComparison) { this.comparisonCards = []; this.comparisonKey = ''; return; }
    this.comparisonCount = ids.length;
    this.comparisonPage = Math.min(this.comparisonPage, this.lastComparisonPage);
    const shown = ids.slice(this.comparisonPage * 4, (this.comparisonPage + 1) * 4);
    const entries = shown.flatMap(id => {
      const group = this.hulls.byId.get(id), summary = this.hulls.summary(id);
      return group && summary ? [{ group, summary }] : [];
    });
    const metadataInputRevision = this.comparisonPlotId === 'metadata' ? hullMetadataSignature(this.hulls.context, this.hulls.nodes, this.metadataField) : '';
    const key = JSON.stringify([this.hulls.context.revision, shown, this.comparisonPlotId, this.dateInterval,
      this.comparisonValueMode, this.metadataField, this.metadataKind, metadataInputRevision]);
    const metrics = entries.flatMap(entry => Object.values(entry.summary.metrics));
    if (key === this.comparisonKey && metrics.length === this.comparisonMetrics.length
      && metrics.every((metric, index) => metric === this.comparisonMetrics[index])) return;
    this.comparisonKey = key; this.comparisonMetrics = metrics;
    this.comparisonSelectionMessage = '';
    const plots = buildHullComparisonPlots(this.hulls.context, entries.map(entry => ({ ...entry,
      distances: this.comparisonPlotId === 'distances' ? this.hulls.distanceValues(entry.group.id) : [] })),
      this.hulls.nodes, this.comparisonPlotId, this.dateInterval,
      { valueMode: this.comparisonValueMode, metadataField: this.metadataField, metadataKind: this.metadataKind });
    this.comparisonCards = shown.map(id => {
      const index = entries.findIndex(entry => entry.group.id === id), group = this.hulls.byId.get(id);
      return { id, label: this.hulls.comparisonLabel(id), plot: index < 0 ? undefined : plots[index],
        metadata: { revision: this.hulls.context.revision, scope: this.hulls.context.scope, configuration: this.hulls.state.config,
          groupId: id, group: this.hulls.comparisonLabel(id), includedOriginalRecords: group?.includedIds.length,
          comparedGroups: shown, dateInterval: this.dateInterval, sharedAxes: true,
          valueMode: this.comparisonValueMode, metadataField: this.metadataField, metadataKind: this.metadataKind, metadataInputRevision } };
    });
    this.comparisonMaximum = plots.some(plot => plot.valueMode === 'percentages') ? 100 : 1;
    this.comparisonMinimum = 0; this.comparisonRowCount = 0;
    const boxValues = plots.filter(plot => plot.kind === 'box').flatMap(plot => plot.rows.map(row => row.value!));
    if (boxValues.length) { this.comparisonMinimum = Math.min(...boxValues); this.comparisonMaximum = Math.max(...boxValues); }
    plots.forEach(plot => {
      if (plot.kind !== 'histogram' && plot.kind !== 'box') this.comparisonRowCount = Math.max(this.comparisonRowCount, plot.rows.length);
      plot.rows.forEach(row => { const value = hullPlotDisplayValue(plot, row); if (value !== null) this.comparisonMaximum = Math.max(this.comparisonMaximum, value); });
    });
    this.comparisonRowPage = Math.min(this.comparisonRowPage, this.lastComparisonRowPage);
  }
  inspectComparison(id: string): void { this.inspect({ id, label: this.hulls.comparisonLabel(id), value: null, detail: '' }); }
  selectComparisonRow(id: string, row: HullResultRow): void {
    this.hulls.sync(); this.refresh();
    const card = this.comparisonCards.find(card => card.id === id), group = this.hulls.byId.get(id);
    if (!group || card?.plot?.action !== 'select-records' || !card.plot.rows.includes(row) || !row.value) return;
    const included = new Set(group.includedIds), ids = [...new Set(row.affectedIds || [])]
      .filter(id => included.has(id) && this.hulls.nodes.has(id));
    if (!ids.length) return;
    this.hulls.selectRecords(ids, this.selectionMode);
    this.selectedRecordCount = this.hulls.selectedOriginalIds().length;
    this.comparisonSelectionMessage = card.label + ' · ' + row.label + ': applied '
      + ({ replace: 'Replace selection', add: 'Add to selection', remove: 'Remove from selection', intersect: 'Keep matching' })[this.selectionMode]
      + ' to ' + ids.length + ' matching original ' + (ids.length === 1 ? 'record. ' : 'records. ') + this.selectedRecordCount + ' selected across views.';
  }
  inspect(row: HullResultRow): void {
    if (!row.id || !this.hulls.byId.has(row.id)) return;
    this.hulls.inspectGroup(row.id); this.selectedGroupId = row.id; this.refresh();
    this.focusDetails();
  }
  focusComparisonControls(): void {
    const controls = this.comparisonControls?.nativeElement;
    controls?.scrollIntoView({ block: 'start' });
    controls?.querySelector<HTMLSelectElement>('select')?.focus({ preventScroll: true });
  }
  focusDetails(): void {
    if (this.focusFrame !== undefined) cancelAnimationFrame(this.focusFrame);
    this.focusFrame = requestAnimationFrame(() => { this.detailHeading?.nativeElement.focus(); this.detailHeading?.nativeElement.scrollIntoView({ block: 'start' }); });
  }
  selectMissing(row: HullResultRow): void { this.selectAssessment('missingness', row); }
  selectAssessment(plotId: string, row: HullResultRow): void {
    const group = this.group, plot = this.plots.find(plot => plot.id === plotId), rowIndex = plot?.rows.indexOf(row) ?? -1;
    if (!group || !plot || rowIndex < 0 || !plot.action || plot.action === 'inspect'
      || row.value === null || !Number.isFinite(row.value) || row.value <= 0
      || row.status === 'unavailable' || row.status === 'not-assessed' || this.summary?.revision !== this.hulls.context?.revision
      || this.summary?.groupId !== group.id) return;
    const included = new Set(group.includedIds), ids = [...new Set(row.affectedIds || [])]
      .filter(id => included.has(id) && this.hulls.nodes.has(id));
    if (!ids.length) return;
    const before = new Set(this.hulls.selectedOriginalIds());
    this.hulls.selectRecords(ids, this.selectionMode);
    const selectedIds = this.hulls.selectedOriginalIds(), after = new Set(selectedIds);
    const added = selectedIds.filter(id => !before.has(id)).length, removed = [...before].filter(id => !after.has(id)).length;
    const records = (count: number) => count + ' original ' + (count === 1 ? 'record' : 'records');
    const source = (plotId === 'missingness' ? ' missing ' : ' from ') + row.label;
    const total = records(selectedIds.length) + ' selected across views.';
    const message = this.selectionMode === 'replace' ? records(selectedIds.length) + source + ' selected across views.'
      : this.selectionMode === 'add' ? 'Added ' + records(added) + source + '. ' + total
      : this.selectionMode === 'remove' ? 'Removed ' + records(removed) + source + '. ' + total
      : 'Kept ' + records(selectedIds.length) + ' matching ' + row.label + '. Removed ' + removed + ' from the selection. ' + total;
    this.selectionNotice = { groupId: group.id, plotId, field: row.label, rowIndex, matchingIds: ids, selectedIds, message };
    this.updateSelectionMessage();
  }
  private updateSelectionMessage(): void {
    const selectedIds = this.hulls.selectedOriginalIds(), selected = new Set(selectedIds);
    this.selectedRecordCount = selectedIds.length;
    const notice = this.selectionNotice;
    const row = notice ? this.plots.find(plot => plot.id === notice.plotId)?.rows[notice.rowIndex] : undefined;
    const affected = new Set(row?.affectedIds || []);
    if (!notice || row?.label !== notice.field || notice.groupId !== this.group?.id
      || notice.matchingIds.length !== affected.size || notice.matchingIds.some(id => !affected.has(id))
      || notice.selectedIds.length !== selected.size || notice.selectedIds.some(id => !selected.has(id))) {
      this.selectionMessage = ''; this.selectionNotice = undefined; return;
    }
    this.selectionMessage = notice.message;
  }
  openSettings(section = 'identity'): void {
    this.hulls.openWorkspace(section === 'groups' || section === 'cohorts' ? { task: section } : { task: 'configuration', section });
  }
  value(metric: HullMetric): string { return hullMetricText(metric); }
  status(metric: HullMetric): string {
    return ({ available: 'Available', partial: 'Partial coverage', unavailable: 'Unavailable', 'not-assessed': 'Not assessed' })[metric.status];
  }
  async exportResults(): Promise<void> {
    if (this.disposed || !this.inspector || this.ranking || this.rankingError) return;
    const report = { ...this.metadata, baseline: this.hulls.context?.baseline, groupTable: { scope: this.scope, search: this.search,
      page: this.page + 1, totalGroups: this.count, sortBy: this.sortBy, sortDirection: this.sortDirection,
      measure: this.overviewMeasure, unit: this.catalog.unit, rows: this.catalog.rows }, summary: this.summary,
      plots: this.plots, comparison: this.scope === 'comparison' ? this.comparisonCards : undefined,
      extendedComparison: this.scope === 'comparison' && this.isExtendedComparison ? this.extendedComparisons?.snapshot() : undefined,
      historicalComparison: this.scope === 'comparison' && this.isHistoricalComparison ? this.historicalComparisons?.snapshot() : undefined,
      comparisonDisplay: this.scope === 'comparison' ? {
        analysis: this.comparisonPlotId, groupPage: this.comparisonPage + 1, categoryPage: this.comparisonRowPage + 1,
        axisMaximum: this.comparisonMaximum, axisMinimum: this.comparisonMinimum,
        valueMode: this.comparisonValueMode, metadataField: this.metadataField, metadataKind: this.metadataKind } : undefined,
      note: 'Group overview rows reflect the displayed page; each detailed plot contains its complete data table.' };
    await this.inspector.exportResultsData({ kind: 'results', report });
  }
  async exportTable(source: Extract<HullResultsExportSource, { kind: 'table' }>): Promise<void> {
    if (!this.disposed) await this.inspector?.exportResultsData(source);
  }
  ngOnDestroy(): void {
    this.stopRanking();
    this.disposed = true; this.subscription.unsubscribe();
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (this.navigationTimer !== undefined) clearTimeout(this.navigationTimer);
    if (this.focusFrame !== undefined) cancelAnimationFrame(this.focusFrame);
    this.container.off('show', this.shown); this.container.off('hide', this.hidden);
  }
}
