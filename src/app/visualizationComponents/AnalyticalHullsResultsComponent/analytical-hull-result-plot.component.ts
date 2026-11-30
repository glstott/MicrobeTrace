import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, OnChanges, Output, ViewChild } from '@angular/core';
import { saveAs } from 'file-saver';
import * as Papa from 'papaparse';
import { HullResultPlot, HullResultRow, hullResultNumber } from '@app/contactTraceCommonServices/analytical-hulls-results.model';

@Component({
  selector: 'app-analytical-hull-result-plot', standalone: true, imports: [CommonModule],
  templateUrl: './analytical-hull-result-plot.component.html', styleUrls: ['./analytical-hull-result-plot.component.scss'],
})
export class AnalyticalHullResultPlotComponent implements OnChanges {
  @Input() plot: HullResultPlot;
  @Input() metadata: Record<string, unknown> = {};
  @Input() feedback = '';
  @Input() showTable = true;
  @Output() configure = new EventEmitter<string>();
  @Output() rowAction = new EventEmitter<HullResultRow>();
  @ViewChild('figure') figure?: ElementRef<SVGSVGElement>;
  page = 0;
  readonly pageSize = 12;
  activeBar = 0;
  private static nextHint = 0;
  readonly keyboardHintId = 'hull-plot-keyboard-' + AnalyticalHullResultPlotComponent.nextHint++;
  private contextKey = '';
  ngOnChanges(): void {
    const key = String(this.metadata.revision) + ':' + String(this.metadata.groupId) + ':' + String(this.metadata.page);
    if (key !== this.contextKey) { this.page = 0; this.activeBar = 0; this.contextKey = key; }
    this.page = Math.min(this.page, this.lastPage);
    if (!this.canActivate(this.chartRows[this.activeBar])) this.activeBar = Math.max(0, this.chartRows.findIndex(row => this.canActivate(row)));
  }
  get interactive(): boolean { return this.plot.kind !== 'table' && this.chartRows.some(row => this.canActivate(row)); }
  canActivate(row?: HullResultRow): boolean {
    if (!row || !this.plot.action || row.value === null || !Number.isFinite(row.value)
      || row.status === 'unavailable' || row.status === 'not-assessed') return false;
    return this.plot.action === 'inspect' ? !!row.id : row.value > 0 && !!row.affectedIds?.length;
  }
  activate(row: HullResultRow): void {
    if (this.plot.rows.includes(row) && this.canActivate(row)) this.rowAction.emit(row);
  }
  focusBar(index: number): void { if (this.canActivate(this.chartRows[index])) this.activeBar = index; }
  barLabel(row: HullResultRow): string {
    return (this.plot.action === 'inspect' ? 'Inspect group ' + row.label
      : 'Select ' + new Set(row.affectedIds).size + ' original records for ' + this.plot.title + ': ' + row.label)
      + '. ' + this.value(row) + ' ' + (row.unit || this.plot.unit) + '. ' + row.detail;
  }
  barKeydown(event: KeyboardEvent, row: HullResultRow, index: number): void {
    if (!this.canActivate(row) || !this.plot.rows.includes(row)) return;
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
  get chartRows(): HullResultRow[] { return this.plot.kind === 'histogram' ? this.plot.rows : this.plot.rows.slice(0, 12); }
  get labelStep(): number { return Math.max(1, Math.ceil(this.chartRows.length / 5)); }
  get tableRows(): HullResultRow[] { return this.plot.rows.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize); }
  get lastPage(): number { return Math.max(0, Math.ceil(this.plot.rows.length / this.pageSize) - 1); }
  get maximum(): number { return this.plot.kind === 'percent' ? 100 : Math.max(1, ...this.chartRows.map(row => row.value || 0)); }
  get ticks(): number[] { return [...new Set([0, Math.ceil(this.maximum / 2), this.maximum])]; }
  get height(): number { return this.plot.kind === 'histogram' ? 250 : 45 + this.chartRows.length * 32; }
  get step(): number { return 550 / Math.max(1, this.chartRows.length); }
  width(row: HullResultRow): number {
    const value = this.plot.kind === 'percent' ? row.total ? 100 * (row.value || 0) / row.total : 0 : row.value || 0;
    return 365 * value / this.maximum;
  }
  barHeight(row: HullResultRow): number { return 165 * (row.value || 0) / this.maximum; }
  label(row: HullResultRow): string { return row.label.length > 24 ? row.label.slice(0, 22) + '…' : row.label; }
  value(row: HullResultRow): string {
    return row.value === null ? row.status === 'not-assessed' ? 'Not assessed' : 'Unavailable' : this.plot.kind === 'percent'
      ? hullResultNumber(100 * row.value / row.total!) + '%' : hullResultNumber(row.value);
  }
  tick(value: number): string { return hullResultNumber(value); }
  axisLabel(row: HullResultRow): string {
    return this.plot.id === 'distances' ? Number(row.lower!.toPrecision(4)).toLocaleString('en-US', { maximumSignificantDigits: 4 }) : row.label;
  }
  downloadCsv(): void {
    const rows = this.plot.rows.map(row => ({ label: row.label, count: row.value, total: row.total ?? '',
      result: this.value(row), unit: row.unit || this.plot.unit, status: row.status || '', detail: row.detail, lower_bound: row.lower ?? '', upper_bound: row.upper ?? '',
      group_id: row.id || '', original_ids: JSON.stringify(row.affectedIds || []), notes: this.plot.note, context: JSON.stringify(this.metadata),
      ...(row.overview ? { pending_shared_assessment: !!row.pendingAssessments } : {}),
      ...Object.fromEntries(Object.entries(row.overview || {}).flatMap(([key, metric]) => Object.entries(metric)
        .map(([field, value]) => [key + '_' + field, value ?? '']))) }));
    const fields = [...new Set(rows.flatMap(row => Object.keys(row)))];
    const csv = Papa.unparse({ fields, data: rows.map(row => fields.map(field => row[field] ?? '')) }, { escapeFormulae: true });
    saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'analytical-hulls-' + this.plot.id + '.csv');
  }
  downloadSvg(): void {
    const svg = this.svgForExport();
    if (!svg) return;
    saveAs(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }), 'analytical-hulls-' + this.plot.id + '.svg');
  }
  svgForExport(): SVGSVGElement | undefined {
    const svg = this.figure?.nativeElement.cloneNode(true) as SVGSVGElement | undefined;
    if (!svg) return;
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', this.plot.title); svg.removeAttribute('aria-describedby');
    svg.querySelectorAll('[data-plot-bar]').forEach(bar => {
      ['role', 'tabindex', 'aria-label'].forEach(attribute => bar.removeAttribute(attribute));
      bar.removeAttribute('class');
    });
    svg.querySelectorAll('[data-plot-hit], [data-plot-focus]').forEach(element => element.remove());
    const description = document.createElementNS('http://www.w3.org/2000/svg', 'desc');
    description.textContent = this.plot.title + '. ' + this.plot.note
      + (this.plot.kind !== 'histogram' && this.plot.rows.length > 12 ? ' Plot shows the first 12 categories; download the table CSV for all categories.' : '')
      + '\n' + JSON.stringify(this.metadata);
    svg.prepend(description);
    const content = document.createElementNS(svg.namespaceURI, 'g');
    while (svg.firstChild) content.appendChild(svg.firstChild);
    content.setAttribute('transform', 'translate(0 55)'); svg.appendChild(content);
    svg.setAttribute('viewBox', '0 0 640 ' + (this.height + 55));
    const background = document.createElementNS(svg.namespaceURI, 'rect');
    background.setAttribute('width', '640'); background.setAttribute('height', String(this.height + 55)); background.setAttribute('fill', 'white'); svg.prepend(background);
    const title = document.createElementNS(svg.namespaceURI, 'text');
    title.setAttribute('x', '10'); title.setAttribute('y', '22'); title.setAttribute('font-size', '18'); title.setAttribute('fill', '#344054');
    title.textContent = this.plot.title; svg.appendChild(title);
    const scope = document.createElementNS(svg.namespaceURI, 'text');
    scope.setAttribute('x', '10'); scope.setAttribute('y', '43'); scope.setAttribute('font-size', '14'); scope.setAttribute('fill', '#45556c');
    scope.textContent = this.metadata.group ? String(this.metadata.group) + ' · ' + this.metadata.includedOriginalRecords + ' included original records'
      : this.metadata.totalGroups + ' groups · page ' + this.metadata.page;
    svg.appendChild(scope);
    return svg;
  }
}
