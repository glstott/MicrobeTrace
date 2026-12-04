import { CommonModule } from '@angular/common';
import { CohortViewActionsComponent } from '../shared/cohort-view-controls.component';
import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostBinding, Inject, Input, OnChanges, OnDestroy, OnInit, Optional, SimpleChanges, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseComponentDirective } from '@app/base-component.directive';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullGroup, HullMetric, HullSelectionMode, HullSummary, HullWorkspaceTask, hullMetricText } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { buildHullResultPlots, HullResultPlot, HullResultRow } from '@app/contactTraceCommonServices/analytical-hulls-results.model';
import { ComponentContainer } from 'golden-layout';
import { Subscription } from 'rxjs';
import type { HullResultsExportSource } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';
import { AnalyticalHullInspectorComponent } from '../TwoDComponent/analytical-hull-inspector.component';
import { HULL_OVERVIEW_COLUMNS, HullOverviewMetrics, HullOverviewSort, hullOverviewMetrics, sortHullOverview } from '@app/contactTraceCommonServices/analytical-hulls-overview.model';

@Component({
  selector: 'app-analytical-hulls-results', standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [CommonModule, FormsModule, AnalyticalHullResultPlotComponent, AnalyticalHullInspectorComponent, CohortViewActionsComponent],
  templateUrl: './analytical-hulls-results.component.html', styleUrls: ['./analytical-hulls-results.component.scss'],
})
export class AnalyticalHullsResultsComponent extends BaseComponentDirective implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  static readonly componentTypeName = 'Analytical Hulls';
  @Input() @HostBinding('class.settings-workspace') embedded = false;
  @Input() active = true;
  @ViewChild(AnalyticalHullInspectorComponent) inspector?: AnalyticalHullInspectorComponent;
  @ViewChild('detailHeading') detailHeading?: ElementRef<HTMLElement>;
  @ViewChild('resultsRoot') resultsRoot?: ElementRef<HTMLElement>;
  scope: 'all' | 'comparison' = 'all';
  activeTask: HullWorkspaceTask = 'results';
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
  sortBy: HullOverviewSort = 'name';
  sortDirection: 'asc' | 'desc' = 'asc';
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
  private readonly shown = () => { this.visible = true; this.schedule(); };
  private readonly hidden = () => { this.visible = false; this.stopRanking(); };
  constructor(@Optional() @Inject(BaseComponentDirective.GoldenLayoutContainerInjectionToken) private container: ComponentContainer | null,
    element: ElementRef, public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    super(element.nativeElement);
  }
  ngOnInit(): void {
    this.hulls.initialize();
    this.subscription.add(this.hulls.changes.subscribe(() => this.schedule()));
    this.subscription.add(this.hulls.workspaceRequested.subscribe(() => this.queueNavigation()));
    this.container?.on('show', this.shown); this.container?.on('hide', this.hidden);
    this.refresh();
  }
  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['active']) return;
    this.visible = this.active;
    if (this.active) {
      this.hulls.sync(); this.inspector?.activate(); this.schedule(); this.queueNavigation();
    } else {
      this.stopRanking(); this.inspector?.closeWorkspace();
    }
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
  filter(): void { this.page = 0; this.stopRanking(); this.sortFocus = undefined; this.rankingError = ''; this.refresh(); }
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
    const context = this.hulls.context;
    if (!context) return;
    if (this.overviewContext !== context) {
      this.overviewContext = context; this.stopRanking(); this.overviewMetrics.clear(); this.rankingError = '';
    }
    if (this.owner !== this.hulls.state) {
      this.owner = this.hulls.state; this.selectedGroupId = ''; this.inspectedId = ''; this.page = 0; this.plotKey = ''; this.selectionMessage = ''; this.selectionNotice = undefined;
      this.selectionMode = 'replace';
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
        sortBy: this.sortBy, sortDirection: this.sortDirection };
      this.catalog = { ...this.catalog, unit: this.hulls.state.config.unit,
        note: 'Groups ' + (ids.length ? this.page * this.pageSize + 1 : 0) + '–' + (this.page * this.pageSize + displayed.length)
          + ' of ' + ids.length + '. Ordered by ' + this.sortLabel.toLowerCase() + ' (' + (this.sortDirection === 'asc' ? 'ascending' : 'descending')
          + '). ' + (this.sortBy === 'name' ? '' : 'Unavailable results are last. ') + 'Groups may overlap; bars show included size.',
        empty: this.scope === 'comparison' ? 'No matching comparison groups. Add groups in the Groups tab.' : 'No matching groups. Change Group by in Groups or create a cohort in Cohorts.',
        rows: displayed.map(id => {
          const group = this.hulls.byId.get(id), summary = this.hulls.summary(id);
          const fresh = summary ? hullOverviewMetrics(summary) : undefined;
          if (fresh && !this.hulls.pendingProviders.has(id)) this.overviewMetrics.set(id, fresh);
          // Full summaries can be evicted while ranking a large catalog. Keep the resolved scalar values
          // visible while any shared assessments are reloaded for this page's detailed summaries.
          const overview = this.overviewMetrics.get(id) || fresh;
          return { label: this.hulls.comparisonLabel(id), id: group?.id, value: overview?.size.value ?? null,
            overview, pendingAssessments: this.hulls.pendingProviders.has(id),
            detail: group ? group.source + ' · ' + group.includedIds.length + ' included original records; ' + group.unresolvedIds.length + ' unresolved references.'
              : 'Unresolved comparison. Choose a replacement in Groups.' };
        }) };
    }
    const group = this.group;
    this.summary = group ? this.hulls.summary(group.id) : undefined;
    const key = context.revision + ':' + (group?.id || '');
    const metrics = this.summary ? ['dates', 'locations', 'distance', 'knownDistance', 'missingness', 'growthDated', 'growthObserved', 'qc']
      .map(key => this.summary!.metrics[key]) : [];
    if (key !== this.plotKey || metrics.some((metric, index) => metric !== this.plotMetrics[index])) {
      this.plotKey = key; this.plotMetrics = metrics;
      this.plots = group && this.summary ? buildHullResultPlots(context, group, this.hulls.nodes, this.summary, this.hulls.distanceValues(group.id)) : [];
      this.metadata = { revision: context.revision, scope: context.scope, configuration: this.hulls.state.config,
        groupId: group?.id, group: group?.label, includedOriginalRecords: group?.includedIds.length,
        assessments: Object.fromEntries(Object.entries(this.summary?.metrics || {}).map(([key, metric]) =>
          [key, { provenance: metric.provenance, parameters: metric.parameters }])) };
    }
    this.updateSelectionMessage(); this.cd.markForCheck();
  }
  inspect(row: HullResultRow): void {
    if (!row.id || !this.hulls.byId.has(row.id)) return;
    this.hulls.inspectGroup(row.id); this.selectedGroupId = row.id; this.refresh();
    this.focusDetails();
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
      page: this.page + 1, totalGroups: this.count, sortBy: this.sortBy, sortDirection: this.sortDirection, rows: this.catalog.rows }, summary: this.summary,
      plots: this.plots, note: 'Group-size rows reflect the displayed page; each detailed plot contains its complete data table.' };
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
    this.container?.off('show', this.shown); this.container?.off('hide', this.hidden);
  }
}
