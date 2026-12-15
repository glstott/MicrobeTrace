import { CommonModule } from '@angular/common';
import { AfterViewChecked, Component, ElementRef, EventEmitter, Input, OnChanges, Output, ViewChild } from '@angular/core';
import { saveAs } from 'file-saver';
import { HullResultPlot, HullResultRow, hullResultNumber } from '@app/contactTraceCommonServices/analytical-hulls-results.model';
import type { HullResultsExportSource } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import type { HullSelectionMode } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { hullPlotDisplayValue, hullPlotIsPercentage, hullPlotPercentageLabel } from '@app/contactTraceCommonServices/analytical-hulls-comparison.model';

@Component({
  selector: 'app-analytical-hull-result-plot', standalone: true, imports: [CommonModule],
  templateUrl: './analytical-hull-result-plot.component.html', styleUrls: ['./analytical-hull-result-plot.component.scss'],
})
export class AnalyticalHullResultPlotComponent implements OnChanges, AfterViewChecked {
  @Input() plot: HullResultPlot;
  @Input() metadata: Record<string, unknown> = {};
  @Input() feedback = '';
  @Input() selectionMode: HullSelectionMode = 'replace';
  @Input() showTable = true;
  @Input() showChart = true;
  @Input() externalPaging = false;
  @Input() fullChart = false;
  @Input() chartPage?: number;
  @Input() axisMaximum?: number;
  @Input() axisMinimum?: number;
  @Input() noteAfterChart = false;
  @Input() exporting = false;
  @Output() configure = new EventEmitter<string>();
  @Output() rowAction = new EventEmitter<HullResultRow>();
  @Output() tableExport = new EventEmitter<Extract<HullResultsExportSource, { kind: 'table' }>>();
  @ViewChild('figure') figure?: ElementRef<SVGSVGElement>;
  @ViewChild('rangeStatus') rangeStatus?: ElementRef<HTMLElement>;
  @ViewChild('plotHeading') plotHeading?: ElementRef<HTMLElement>;
  page = 0;
  readonly pageSize = 12;
  activeBar = 0;
  private static nextHint = 0;
  readonly keyboardHintId = 'hull-plot-keyboard-' + AnalyticalHullResultPlotComponent.nextHint++;
  readonly chartId = this.keyboardHintId + '-chart';
  readonly tableId = this.keyboardHintId + '-table';
  readonly rangeId = this.keyboardHintId + '-range';
  private contextKey = '';
  private pendingFocus = false;
  private scaleMaximum = 1;
  ngOnChanges(): void {
    const hadChartFocus = !!this.figure?.nativeElement.contains(document.activeElement);
    const key = String(this.metadata.revision) + ':' + String(this.metadata.groupId) + ':' + String(this.metadata.page) + ':' + String(this.metadata.dateInterval);
    if (key !== this.contextKey) { this.page = 0; this.activeBar = 0; this.contextKey = key; }
    this.page = Math.max(0, Math.min(this.page, this.lastPage));
    this.scaleMaximum = this.plot.rows.reduce((maximum, row) =>
      row.value !== null && Number.isFinite(row.value) ? Math.max(maximum, row.value) : maximum, 1);
    this.ensureActiveBar();
    if (hadChartFocus) this.pendingFocus = true;
  }
  ngAfterViewChecked(): void {
    if (!this.pendingFocus) return;
    this.pendingFocus = false;
    const figure = this.figure?.nativeElement;
    const target = this.canActivate(this.chartRows[this.activeBar])
      ? figure?.querySelector<SVGElement>('[data-plot-bar="' + this.activeBar + '"]') : undefined;
    (target || (this.chartPaging ? figure : undefined) || this.rangeStatus?.nativeElement || this.plotHeading?.nativeElement)
      ?.focus();
  }
  private ensureActiveBar(): void {
    if (!this.canActivate(this.chartRows[this.activeBar])) this.activeBar = Math.max(0, this.chartRows.findIndex(row => this.canActivate(row)));
  }
  get showRange(): boolean { return !this.externalPaging && (this.showTable || this.showChart); }
  get fullChartOnly(): boolean { return this.fullChart && this.showChart && !this.showTable; }
  get chartPaging(): boolean { return this.showChart && !this.externalPaging && !this.fullChartOnly && this.plot.kind !== 'table' && this.lastPage > 0; }
  get pageControls(): string {
    return [this.showChart && this.plot.kind !== 'table' ? this.chartId : '',
      this.showTable || this.plot.kind === 'table' ? this.tableId : ''].filter(Boolean).join(' ');
  }
  get rowRange(): string {
    const page = this.externalPaging && this.chartPage !== undefined ? this.chartPage : this.page;
    const noun = this.plot.kind === 'histogram' ? 'Intervals' : 'Rows';
    if (this.fullChartOnly) return noun + ' 1–' + this.plot.rows.length + ' of ' + this.plot.rows.length + ' · Full range';
    return noun + ' ' + (this.plot.rows.length ? page * this.pageSize + 1 : 0) + '–'
      + (page * this.pageSize + this.tableRows.length) + ' of ' + this.plot.rows.length;
  }
  get pageLabel(): string { return 'Page ' + (this.page + 1) + ' of ' + (this.lastPage + 1); }
  get chartDescription(): string {
    return [this.showRange ? this.rangeId : '', this.interactive || this.chartPaging ? this.keyboardHintId : ''].filter(Boolean).join(' ');
  }
  changePage(offset: number, focusChart = false): void {
    const next = Math.max(0, Math.min(this.lastPage, this.page + offset));
    if (next === this.page) return;
    this.page = next; this.activeBar = 0; this.ensureActiveBar();
    if (focusChart) this.pendingFocus = true;
  }
  pageKeydown(event: KeyboardEvent): void {
    if (!this.chartPaging || !['PageUp', 'PageDown'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) this.changePage(event.key === 'PageUp' ? -1 : 1, true);
  }
  get interactive(): boolean { return this.showChart && this.plot.kind !== 'table' && this.chartRows.some(row => this.canActivate(row)); }
  canActivate(row?: HullResultRow): boolean {
    if (!row || row.actionDisabled || !this.plot.action || row.value === null || !Number.isFinite(row.value)
      || row.status === 'unavailable' || row.status === 'not-assessed') return false;
    return this.plot.action === 'inspect' ? !!row.id : row.value > 0 && !!row.affectedIds?.length;
  }
  activate(row: HullResultRow): void {
    if (this.chartRows.includes(row) && this.canActivate(row)) this.rowAction.emit(row);
  }
  focusBar(index: number): void { if (this.canActivate(this.chartRows[index])) this.activeBar = index; }
  get actionHint(): string {
    if (this.plot.action === 'inspect') return 'Choose a bar to inspect its group.';
    return ({ replace: 'Choose a bar to select its original records.', add: 'Choose a bar to add its original records to the selection.',
      remove: 'Choose a bar to remove its original records from the selection.',
      intersect: 'Choose a bar to keep only selected original records matching it.' })[this.selectionMode];
  }
  get tableActionText(): string {
    if (this.plot.action === 'inspect') return 'Inspect';
    return ({ replace: this.plot.action === 'select' ? 'Select missing' : 'Select records', add: 'Add to selection',
      remove: 'Remove from selection', intersect: 'Keep matching' })[this.selectionMode];
  }
  rowActionLabel(row: HullResultRow): string {
    if (this.plot.action === 'inspect') return 'Inspect ' + row.label;
    if (this.selectionMode === 'replace') return (this.plot.action === 'select' ? 'Select missing records for ' : 'Select original records for ') + row.label;
    return this.selectionMode === 'intersect' ? 'Keep only selected original records matching ' + row.label
      : (this.selectionMode === 'add' ? 'Add original records for ' : 'Remove original records for ') + row.label
        + (this.selectionMode === 'add' ? ' to selection' : ' from selection');
  }
  barLabel(row: HullResultRow): string {
    return (this.plot.action === 'inspect' ? 'Inspect group ' + row.label
      : this.selectionMode !== 'replace' ? this.rowActionLabel(row) + '. ' + new Set(row.affectedIds).size + ' original records match this result'
      : 'Select ' + new Set(row.affectedIds).size + ' original records for ' + this.plot.title + ': ' + row.label)
      + '. ' + this.value(row) + ' ' + (row.unit || this.plot.unit) + '. ' + row.detail;
  }
  barKeydown(event: KeyboardEvent, row: HullResultRow, index: number): void {
    if (!this.canActivate(row) || this.chartRows[index] !== row) return;
    if (['Enter', ' ', 'Spacebar'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      if (!event.repeat) this.activate(row);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const indices = this.chartRows.flatMap((item, i) => this.canActivate(item) ? [i] : []), position = indices.indexOf(index);
    this.activeBar = event.key === 'Home' ? indices[0] : event.key === 'End' ? indices[indices.length - 1]
      : indices[(position + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + indices.length) % indices.length];
    this.figure?.nativeElement.querySelector<SVGElement>('[data-plot-bar="' + this.activeBar + '"]')?.focus();
  }
  get chartRows(): HullResultRow[] {
    return this.fullChartOnly ? this.plot.rows : this.chartPage !== undefined
      ? this.plot.rows.slice(this.chartPage * this.pageSize, (this.chartPage + 1) * this.pageSize) : this.tableRows;
  }
  get labelStep(): number { return Math.max(1, Math.ceil(this.chartRows.length / 5)); }
  showAxisLabel(index: number): boolean {
    const last = this.chartRows.length - 1;
    return index === 0 || index === last || index % this.labelStep === 0 && last - index >= this.labelStep / 2;
  }
  get tableRows(): HullResultRow[] {
    const page = this.externalPaging && this.chartPage !== undefined && this.plot.kind !== 'histogram' && this.plot.kind !== 'box' ? this.chartPage : this.page;
    return this.plot.rows.slice(page * this.pageSize, (page + 1) * this.pageSize);
  }
  get lastPage(): number { return Math.max(0, Math.ceil(this.plot.rows.length / this.pageSize) - 1); }
  get percentages(): boolean { return hullPlotIsPercentage(this.plot); }
  get maximum(): number { return this.percentages ? 100 : Math.max(this.scaleMaximum, this.axisMaximum || 1); }
  get boxMinimum(): number { return this.axisMinimum ?? this.plot.rows[0]?.value ?? 0; }
  get boxMaximum(): number { return this.axisMaximum ?? this.plot.rows[4]?.value ?? 0; }
  boxX(index: number): number {
    const value = this.plot.rows[index]?.value ?? this.boxMinimum;
    if (this.boxMaximum === this.boxMinimum) return 335;
    const scale = Math.max(Math.abs(this.boxMinimum), Math.abs(this.boxMaximum), 1);
    return 60 + 550 * ((value / scale - this.boxMinimum / scale) / (this.boxMaximum / scale - this.boxMinimum / scale));
  }
  get boxDescription(): string { return this.plot.rows.map(row => row.label + ': ' + this.value(row)).join('; ') + '. ' + this.plot.note; }
  get ticks(): number[] { return [...new Set([0, Math.ceil(this.maximum / 2), this.maximum])]; }
  get height(): number { return this.plot.kind === 'box' ? 190 : this.plot.kind === 'histogram' ? 250 : 45 + this.chartRows.length * 32; }
  get step(): number { return 550 / Math.max(1, this.chartRows.length); }
  get histogramBarWidth(): number { return Math.max(.5, this.step - Math.min(2, this.step * .1)); }
  width(row: HullResultRow): number {
    const value = hullPlotDisplayValue(this.plot, row) || 0;
    return 365 * value / this.maximum;
  }
  barHeight(row: HullResultRow): number { return 165 * (hullPlotDisplayValue(this.plot, row) || 0) / this.maximum; }
  label(row: HullResultRow): string { return row.label.length > 24 ? row.label.slice(0, 22) + '…' : row.label; }
  value(row: HullResultRow): string {
    const value = hullPlotDisplayValue(this.plot, row);
    return value === null ? row.status === 'not-assessed' ? 'Not assessed' : 'Unavailable'
      : this.percentages ? hullPlotPercentageLabel(row) : hullResultNumber(value);
  }
  percentage(row: HullResultRow): string { return hullPlotPercentageLabel(row); }
  count(row: HullResultRow): string { return row.value === null ? 'Unavailable' : hullResultNumber(row.value); }
  tick(value: number): string { return hullResultNumber(value); }
  axisLabel(row: HullResultRow): string {
    return this.plot.id === 'distances' ? Number(row.lower!.toPrecision(4)).toLocaleString('en-US', { maximumSignificantDigits: 4 }) : row.label;
  }
  downloadCsv(): void {
    if (!this.exporting) this.tableExport.emit({ kind: 'table', plot: this.plot, metadata: this.metadata });
  }
  downloadSvg(): void {
    const svg = this.svgForExport();
    if (!svg) return;
    saveAs(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }), 'analytical-groups-' + this.plot.id + '.svg');
  }
  private exportScopeText(): string {
    const { exportScopeLabel, group, includedOriginalRecords, totalGroups, page } = this.metadata;
    if (typeof exportScopeLabel === 'string' && exportScopeLabel.trim()) return exportScopeLabel;
    const count = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
    const parts = typeof group === 'string' && group ? [group, ...(count(includedOriginalRecords) ? [includedOriginalRecords + ' included original records'] : [])]
      : count(totalGroups) ? [totalGroups + ' groups'] : [];
    if (count(page)) parts.push('page ' + page);
    return parts.join(' · ');
  }
  svgForExport(): SVGSVGElement | undefined {
    const svg = this.figure?.nativeElement.cloneNode(true) as SVGSVGElement | undefined;
    if (!svg) return;
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', this.plot.title); svg.removeAttribute('aria-describedby');
    svg.removeAttribute('tabindex'); svg.removeAttribute('id');
    svg.querySelectorAll('[data-plot-bar]').forEach(bar => {
      ['role', 'tabindex', 'aria-label'].forEach(attribute => bar.removeAttribute(attribute));
      bar.removeAttribute('class');
    });
    svg.querySelectorAll('[data-plot-hit], [data-plot-focus]').forEach(element => element.remove());
    const description = document.createElementNS('http://www.w3.org/2000/svg', 'desc');
    description.textContent = this.plot.title + '. ' + this.plot.note
      + (this.showRange ? ' ' + this.rowRange + '. ' + (this.fullChartOnly ? '' : this.pageLabel + '. ') + 'Table CSV contains all ' + this.plot.rows.length + ' rows.' : '')
      + '\n' + JSON.stringify({ ...this.metadata, axisMaximum: this.maximum,
        ...(this.chartPage !== undefined && !this.fullChartOnly ? { chartCategoryPage: this.chartPage + 1 } : {}), ...(this.showRange ? { displayedRows: {
        first: this.fullChartOnly ? 1 : this.page * this.pageSize + 1,
        last: this.fullChartOnly ? this.plot.rows.length : this.page * this.pageSize + this.tableRows.length,
        total: this.plot.rows.length, ...(this.fullChartOnly ? {} : { page: this.page + 1 }) } } : {}) });
    svg.prepend(description);
    const headerHeight = this.showRange ? 80 : 55;
    const content = document.createElementNS(svg.namespaceURI, 'g');
    while (svg.firstChild) content.appendChild(svg.firstChild);
    content.setAttribute('transform', 'translate(0 ' + headerHeight + ')'); svg.appendChild(content);
    svg.setAttribute('viewBox', '0 0 640 ' + (this.height + headerHeight));
    const background = document.createElementNS(svg.namespaceURI, 'rect');
    background.setAttribute('width', '640'); background.setAttribute('height', String(this.height + headerHeight)); background.setAttribute('fill', 'white'); svg.prepend(background);
    const title = document.createElementNS(svg.namespaceURI, 'text');
    title.setAttribute('x', '10'); title.setAttribute('y', '22'); title.setAttribute('font-size', '18'); title.setAttribute('fill', '#344054');
    title.textContent = this.plot.title; svg.appendChild(title);
    const scopeText = this.exportScopeText();
    if (scopeText) {
      const scope = document.createElementNS(svg.namespaceURI, 'text');
      scope.setAttribute('x', '10'); scope.setAttribute('y', '43'); scope.setAttribute('font-size', '14'); scope.setAttribute('fill', '#45556c');
      scope.textContent = scopeText; svg.appendChild(scope);
    }
    if (this.showRange) {
      const range = document.createElementNS(svg.namespaceURI, 'text');
      range.setAttribute('x', '10'); range.setAttribute('y', '64'); range.setAttribute('font-size', '14'); range.setAttribute('fill', '#45556c');
      range.textContent = this.rowRange + (this.fullChartOnly ? '' : ' · ' + this.pageLabel); svg.appendChild(range);
    }
    return svg;
  }
}
