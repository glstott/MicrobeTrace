import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { HullSelectionMode } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { HullMetadataKind, HullResultValueMode, hullMetadataSignature, hullPlotPercentage, hullPlotDisplayValue } from '@app/contactTraceCommonServices/analytical-hulls-comparison.model';
import { buildHullReference, HullReferenceResult, HullReferenceRow } from '@app/contactTraceCommonServices/analytical-hulls-reference.model';
import { buildHullIntersections, HullIntersectionResult, HullIntersectionRow } from '@app/contactTraceCommonServices/analytical-hulls-overlap.model';
import { HullResultPlot, HullResultRow } from '@app/contactTraceCommonServices/analytical-hulls-results.model';
import { HullResultsExportSource } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';

@Component({
  selector: 'app-analytical-group-comparisons', standalone: true,
  imports: [CommonModule, FormsModule, AnalyticalHullResultPlotComponent],
  templateUrl: './analytical-group-comparisons.component.html', styleUrls: ['./analytical-group-comparisons.component.scss'],
})
export class AnalyticalGroupComparisonsComponent implements OnChanges, OnDestroy {
  @Input() analysis = 'reference';
  @Input() displayMode: 'tables' | 'visualizations' = 'visualizations';
  @Input() field = '';
  @Input() metadataKind: HullMetadataKind = 'auto';
  @Input() valueMode: HullResultValueMode = 'counts';
  @Input() referenceTargetId = '';
  @Input() referenceMode: 'remaining' | 'group' = 'remaining';
  @Input() referenceGroupId = '';
  @Input() overlapView: 'pairs' | 'combinations' = 'pairs';
  @Input() selectionMode: HullSelectionMode = 'replace';
  @Input() exporting = false;
  @Output() choices = new EventEmitter<{ referenceTargetId: string; referenceMode: 'remaining' | 'group'; referenceGroupId: string; overlapView: 'pairs' | 'combinations' }>();
  @Output() tableExport = new EventEmitter<Extract<HullResultsExportSource, { kind: 'table' }>>();
  reference?: HullReferenceResult;
  intersections?: HullIntersectionResult;
  targetOptions: { id: string; label: string }[] = [];
  referenceOptions: { id: string; label: string }[] = [];
  groupSearch = '';
  page = 0;
  readonly pageSize = 12;
  selectedCount = 0;
  axisMinimum = 0;
  axisMaximum = 1;
  metadata: Record<string, unknown> = {};
  referenceMetadata: Record<string, unknown> = {};
  private key = '';
  private owner: unknown;
  private subscription: Subscription;
  constructor(public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    this.subscription = hulls.changes.subscribe(() => { this.refresh(); this.cd.markForCheck(); });
  }
  get targetId(): string { return this.referenceTargetId || this.hulls.state.compared[0] || ''; }
  ngOnChanges(): void { this.refresh(); }
  change(): void {
    this.page = 0;
    this.choices.emit({ referenceTargetId: this.referenceTargetId, referenceMode: this.referenceMode,
      referenceGroupId: this.referenceGroupId, overlapView: this.overlapView });
    this.refresh();
  }
  updateOptions(): void {
    const query = this.groupSearch.trim().toLocaleLowerCase();
    const choices = (ids: readonly string[], chosen: string) => {
      const matching = [...new Set(ids)].filter(id => this.hulls.comparisonLabel(id).toLocaleLowerCase().includes(query)).slice(0, 100);
      if (chosen && !matching.includes(chosen)) matching.unshift(chosen);
      return matching.map(id => ({ id, label: this.hulls.comparisonLabel(id) + (this.hulls.byId.has(id) ? '' : ' (unresolved)') }));
    };
    this.targetOptions = choices(this.hulls.state.compared, this.targetId);
    this.referenceOptions = choices(this.hulls.groups.map(group => group.id), this.referenceGroupId);
  }
  refresh(): void {
    const context = this.hulls.context;
    if (!context) return;
    if (this.owner !== this.hulls.state) { this.owner = this.hulls.state; this.page = 0; this.groupSearch = ''; this.key = ''; }
    this.selectedCount = this.hulls.selectedOriginalIds().length;
    this.updateOptions();
    const groups = this.hulls.state.compared.map(id => this.hulls.byId.get(id));
    const key = JSON.stringify([context.revision, this.analysis, this.targetId, this.referenceMode, this.referenceGroupId,
      this.overlapView, this.field, this.metadataKind, this.valueMode,
      this.analysis === 'reference' ? hullMetadataSignature(context, this.hulls.nodes, this.field) : '',
      groups.map(group => group ? [group.id, group.label, group.includedIds] : null),
      this.analysis === 'reference' ? [this.hulls.byId.get(this.referenceGroupId)?.label, this.hulls.byId.get(this.referenceGroupId)?.includedIds] : null]);
    if (key === this.key) return;
    this.key = key; this.page = 0;
    if (this.analysis === 'reference') {
      this.reference = buildHullReference(context, this.hulls.nodes, this.hulls.state.compared.includes(this.targetId) ? this.hulls.byId.get(this.targetId) : undefined,
        this.referenceMode === 'remaining' ? 'remaining' : this.hulls.byId.get(this.referenceGroupId), this.field, this.metadataKind, this.valueMode);
      this.intersections = undefined;
    } else {
      this.reference = undefined;
      const loaded = new Set([...context.includedIds].filter(id => this.hulls.nodes.has(id)));
      this.intersections = buildHullIntersections(groups, loaded);
    }
    const values = this.reference?.plots.flatMap(plot => plot.rows.map(row => hullPlotDisplayValue(plot, row)).filter((value): value is number => value !== null)) || [];
    this.axisMinimum = this.reference?.numeric ? values.reduce((min, value) => Math.min(min, value), Infinity) : 0;
    this.axisMaximum = this.reference?.numeric ? values.reduce((max, value) => Math.max(max, value), -Infinity)
      : this.valueMode === 'percentages' ? 100 : values.reduce((max, value) => Math.max(max, value), 1);
    this.metadata = this.buildMetadata();
    this.referenceMetadata = { ...this.metadata, groupId: this.referenceMode === 'group' ? this.referenceGroupId : '', population: 'reference',
      group: this.reference?.referenceLabel, includedOriginalRecords: this.reference?.referenceIds.length };
  }
  private buildMetadata(): Record<string, unknown> {
    return { revision: this.hulls.context?.revision, scope: this.hulls.context?.scope, configuration: this.hulls.state.config,
      analysis: this.analysis, comparedGroups: [...this.hulls.state.compared], metadataField: this.field, metadataKind: this.metadataKind,
      metadataInputRevision: this.analysis === 'reference' && this.hulls.context ? hullMetadataSignature(this.hulls.context, this.hulls.nodes, this.field) : '',
      groupId: this.reference?.groupId, group: this.reference?.groupLabel, includedOriginalRecords: this.reference?.groupIds.length,
      referenceMode: this.referenceMode, referenceGroupId: this.referenceGroupId,
      targetOriginalIds: this.reference?.groupIds, referenceOriginalIds: this.reference?.referenceIds,
      overlapView: this.overlapView, valueMode: this.valueMode, populationUnit: 'included original records' };
  }
  snapshot(): unknown { this.refresh(); return { ...this.metadata, reference: this.reference, intersections: this.intersections }; }
  get intersectionRows(): HullIntersectionRow[] { return (this.overlapView === 'pairs' ? this.intersections?.pairs : this.intersections?.combinations) || []; }
  get rows(): (HullReferenceRow | HullIntersectionRow)[] { return this.reference?.rows || this.intersectionRows; }
  get visibleRows() { return this.rows.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize); }
  get lastPage(): number { return Math.max(0, Math.ceil(this.rows.length / this.pageSize) - 1); }
  move(delta: number): void { this.page = Math.max(0, Math.min(this.lastPage, this.page + delta)); }
  number(value: number | null | undefined): string { return value == null || !Number.isFinite(value) ? 'Unavailable' : value.toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  share(value: number | null | undefined, total: number | undefined): string {
    const share = value === undefined ? null : hullPlotPercentage({ value, total } as HullResultRow);
    return share === null ? 'Unavailable' : this.number(share) + '%';
  }
  delta(row: HullReferenceRow): string { return row.difference === null ? 'Unavailable' : (row.difference > 0 ? '+' : '') + this.number(row.difference) + (this.reference?.numeric ? ' ' + this.field : ' pp'); }
  pair(a: string, b: string): HullIntersectionRow | undefined { return this.intersections?.pairs.find(row => row.groupIds.includes(a) && row.groupIds.includes(b) && row.groupIds.length === (a === b ? 1 : 2)); }
  heat(row: HullIntersectionRow | undefined): string { return 'rgba(0, 123, 175,' + (.08 + .7 * (row?.union ? row.value! / row.union : 0)) + ')'; }
  combinationWidth(row: HullIntersectionRow): number { return 100 * row.value! / Math.max(1, ...(this.intersections?.combinations || []).map(row => row.value!)); }
  labels(ids: readonly string[]): string { return ids.map(id => this.hulls.comparisonLabel(id)).join(' ∩ ') || 'None'; }
  select(row: HullResultRow, side: 'target' | 'reference' = 'target'): void {
    this.hulls.sync(); this.refresh();
    const current: HullResultRow[] = [...this.rows, ...(this.intersections?.unique || [])];
    if (!current.includes(row)) return;
    const ids = side === 'reference' ? (row as HullReferenceRow).referenceIds : row.affectedIds;
    if (ids?.length) this.hulls.selectRecords(ids.filter(id => this.hulls.context?.includedIds.has(id) && this.hulls.nodes.has(id)), this.selectionMode);
  }
  csv(kind: 'reference' | 'pairs' | 'combinations' | 'unique'): void {
    this.hulls.sync(); this.refresh();
    if (this.exporting) return;
    let plot: HullResultPlot | undefined;
    if (kind === 'reference') plot = this.reference?.available ? this.reference.plot : undefined;
    else if (this.intersections?.available) plot = { id: 'overlap-' + kind, title: kind === 'unique' ? 'Records unique to each group' : kind === 'pairs' ? 'Pairwise intersections' : 'Exact membership combinations',
      kind: 'bar', unit: 'original records', rows: this.intersections[kind], empty: '',
      note: 'Uses all ' + this.intersections.groups.length + ' compared groups, independently of overview search and paging. '
        + 'Pairwise intersections are inclusive; exact combinations exclude every other compared group. Percentages use all included original records.', valueMode: 'percentages' };
    if (plot) this.tableExport.emit({ kind: 'table', plot, metadata: this.metadata });
  }
  plotSelection(plotIndex: number, row: HullResultRow): void {
    this.hulls.sync(); this.refresh();
    if (!this.reference?.plots[plotIndex]?.rows.includes(row) || !row.affectedIds?.length) return;
    this.hulls.selectRecords(row.affectedIds, this.selectionMode);
  }
  ngOnDestroy(): void { this.subscription.unsubscribe(); }
}
