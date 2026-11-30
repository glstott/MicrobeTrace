import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, EventEmitter, OnDestroy, Output, QueryList, ViewChild, ViewChildren } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { AccordionModule } from 'primeng/accordion';
import * as Papa from 'papaparse';
import { saveAs } from 'file-saver';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullGroup, exactHullDate, HullBaseline, HullConfig, HullConfigurationPreview, HullMetric, HullState,
  hullBaselinesEqual, hullDistanceUnit, hullMetricText, normalizeHullMetric, parseHullBaselineImport, HullWorkspaceTask } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { AnalyticalCohortManagerComponent } from './analytical-cohort-manager.component';
import { AnalyticalHelpComponent } from './analytical-help.component';

@Component({
  selector: 'app-analytical-hull-inspector', standalone: true,
  imports: [CommonModule, FormsModule, ScrollingModule, AccordionModule, AnalyticalCohortManagerComponent, AnalyticalHelpComponent],
  templateUrl: './analytical-hull-inspector.component.html',
  styleUrls: ['./analytical-hull-inspector.component.scss'],
})
export class AnalyticalHullInspectorComponent implements AfterViewInit, OnDestroy {
  @Output() focusNetwork = new EventEmitter<AnalyticalHullGroup>();
  @Output() taskChanged = new EventEmitter<HullWorkspaceTask>();
  @ViewChildren(CdkVirtualScrollViewport) private viewports: QueryList<CdkVirtualScrollViewport>;
  @ViewChild('replacementSearchInput') private replacementSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('comparisonViewport') private comparisonViewport?: ElementRef<HTMLElement>;
  @ViewChild('workspaceHeader') private workspaceHeader?: ElementRef<HTMLElement>;
  @ViewChild('workspace') private workspace?: ElementRef<HTMLElement>;
  @ViewChild(AnalyticalCohortManagerComponent) private cohortManager?: AnalyticalCohortManagerComponent;
  search = '';
  visibleGroups: AnalyticalHullGroup[] = [];
  replacementId = '';
  replacementSearch = '';
  replacementChoice = '';
  replacementGroups: AnalyticalHullGroup[] = [];
  replacementCount = 0;
  private replacementState?: HullState;
  private replacementRevision = '';
  private replacementCompared?: string[];
  private replacementFrame?: number;
  exporting = false;
  exportScope = 'inspected';
  memberSearch = '';
  activeTask: HullWorkspaceTask = 'results';
  readonly tasks = [['results', 'Results'], ['groups', 'Groups'], ['cohorts', 'Cohorts'], ['configuration', 'Configuration']] as const;
  groupMode: 'browse' | 'compare' = 'browse';
  configurationSections: string[] = ['identity'];
  groupingPanels: string[] = ['group-by'];
  scopeOpen = false;
  comparisonPage = 0;
  comparisonPageSize = 2;
  warningMembers: string[] | null = null;
  memberFilterLabel = '';
  draftConfig: HullConfig;
  configurationPreview: HullConfigurationPreview;
  readonly overviewKeys = [['size', 'Included size'], ['dates', 'Date range'],
    ['distance', 'Complete-pair median'], ['missingness', 'Missingness']];
  readonly metricChoices = ['TN93', 'SNP', 'allelic'];
  readonly metricKeys = [
    ['size', 'Included group size'], ['growthDated', 'Dated growth'], ['growthObserved', 'Newly observed'],
    ['dates', 'Date range'], ['locations', 'Locations'], ['distance', 'Complete-pair median'],
    ['knownDistance', 'Available-pair median'], ['missingness', 'Missingness'], ['qc', 'QC assessment'],
  ];
  private subscription: Subscription;
  private alive = true;
  private dateCacheKey = '';
  private dateCacheValue = '';
  private viewportFrame: number | undefined;
  private resetTaskScroll = false;
  private focusComparison = false;
  private comparisonResizeObserver?: ResizeObserver;
  private comparisonElement?: HTMLElement;
  private observedHeader?: HTMLElement;
  private inspectionKey = '';
  private inspectedGroupId = '';
  private appliedConfiguration = '';
  private configurationState: unknown;
  private previewRevision = '';
  private customMetric = false;
  private releaseConfigurationEditor?: () => void;
  private reviewFrame?: number;
  private baselineRead = 0;
  constructor(public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    this.hulls.initialize();
    this.filter();
    this.syncInspection();
    this.subscription = hulls.changes.subscribe(() => {
      this.syncInspection(); this.filter(); this.cd.markForCheck(); this.refreshViewports();
    });
    this.subscription.add(hulls.inspectionRequested.subscribe(() => {
      this.groupingPanels = ['group-by']; this.showGroups();
    }));
    this.subscription.add(hulls.configurationRequested.subscribe(section => {
      if (section === 'groups') this.showGroups();
      else if (section === 'cohorts') this.setTask('cohorts');
      else this.configureSection(section);
    }));
  }
  ngAfterViewInit(): void {
    this.subscription.add(this.viewports.changes.subscribe(() => this.refreshViewports()));
    this.refreshViewports();
  }
  activate(): void { this.hulls.sync(); this.syncInspection(); this.filter(); this.cd.markForCheck(); this.refreshViewports(); }
  setTask(task: HullWorkspaceTask): void {
    if (this.activeTask !== task) this.resetTaskScroll = true;
    this.activeTask = task; this.taskChanged.emit(task); this.cd.markForCheck(); this.refreshViewports();
  }
  closeActionMenus(event: Event): void {
    const target = event.target as HTMLElement;
    const current = target.closest('details.action-menu');
    const escape = event instanceof KeyboardEvent;
    this.workspace?.nativeElement.querySelectorAll<HTMLDetailsElement>('details.action-menu[open]').forEach(menu => {
      if (escape || menu !== current || target.closest('button')) {
        menu.open = false;
        if (escape) { event.stopPropagation(); event.preventDefault(); menu.querySelector<HTMLElement>('summary')?.focus(); }
      }
    });
  }
  onTaskKeydown(event: KeyboardEvent, index: number): void {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!offset && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? this.tasks.length - 1 : (index + offset + this.tasks.length) % this.tasks.length;
    this.setTask(this.tasks[next][0]);
    document.getElementById('hull-task-' + this.activeTask)?.focus();
  }
  showGroups(): void { this.groupMode = 'browse'; this.resetTaskScroll = true; this.setTask('groups'); }
  showComparison(): void {
    this.groupMode = 'compare'; this.comparisonPage = 0; this.resetTaskScroll = true; this.focusComparison = true;
    this.cd.markForCheck(); this.refreshViewports();
  }
  compareInspected(group: AnalyticalHullGroup): void {
    if (!this.hulls.state.compared.includes(group.id)) this.hulls.toggleCompare(group.id);
    this.showComparison();
  }
  get comparisonIds(): string[] {
    const count = this.hulls.state.compared.length;
    const page = Math.min(this.comparisonPage, Math.max(0, Math.ceil(count / this.comparisonPageSize) - 1));
    return this.hulls.state.compared.slice(page * this.comparisonPageSize, (page + 1) * this.comparisonPageSize);
  }
  get comparisonFirst(): number { return this.hulls.state.compared.indexOf(this.comparisonIds[0]) + 1; }
  get comparisonLastPage(): number { return Math.max(0, Math.ceil(this.hulls.state.compared.length / this.comparisonPageSize) - 1); }
  changeComparisonPage(page: number): void {
    this.comparisonPage = Math.max(0, Math.min(page, Math.ceil(this.hulls.state.compared.length / this.comparisonPageSize) - 1));
    this.cancelReplacement(); this.cd.markForCheck(); this.refreshViewports();
  }
  configureSection(section: string, control?: string): void {
    this.setTask('configuration'); this.configurationSections = [section];
    if (control) {
      if (this.reviewFrame !== undefined) cancelAnimationFrame(this.reviewFrame);
      this.focusReviewControl(control);
    }
  }
  async exportContext(scope: string, format: 'csv' | 'json' | 'members'): Promise<void> {
    this.exportScope = scope;
    if (format === 'members') await this.exportMembers(); else await this.export(format);
  }
  onSectionChange(): void { this.refreshViewports(); }
  private syncInspection(): void {
    if (this.inspectedGroupId !== this.hulls.inspectedId) {
      this.inspectedGroupId = this.hulls.inspectedId;
      if (this.hulls.inspected) this.groupingPanels = ['group-by'];
    }
    if (this.replacementId) {
      if (this.hulls.state !== this.replacementState || !this.hulls.state.compared.includes(this.replacementId)
        || this.hulls.byId.has(this.replacementId)) this.cancelReplacement();
      else if (this.replacementRevision !== this.hulls.context?.revision || this.replacementCompared !== this.hulls.state.compared)
        this.filterReplacements();
    }
    const key = JSON.stringify([this.hulls.inspectedId, this.hulls.context?.revision]);
    if (key !== this.inspectionKey) {
      this.inspectionKey = key; this.warningMembers = null; this.memberSearch = '';
    }
    if (!this.hulls.context) return;
    const applied = JSON.stringify(this.hulls.state.config);
    if (!this.draftConfig || this.appliedConfiguration !== applied || this.configurationState !== this.hulls.state) {
      this.releaseConfigurationEditor?.();
      const retained = this.hulls.drafts.configurationDraft();
      this.appliedConfiguration = applied; this.configurationState = this.hulls.state;
      this.resetConfiguration();
      if (retained) {
        this.draftConfig = JSON.parse(JSON.stringify(retained.config)); this.customMetric = retained.customMetric; this.updatePreview();
      }
      this.releaseConfigurationEditor = this.hulls.drafts.registerConfigurationEditor(this.hulls.state,
        () => this.configurationDirty ? { config: JSON.parse(JSON.stringify(this.draftConfig)), customMetric: this.customMetric } : undefined,
        () => this.resetConfiguration());
    } else if (this.previewRevision !== this.hulls.context.revision) this.updatePreview();
  }
  private refreshViewports(): void {
    if (!this.alive || this.viewportFrame !== undefined) return;
    this.viewportFrame = requestAnimationFrame(() => {
      this.viewportFrame = undefined;
      if (!this.alive) return;
      this.resizeComparison();
      this.viewports?.forEach(viewport => viewport.checkViewportSize());
      if (this.resetTaskScroll) {
        this.resetTaskScroll = false;
        const scroll = this.workspace?.nativeElement.closest('[data-analytical-scroll]');
        if (scroll) scroll.scrollTop = 0;
      }
      if (this.focusComparison) {
        this.focusComparison = false;
        if (this.activeTask === 'groups' && this.groupMode === 'compare')
          this.workspace?.nativeElement.querySelector<HTMLElement>('#hull-comparison-heading')?.focus({ preventScroll: true });
      }
    });
  }
  private resizeComparison(): void {
    const element = this.comparisonViewport?.nativeElement;
    const header = this.workspaceHeader?.nativeElement;
    if (element !== this.comparisonElement || header !== this.observedHeader) {
      this.comparisonResizeObserver?.disconnect();
      this.comparisonElement = element; this.observedHeader = header;
      this.comparisonResizeObserver = new ResizeObserver(() => this.refreshViewports());
      if (element) this.comparisonResizeObserver.observe(element);
      if (header) this.comparisonResizeObserver.observe(header);
    }
    if (header) this.workspace?.nativeElement.style.setProperty('--hull-header-height', `${header.offsetHeight}px`);
    if (!element?.clientWidth) return;
    const size = Math.max(1, Math.min(4, Math.floor((element.clientWidth - 125) / 190)));
    if (size !== this.comparisonPageSize) {
      this.comparisonPage = Math.floor(this.comparisonPage * this.comparisonPageSize / size);
      this.comparisonPageSize = size; this.cd.markForCheck();
    }
    this.comparisonPage = Math.min(this.comparisonPage, Math.max(0, Math.ceil(this.hulls.state.compared.length / size) - 1));
  }
  focus(group: AnalyticalHullGroup): void { this.focusNetwork.emit(group); }
  filter(): void {
    const q = this.search.trim().toLocaleLowerCase();
    this.visibleGroups = this.hulls.groups.filter(g => !q || (g.label + ' ' + g.field + ' ' + g.source + ' ' + (g.sourceId || '')).toLocaleLowerCase().includes(q));
  }
  inspectGroup(group: AnalyticalHullGroup): void {
    this.warningMembers = null; this.memberSearch = ''; this.hulls.inspectGroup(group.id);
  }
  beginReplacement(id: string): void {
    this.setTask('groups'); this.groupMode = 'compare';
    this.hulls.sync();
    if (!this.hulls.state.compared.includes(id) || this.hulls.byId.has(id)) return;
    this.cancelReplacement();
    this.replacementId = id; this.replacementState = this.hulls.state;
    this.filterReplacements();
    this.replacementFrame = requestAnimationFrame(() => {
      this.replacementFrame = undefined; this.replacementSearchInput?.nativeElement.focus();
    });
  }
  filterReplacements(): void {
    const query = this.replacementSearch.trim().toLocaleLowerCase();
    const compared = new Set(this.hulls.state.compared);
    const matches = this.hulls.groups.filter(group => !compared.has(group.id)
      && (!query || [group.label, group.source, group.field, group.sourceId || ''].join(' ').toLocaleLowerCase().includes(query)));
    this.replacementCount = matches.length;
    this.replacementGroups = matches.slice(0, 100);
    if (!this.replacementGroups.some(group => group.id === this.replacementChoice)) this.replacementChoice = '';
    this.replacementRevision = this.hulls.context?.revision || '';
    this.replacementCompared = this.hulls.state.compared;
  }
  get replacementGroup(): AnalyticalHullGroup | undefined { return this.hulls.byId.get(this.replacementChoice); }
  applyReplacement(): void {
    if (this.hulls.replaceComparison(this.replacementId, this.replacementChoice, this.replacementState)) this.cancelReplacement(true);
  }
  cancelReplacement(restoreFocus = false): void {
    if (this.replacementFrame !== undefined) cancelAnimationFrame(this.replacementFrame);
    this.replacementFrame = undefined;
    this.replacementId = ''; this.replacementSearch = ''; this.replacementChoice = '';
    this.replacementGroups = []; this.replacementCount = 0; this.replacementState = undefined;
    if (restoreFocus) this.comparisonViewport?.nativeElement.focus();
  }
  get members(): string[] {
    const group = this.hulls.inspected;
    if (!group) return [];
    let ids = group.includedIds;
    if (this.warningMembers) {
      const included = new Set(group.includedIds);
      ids = this.warningMembers.filter(id => included.has(id));
    }
    return this.memberSearch ? ids.filter(id => id.toLowerCase().includes(this.memberSearch.toLowerCase())) : ids;
  }
  configure(): void { this.hulls.configure(); }
  get configurationDirty(): boolean {
    return JSON.stringify(this.draftConfig) !== this.appliedConfiguration || this.customMetric !==
      (!!this.hulls.state.config.distanceMetric && !['tn93', 'snp', 'allelic'].includes(normalizeHullMetric(this.hulls.state.config.distanceMetric)));
  }
  reviewUnsavedChanges(target: 'cohorts' | 'configuration'): void {
    const baselineDraft = target === 'configuration' && (this.hulls.drafts.newBaselineName.trim() || this.hulls.drafts.baselineImport);
    this.setTask(target === 'cohorts' ? 'cohorts' : 'configuration');
    if (target === 'cohorts') this.cohortManager?.reviewDrafts();
    else { this.configurationSections = [baselineDraft ? 'shared' : 'identity']; }
    if (this.reviewFrame !== undefined) cancelAnimationFrame(this.reviewFrame);
    this.focusReviewControl(target === 'cohorts'
      ? this.hulls.cohortDrafts.size ? 'cohort-name' : 'cohort-new-name'
      : baselineDraft ? this.hulls.drafts.baselineImport ? 'hull-baseline-import-apply' : 'hull-baseline-name' : 'hull-counting-unit');
    this.cd.markForCheck();
  }
  private focusReviewControl(id: string, frames = 120, alignStart = false): void {
    this.reviewFrame = requestAnimationFrame(() => {
      this.reviewFrame = undefined;
      const input = document.getElementById(id);
      // A closing dialog restores its previous focus at the end of its animation.
      if (document.querySelector('#analytical-draft-warning .p-dialog, #session-stash-modal .p-dialog')
        || !input?.getClientRects().length || (input.checkVisibility && !input.checkVisibility())) {
        if (frames > 0 && this.alive) this.focusReviewControl(id, frames - 1, alignStart);
        return;
      }
      input.focus();
      if (alignStart) input.scrollIntoView({ block: 'start' });
      if (document.activeElement !== input && frames > 0 && this.alive) this.focusReviewControl(id, frames - 1, alignStart);
    });
  }
  resetConfiguration(): void {
    this.draftConfig = JSON.parse(JSON.stringify(this.hulls.state.config));
    this.customMetric = !!this.draftConfig.distanceMetric
      && !['tn93', 'snp', 'allelic'].includes(normalizeHullMetric(this.draftConfig.distanceMetric));
    this.updatePreview();
  }
  updatePreview(): void {
    if (!this.hulls.context || !this.draftConfig) return;
    this.previewRevision = this.hulls.context.revision;
    this.configurationPreview = this.hulls.previewConfiguration(this.draftConfig);
    if (this.customMetric && !this.draftConfig.distanceMetric.trim())
      this.configurationPreview.errors.push('Enter the exact custom metric name from the source.');
  }
  applyConfiguration(): void {
    this.updatePreview();
    if (this.configurationPreview.errors.length) return;
    this.hulls.state.config = JSON.parse(JSON.stringify(this.draftConfig)); this.configure();
    this.hulls.message = 'Summary configuration applied to all views.';
  }
  get metricChoice(): string {
    if (this.customMetric) return 'custom';
    const metric = normalizeHullMetric(this.draftConfig?.distanceMetric);
    return this.metricChoices.find(choice => normalizeHullMetric(choice) === metric) || (metric ? 'custom' : '');
  }
  setMetric(choice: string): void {
    this.customMetric = choice === 'custom';
    this.draftConfig.distanceMetric = this.customMetric ? '' : choice;
    this.draftConfig.distanceUnits = ''; this.updatePreview();
  }
  distanceUnit(config: HullConfig): string { return hullDistanceUnit(config.distanceMetric, config.distanceUnits); }
  thresholdUnit(): string {
    const field = this.hulls.context?.scope.metric;
    return (field === 'distance' ? hullDistanceUnit(this.hulls.common.session.style.widgets['default-distance-metric'] || '')
      : this.scopeValue(field, 'unspecified metric')) + ' (' + this.scopeValue(field, 'unspecified field') + ')';
  }
  scopeValue(value: unknown, fallback = 'Not set'): string {
    return value === undefined || value === null || value === '' ? fallback : String(value);
  }
  timelineBound(value: any, fallback: string): string {
    if (value === null || value === undefined || value === '' || value === 0) return fallback;
    if (typeof value === 'string') return exactHullDate(value) || 'Unrecognized date';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : 'Unrecognized date';
  }
  get enabledLayers(): string {
    const layers = this.hulls.context?.scope.layers || [];
    return layers.length ? layers.filter(layer => layer[1] !== false).map(layer => layer[0]).join(', ') || 'None enabled'
      : 'All loaded sources (no layer restrictions)';
  }
  get activeFilters(): string {
    const scope = this.hulls.context?.scope || {};
    const filter = this.hulls.common.getNetworkSubsetFilterLabel();
    return [filter || 'No field filters', 'minimum cluster size: ' + this.scopeValue(scope.minimumSize, 'not restricted'),
      scope.nearestNeighbor ? 'nearest-neighbor restriction on' : 'nearest-neighbor restriction off'].join('; ');
  }
  metricText(metric: HullMetric): string { return hullMetricText(metric); }
  metricStatus(metric: HullMetric): string {
    return ({ available: 'Available', partial: 'Partial coverage', unavailable: 'Unavailable', 'not-assessed': 'Not assessed' })[metric.status];
  }
  comparisonIdentity(id: string): string {
    const group = this.hulls.byId.get(id);
    return group ? [group.source, group.field, group.sourceId].filter(Boolean).join(' · ') : 'Saved comparison';
  }
  pretty(value: any): string { return JSON.stringify(value, null, 2); }
  latestDate(): string {
    const field = this.draftConfig?.dateField || '';
    const key = this.hulls.context?.revision + ':' + field;
    if (key !== this.dateCacheKey) {
      this.dateCacheKey = key;
      let latest = '';
      if (field) this.hulls.nodes.forEach(n => { const d = exactHullDate(n[field]); if (d && d > latest) latest = d; });
      this.dateCacheValue = latest.slice(0, 10);
    }
    return this.dateCacheValue;
  }
  get selectedBaseline(): HullBaseline | undefined { return this.hulls.state.baselines?.find(b => b.id === this.draftConfig.baselineId); }
  get baselineImportMatches(): number { return this.hulls.drafts.baselineImport?.recordIds.filter(id => this.hulls.nodes.has(id)).length || 0; }
  get baselineImportConflict(): boolean {
    const incoming = this.hulls.drafts.baselineImport;
    const existing = this.hulls.state.baselines?.find(b => b.id === incoming?.id);
    return !!existing && !hullBaselinesEqual(existing, incoming);
  }
  captureBaseline(): void {
    try {
      const snapshot = this.hulls.captureBaseline(this.hulls.drafts.newBaselineName);
      this.hulls.drafts.newBaselineName = ''; this.draftConfig.baselineId = snapshot.id; this.updatePreview();
      this.hulls.message = 'Baseline captured from all loaded original records. Apply configuration to use it.';
    } catch (error) { this.hulls.message = (error as Error).message; }
  }
  async readBaseline(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0], owner = this.hulls.state, generation = ++this.baselineRead;
    if (!file) return;
    this.discardBaselineImport();
    try {
      const snapshot = parseHullBaselineImport(JSON.parse(await file.text()));
      if (!this.alive || generation !== this.baselineRead || owner !== this.hulls.state) return;
      this.hulls.drafts.baselineImport = snapshot; this.hulls.drafts.baselineImportOwner = owner;
    } catch (error) { if (this.alive && generation === this.baselineRead && owner === this.hulls.state) this.hulls.message = (error as Error).message; }
    finally { input.value = ''; if (this.alive) this.cd.markForCheck(); }
  }
  applyBaselineImport(asNew = false): void {
    const snapshot = this.hulls.drafts.baselineImport;
    if (!snapshot) return;
    try {
      const imported = this.hulls.addBaseline(asNew ? { ...snapshot, id: 'baseline-' + crypto.randomUUID() } : snapshot,
        this.hulls.drafts.baselineImportOwner);
      this.discardBaselineImport(); this.draftConfig.baselineId = imported.id; this.updatePreview();
      this.hulls.message = 'Baseline imported using exact original IDs. Apply configuration to use it.';
    } catch (error) { this.hulls.message = (error as Error).message; }
  }
  discardBaselineImport(): void {
    this.hulls.drafts.baselineImport = undefined; this.hulls.drafts.baselineImportOwner = undefined;
  }
  downloadBaseline(): void {
    const baseline = this.selectedBaseline;
    if (baseline) saveAs(new Blob([JSON.stringify({ format: 'microbetrace-analytical-baseline', version: 1, baseline }, null, 2)],
      { type: 'application/json' }), 'analytical-hulls-baseline.json');
  }
  csv(value: string): string[] { return value.split(',').map(x => x.trim()).filter(Boolean); }
  addField(field: string, checked: boolean): void {
    const config = this.draftConfig;
    config.missingFields = config.missingFields.filter(f => f.field !== field);
    if (checked) config.missingFields.push({ field, kinds: [], missingTokens: [] });
    this.updatePreview();
  }
  hasField(field: string): boolean { return this.draftConfig.missingFields.some(f => f.field === field); }
  showAffected(metric: Pick<HullMetric, 'affectedIds'>, label = 'Affected records'): void {
    this.warningMembers = metric.affectedIds || []; this.memberFilterLabel = label; this.memberSearch = '';
    this.cd.markForCheck(); this.refreshViewports(); this.focusReviewControl('hull-members-heading', 120, true);
  }
  get unsupportedSavedState(): boolean { return this.hulls.state.recovery?.some(entry => entry.kind === 'unsupported-version') || false; }
  downloadRecovery(): void {
    const recovery = this.hulls.state.recovery;
    if (!recovery?.length) return;
    saveAs(new Blob([JSON.stringify({ format: 'analytical-groups-recovery', version: 1, savedStates: recovery }, null, 2)],
      { type: 'application/json' }), 'analytical-hulls-recovery.json');
  }
  private exportIds(): string[] {
    return this.exportScope === 'all' ? this.hulls.groups.map(g => g.id)
      : this.exportScope === 'comparison' ? [...this.hulls.state.compared] : [this.hulls.inspectedId].filter(Boolean);
  }
  private csvRows(rows: any[]): string {
    const fields = [...new Set(rows.flatMap(row => Object.keys(row)))];
    return Papa.unparse({ fields, data: rows.map(row => fields.map(field => row[field] ?? '')) }, { escapeFormulae: true });
  }
  async exportMembers(): Promise<void> {
    if (this.exporting) return;
    this.exporting = true;
    const context = this.hulls.context;
    try {
      const ids = this.exportIds(), rows: any[] = [];
      if (!ids.length) throw new Error('Inspect a group or choose comparison groups first.');
      for (let i = 0; i < ids.length; i++) {
        if (!this.alive || context !== this.hulls.context) throw new Error('Export cancelled because analytical inputs changed.');
        const group = this.hulls.byId.get(ids[i]);
        if (!group) rows.push({ group_id: ids[i], group: this.hulls.comparisonLabel(ids[i]), status: 'unresolved group' });
        else {
          const included = new Set(group.includedIds), loaded = new Set(group.loadedIds);
          [...group.loadedIds, ...group.unresolvedIds].forEach(id => rows.push({
            group_id: group.id, group: group.label, source: group.source, member_id: id,
            loaded: loaded.has(id), included: included.has(id), selected: this.hulls.nodes.get(id)?.selected === true,
            status: loaded.has(id) ? 'loaded' : 'unresolved reference', input_revision: context.revision,
          }));
        }
        if (i % 20 === 19) await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (!this.alive || context !== this.hulls.context) throw new Error('Export cancelled because analytical inputs changed.');
      saveAs(new Blob([this.csvRows(rows)], { type: 'text/csv;charset=utf-8' }), 'analytical-hull-members.csv');
    } catch (error) { if (this.alive) this.hulls.message = (error as Error).message; }
    finally { this.exporting = false; if (this.alive) this.cd.markForCheck(); }
  }
  async export(format: 'json' | 'csv'): Promise<void> {
    const service = this.hulls, context = service.context;
    if (!context || this.exporting) return;
    this.exporting = true;
    try {
      const ids = this.exportIds();
      if (!ids.length) throw new Error('Inspect a group or choose comparison groups first.');
      const rows: any[] = [];
      const evidence = JSON.parse(JSON.stringify(service.evidence()));
      for (let i = 0; i < ids.length; i++) {
        if (!this.alive || context !== service.context) throw new Error('Export cancelled because analytical inputs changed.');
        const g = service.byId.get(ids[i]);
        const membership = new Set(g?.includedIds || []);
        const internalRelationshipIds: string[] = [], externalRelationshipIds: string[] = [];
        if (g) context.links.forEach(link => {
          const source = membership.has(String(typeof link.source === 'object' ? link.source._id ?? link.source.id : link.source));
          const target = membership.has(String(typeof link.target === 'object' ? link.target._id ?? link.target.id : link.target));
          if (link.id != null && (source || target)) (source && target ? internalRelationshipIds : externalRelationshipIds).push(String(link.id));
        });
        rows.push(g ? { ...g, internalRelationshipIds, externalRelationshipIds,
          summary: JSON.parse(JSON.stringify(await service.resolvedSummary(g.id))),
          selectedMemberIds: g.loadedIds.filter(id => service.nodes.get(id)?.selected),
          pendingProviders: service.pendingProviders.has(g.id) } : { id: ids[i], label: service.comparisonLabel(ids[i]), status: 'unresolved' });
        if (i % 20 === 19) await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (!this.alive || context !== service.context) throw new Error('Export cancelled because analytical inputs changed.');
      const capture = { ...evidence, groups: rows, exportedAt: new Date().toISOString() };
      const csvRows: any[] = [];
      rows.forEach(g => {
        if (!g.summary) { csvRows.push({ group_id: g.id, group: g.label, status: 'unresolved' }); return; }
        Object.entries(g.summary.metrics).forEach(([key, m]: [string, HullMetric]) => csvRows.push({
          group_id: g.id, group: g.label, source: g.source, metric: key, status: m.status,
          value: typeof m.value === 'object' ? JSON.stringify(m.value) : m.value ?? '',
          unit: m.unit, assessed: m.assessed ?? '', eligible: m.eligible ?? '', definition: m.definition,
          population_unit: m.populationUnit || '', provenance: JSON.stringify(m.provenance || {}),
          metric_verification: JSON.stringify(m.metricVerification || {}),
          date_interpretation: JSON.stringify(m.dateInterpretation || {}),
          assessment_parameters: JSON.stringify(m.parameters || {}), assessment_breakdown: JSON.stringify(m.breakdown || []),
          limitation: m.reason || '', issues: g.summary.issues.join('; '),
          configuration: JSON.stringify(context.config), scope: JSON.stringify(context.scope), revision: context.revision,
          loaded_member_ids: JSON.stringify(g.loadedIds), included_member_ids: JSON.stringify(g.includedIds),
          unresolved_member_ids: JSON.stringify(g.unresolvedIds), selected_member_ids: JSON.stringify(g.selectedMemberIds),
          internal_relationship_ids: JSON.stringify(g.internalRelationshipIds), external_relationship_ids: JSON.stringify(g.externalRelationshipIds),
          pending_shared_assessment: g.pendingProviders,
        }));
      });
      saveAs(new Blob([format === 'json' ? JSON.stringify(capture, null, 2) : this.csvRows(csvRows)],
        { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }), 'analytical-hulls.' + format);
    } catch (error) { if (this.alive) service.message = (error as Error).message; }
    finally { this.exporting = false; if (this.alive) this.cd.markForCheck(); }
  }
  ngOnDestroy(): void {
    this.baselineRead++;
    this.comparisonResizeObserver?.disconnect();
    this.releaseConfigurationEditor?.();
    if (this.reviewFrame !== undefined) cancelAnimationFrame(this.reviewFrame);
    this.cancelReplacement();
    this.alive = false; this.subscription.unsubscribe();
    if (this.viewportFrame !== undefined) cancelAnimationFrame(this.viewportFrame);
  }
}
