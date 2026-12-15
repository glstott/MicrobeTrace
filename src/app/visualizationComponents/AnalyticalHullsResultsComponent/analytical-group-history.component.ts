import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { saveAs } from 'file-saver';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullHistoryService } from '@app/contactTraceCommonServices/analytical-hulls-history.service';
import { compareHullHistoricalSnapshots, HULL_SNAPSHOT_FORMAT, HULL_SNAPSHOT_MAX_BYTES, HullHistoricalSnapshot, HullSnapshotDifference } from '@app/contactTraceCommonServices/analytical-hulls-history.model';
import { buildHullGrowthTrends, HullTrendSeries } from '@app/contactTraceCommonServices/analytical-hulls-trends.model';
import { HullHistoryViewPreferences, normalizeHullHistoryViewPreferences } from '@app/contactTraceCommonServices/analytical-hulls-view-preferences.model';
import { HullResultPlot, HullResultRow } from '@app/contactTraceCommonServices/analytical-hulls-results.model';
import { HullResultValueMode, hullPlotDisplayValue, hullPlotWithValueMode } from '@app/contactTraceCommonServices/analytical-hulls-comparison.model';
import { HullSelectionMode } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { HullResultsExportSource } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';
import { AnalyticalSnapshotLibraryComponent } from './analytical-snapshot-library.component';

@Component({ selector: 'app-analytical-group-history', standalone: true, imports: [CommonModule, FormsModule, AnalyticalHullResultPlotComponent, AnalyticalSnapshotLibraryComponent],
  templateUrl: './analytical-group-history.component.html', styleUrls: ['./analytical-group-history.component.scss'] })
export class AnalyticalGroupHistoryComponent implements OnChanges, OnDestroy {
  @Input() analysis = 'trends';
  @Input() displayMode: 'tables' | 'visualizations' = 'visualizations';
  @Input() valueMode: HullResultValueMode = 'counts';
  @Input() selectionMode: HullSelectionMode = 'replace';
  @Input() metadataField = '';
  @Input() settings: HullHistoryViewPreferences = normalizeHullHistoryViewPreferences();
  @Input() exporting = false;
  @Output() settingsChange = new EventEmitter<HullHistoryViewPreferences>();
  @Output() metadataFieldChange = new EventEmitter<string>();
  @Output() tableExport = new EventEmitter<Extract<HullResultsExportSource, { kind: 'table' }>>();
  series: (HullTrendSeries & { metadata: Record<string, unknown> })[] = [];
  snapshots: readonly HullHistoricalSnapshot[] = [];
  difference?: HullSnapshotDifference;
  availableSummaries: HullSnapshotDifference['summaries'] = [];
  unavailableSummaries: HullSnapshotDifference['summaries'] = [];
  snapshotName = '';
  message = '';
  error = '';
  busy = false;
  allowForeign = false;
  groupPage = 0;
  periodPage = 0;
  axisMaximum = 1;
  selectedCount = 0;
  metadata: Record<string, unknown> = {};
  private key = '';
  private owner?: object;
  private historyOwner?: readonly HullHistoricalSnapshot[];
  private captureController?: AbortController;
  private disposed = false;
  private subscription: Subscription;
  constructor(public hulls: AnalyticalHullsService, public history: AnalyticalHullHistoryService, private cd: ChangeDetectorRef) {
    this.subscription = hulls.changes.subscribe(() => { this.refresh(); this.cd.markForCheck(); });
  }
  ngOnChanges(): void { this.refresh(); }
  get before() { return this.snapshots.find(s => s.id === this.settings.beforeSnapshotId); }
  get after() { return this.snapshots.find(s => s.id === this.settings.afterSnapshotId); }
  get beforeGroups() { return this.before?.groups || []; }
  get afterGroups() { return this.after?.groups || []; }
  get visibleSeries() { return this.series.slice(this.groupPage * 4, (this.groupPage + 1) * 4); }
  get lastGroupPage() { return Math.max(0, Math.ceil(this.series.length / 4) - 1); }
  get lastPeriodPage() { return Math.max(0, Math.ceil(this.settings.periods / 12) - 1); }
  get canCancelCapture() { return this.busy && !!this.captureController; }
  get missingBeforeGroup() { return !!this.settings.beforeGroupId && !this.beforeGroups.some(entry => entry.group.id === this.settings.beforeGroupId); }
  get missingAfterGroup() { return !!this.settings.afterGroupId && !this.afterGroups.some(entry => entry.group.id === this.settings.afterGroupId); }
  get capturedFields() { return [...new Set([...(this.before?.context.fields || []), ...(this.after?.context.fields || [])])].sort(); }
  chooseHistoricalField(field: string): void { this.metadataField = field; this.metadataFieldChange.emit(field); this.refresh(); }
  change(resetForeign = true): void {
    this.settings = normalizeHullHistoryViewPreferences(this.settings);
    if (resetForeign) this.allowForeign = false;
    this.settingsChange.emit({ ...this.settings }); this.groupPage = 0; this.periodPage = 0; this.refresh();
  }
  chooseSnapshot(side: 'before' | 'after'): void {
    const snapshot = side === 'before' ? this.before : this.after;
    const key = side === 'before' ? 'beforeGroupId' : 'afterGroupId';
    // Retain exact identities only; never infer correspondence from a label.
    if (!snapshot?.groups.some(entry => entry.group.id === this.settings[key])) {
      const otherId = side === 'before' ? this.settings.afterGroupId : this.settings.beforeGroupId;
      this.settings[key] = snapshot?.groups.some(entry => entry.group.id === otherId) ? otherId : '';
    }
    this.change();
  }
  refresh(): void {
    if (!this.hulls.context || this.disposed) return;
    if (this.owner !== this.hulls.state) { this.owner = this.hulls.state; this.allowForeign = false; this.message = ''; this.error = ''; this.key = ''; this.captureController?.abort(); }
    this.selectedCount = this.hulls.selectedOriginalIds().length;
    try { this.snapshots = this.history.snapshots(); } catch (error) { this.snapshots = []; this.error = (error as Error).message; }
    if (this.historyOwner !== this.snapshots) {
      this.historyOwner = this.snapshots; this.key = '';
      if (!this.before || !this.after) this.allowForeign = false;
    }
    const key = JSON.stringify([this.hulls.context.revision, this.hulls.state.compared.map(id => this.hulls.byId.get(id)),
      this.analysis, this.valueMode, this.settings, this.allowForeign, this.metadataField]);
    if (key === this.key) return;
    this.key = key;
    this.metadata = { analysis: this.analysis, revision: this.hulls.context.revision, configuration: this.hulls.state.config,
      scope: this.hulls.context.scope, comparedGroups: [...this.hulls.state.compared], settings: { ...this.settings } };
    if (this.analysis === 'trends') {
      this.series = buildHullGrowthTrends(this.hulls.context, this.hulls.state.compared.map(id => this.hulls.byId.get(id)), this.hulls.nodes, this.settings, this.valueMode)
        .map(entry => ({ ...entry, metadata: { ...this.metadata, groupId: entry.id, group: entry.label,
          includedOriginalRecords: this.hulls.byId.get(entry.id)?.includedIds.length } }));
      this.axisMaximum = this.valueMode === 'percentages' ? 100 : this.series.reduce((max, series) => series.plot.rows.reduce((n, row) => Math.max(n, hullPlotDisplayValue(series.plot, row) || 0), max), 1);
      this.groupPage = Math.min(this.groupPage, this.lastGroupPage); this.periodPage = Math.min(this.periodPage, this.lastPeriodPage);
    } else {
      this.difference = compareHullHistoricalSnapshots(this.before, this.after, this.settings.beforeGroupId, this.settings.afterGroupId, this.allowForeign, this.metadataField);
      this.difference.membership = hullPlotWithValueMode(this.difference.membership, this.valueMode, 0, 'the union of both historical included memberships');
      this.difference.membership.rows.forEach(row => { row.actionDisabled = !this.selectable(row).length; });
      // A missing numerical delta does not make a summary unavailable: dates,
      // categories, changed units and one-sided values must remain visible.
      const beforeGroup = this.beforeGroups.find(entry => entry.group.id === this.settings.beforeGroupId);
      const afterGroup = this.afterGroups.find(entry => entry.group.id === this.settings.afterGroupId);
      const beforeMetrics = beforeGroup?.summary.metrics, afterMetrics = afterGroup?.summary.metrics;
      this.availableSummaries = []; this.unavailableSummaries = [];
      for (const row of this.difference.summaries) {
        const available = row.id === 'included-records' || (row.id.startsWith('snapshot-metadata:')
          ? row.before !== 'Unavailable' || row.after !== 'Unavailable'
          : [beforeMetrics?.[row.id], afterMetrics?.[row.id]].some(metric => metric && ['available', 'partial'].includes(metric.status)));
        (available ? this.availableSummaries : this.unavailableSummaries).push(row);
      }
      const source = (snapshot?: HullHistoricalSnapshot) => snapshot ? { id: snapshot.id, name: snapshot.name, capturedAt: snapshot.capturedAt,
        datasetId: snapshot.context.datasetId, revision: snapshot.context.revision, configuration: snapshot.context.config, scope: snapshot.context.scope,
        fields: snapshot.context.fields, includedPopulationCount: snapshot.context.includedPopulationIds.length } : undefined;
      this.metadata = { ...this.metadata, groupId: this.settings.afterGroupId, beforeSnapshot: source(this.before), afterSnapshot: source(this.after), allowForeignIds: this.allowForeign,
        exportScopeLabel: this.before && this.after && beforeGroup && afterGroup
          ? `${this.before.name} (${beforeGroup.group.label}) → ${this.after.name} (${afterGroup.group.label})` : undefined };
      this.metadata.metadataField = this.metadataField;
    }
  }
  async capture(): Promise<void> {
    if (this.busy || this.exporting) return;
    this.busy = true; this.error = ''; this.message = ''; const controller = new AbortController(); this.captureController = controller;
    try {
      const snapshot = await this.history.capture(this.snapshotName, this.metadataField, controller.signal);
      if (this.disposed) return;
      const old = this.settings.afterSnapshotId || this.settings.beforeSnapshotId;
      const oldGroupId = old ? this.settings.afterSnapshotId ? this.settings.afterGroupId : this.settings.beforeGroupId : '';
      if (old && old !== snapshot.id) { this.settings.beforeSnapshotId = old; this.settings.beforeGroupId = oldGroupId; }
      this.settings.afterSnapshotId = snapshot.id;
      // Preserve an explicit identity even when the new capture lacks that group.
      this.settings.afterGroupId = oldGroupId || snapshot.groups[0].group.id;
      if (!this.settings.beforeSnapshotId) { this.settings.beforeSnapshotId = snapshot.id; this.settings.beforeGroupId = this.settings.afterGroupId; }
      this.snapshotName = ''; this.message = 'Saved “' + snapshot.name + '” with ' + snapshot.groups.length + ' groups and frozen analytical context. Save the session to keep it.';
      this.change();
    } catch (error) { if (!this.disposed) this.error = (error as Error).message; }
    finally { this.captureController = undefined; if (!this.disposed) { this.busy = false; this.refresh(); this.cd.markForCheck(); } }
  }
  cancelCapture(): void { this.captureController?.abort(); }
  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0], state = this.hulls.common.session.state;
    input.value = ''; if (!file || this.busy || this.exporting) return;
    this.busy = true; this.error = '';
    try {
      if (file.size > HULL_SNAPSHOT_MAX_BYTES) throw new Error('Snapshot files must be at most 10 MB.');
      const value = JSON.parse(await file.text());
      if (this.disposed || state !== this.hulls.common.session.state) throw new Error('The session changed during import. Import again in the intended session.');
      if (value.format !== HULL_SNAPSHOT_FORMAT || value.version !== 1) throw new Error('Choose a version 1 Analytical Groups snapshot JSON file. ID-only baselines do not contain historical summaries.');
      const snapshot = this.history.importSnapshot(value.snapshot); this.message = 'Imported “' + snapshot.name + '”. Save the session to keep it.'; this.refresh();
    } catch (error) { if (!this.disposed) this.error = (error as Error).message; }
    finally { if (!this.disposed) { this.busy = false; this.cd.markForCheck(); } }
  }
  download(snapshot: HullHistoricalSnapshot | undefined): void {
    if (!snapshot || this.exporting || this.busy) return;
    saveAs(new Blob([JSON.stringify({ format: HULL_SNAPSHOT_FORMAT, version: 1, snapshot })], { type: 'application/json' }), 'analytical-group-snapshot.json');
  }
  selectable(row: HullResultRow): string[] { return (row.affectedIds || []).filter(id => this.hulls.nodes.has(id) && this.hulls.context.includedIds.has(id)); }
  select(row: HullResultRow): void {
    this.hulls.sync(); this.refresh();
    const rows = this.analysis === 'trends' ? this.series.flatMap(series => series.plot.rows) : this.difference?.membership.rows || [];
    if (!rows.includes(row)) return;
    const ids = this.selectable(row);
    if (ids.length) { this.hulls.selectRecords(ids, this.selectionMode); this.message = 'Applied selection to ' + ids.length + ' currently included original records. Historical counts are unchanged.'; }
  }
  csvSummary(): void {
    if (this.exporting || !this.difference?.available) return;
    const plot: HullResultPlot = { id: 'snapshot-summary-changes', title: 'Frozen summary changes', kind: 'table', unit: 'metric-specific', empty: '', note: this.difference.warnings.join(' '),
      rows: this.difference.summaries.map(row => ({ id: row.id, label: row.label, value: row.difference, detail: row.detail,
        exportValues: { before_value: row.before, after_value: row.after, difference: row.difference, metric_unit: row.unit } })) };
    this.tableExport.emit({ kind: 'table', plot, metadata: this.metadata });
  }
  snapshot(): unknown { this.refresh(); return { ...this.metadata, beforeSnapshot: this.analysis === 'snapshots' ? this.before : undefined,
    afterSnapshot: this.analysis === 'snapshots' ? this.after : undefined, series: this.analysis === 'trends' ? this.series : undefined,
    difference: this.analysis === 'snapshots' ? this.difference : undefined }; }
  number(value: number | null): string { return value === null ? 'Unavailable' : (value > 0 ? '+' : '') + value.toLocaleString('en-US', { maximumFractionDigits: 3 }); }
  ngOnDestroy(): void { this.disposed = true; this.captureController?.abort(); this.subscription.unsubscribe(); }
}
