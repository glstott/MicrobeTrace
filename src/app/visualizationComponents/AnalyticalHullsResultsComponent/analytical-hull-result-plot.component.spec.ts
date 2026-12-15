import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HullResultPlot, HullResultRow } from '@app/contactTraceCommonServices/analytical-hulls-results.model';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';

describe('Analytical Hulls plot actions', () => {
  let fixture: ComponentFixture<AnalyticalHullResultPlotComponent>, view: AnalyticalHullResultPlotComponent;
  const row = (label: string, value: number | null, affectedIds: string[] = []): HullResultRow => ({ label, value, affectedIds, detail: label });
  const render = (rows: HullResultRow[], action: HullResultPlot['action'] = 'select-records', kind: HullResultPlot['kind'] = 'bar') => {
    fixture.componentRef.setInput('plot', { id: 'example', title: 'Example', unit: 'records', kind, rows, action, note: '', empty: '' });
    fixture.componentRef.setInput('metadata', { revision: 'r1', groupId: 'G' }); fixture.detectChanges();
  };
  const bars = (): SVGGElement[] => [...fixture.nativeElement.querySelectorAll('svg [data-plot-bar]')];
  const key = (bar: SVGGElement, value: string, repeat = false) => {
    const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, repeat });
    bar.dispatchEvent(event); fixture.detectChanges(); return event;
  };
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AnalyticalHullResultPlotComponent] });
    fixture = TestBed.createComponent(AnalyticalHullResultPlotComponent); view = fixture.componentInstance;
  });
  afterEach(() => fixture.destroy());
  it('folds long explanations while keeping actions and complete exports available', () => {
    const detail = 'Exact interval, cumulative count and interpretation. '.repeat(5);
    const note = 'All assessment coverage and denominator limitations. '.repeat(5);
    fixture.componentRef.setInput('plot', { id: 'growth', title: 'Growth', unit: 'records', kind: 'bar', action: 'select-records',
      rows: [{ ...row('January', 1, ['A']), detail }], note, empty: '' });
    fixture.detectChanges();
    const coverage: HTMLDetailsElement = fixture.nativeElement.querySelector('.coverage-details');
    const rowDetails: HTMLDetailsElement = fixture.nativeElement.querySelector('.row-details');
    expect(coverage.open).toBeFalse(); expect(rowDetails.open).toBeFalse();
    expect(coverage.textContent).toContain(note); expect(rowDetails.textContent).toContain(detail);
    coverage.querySelector('summary')!.click(); rowDetails.querySelector('summary')!.click();
    expect(coverage.open).toBeTrue(); expect(rowDetails.open).toBeTrue();
    const action = spyOn(view.rowAction, 'emit'); bars()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(action).toHaveBeenCalledWith(view.plot.rows[0]);
    const exported = spyOn(view.tableExport, 'emit'); view.downloadCsv();
    expect(exported.calls.mostRecent().args[0].plot.note).toBe(note);
    expect(exported.calls.mostRecent().args[0].plot.rows[0].detail).toBe(detail);
    fixture.componentRef.setInput('showTable', false);
    fixture.componentRef.setInput('plot', { ...view.plot, kind: 'table' }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.finding details').open).toBeFalse();
    expect(fixture.nativeElement.querySelector('.finding strong').textContent).toBe('1');
    fixture.componentRef.setInput('plot', { ...view.plot, rows: [], empty: 'No usable dates. Configure a date field.' }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.coverage-details')).toBeNull();
    expect(fixture.nativeElement.querySelector('.empty').textContent).toContain('Configure a date field');
  });
  it('omits unknown SVG scope values while retaining real zero-sized populations', () => {
    render([row('Included', 1, ['A'])]);
    expect(view.svgForExport()!.querySelector('text[y="43"]')).toBeNull();
    fixture.componentRef.setInput('metadata', { group: 'G' }); fixture.detectChanges();
    expect(view.svgForExport()!.querySelector('text[y="43"]')!.textContent).toBe('G');
    fixture.componentRef.setInput('metadata', { group: 'G', includedOriginalRecords: 0 }); fixture.detectChanges();
    expect(view.svgForExport()!.querySelector('text[y="43"]')!.textContent).toBe('G · 0 included original records');
    fixture.componentRef.setInput('metadata', { totalGroups: 0, page: 1 }); fixture.detectChanges();
    expect(view.svgForExport()!.querySelector('text[y="43"]')!.textContent).toBe('0 groups · page 1');
  });
  it('uses percentages for geometry while keeping counts and denominators in the comparison table', () => {
    fixture.componentRef.setInput('plot', { id: 'locations', title: 'Locations', unit: 'records', kind: 'bar', valueMode: 'percentages',
      rows: [{ label: 'X', value: 1, total: 4, detail: '' }, { label: 'No eligible population', value: 0, total: 0, detail: '' }], note: '', empty: '' });
    fixture.componentRef.setInput('axisMaximum', 100); fixture.detectChanges();
    expect(view.width(view.plot.rows[0])).toBe(365 / 4); expect(view.value(view.plot.rows[0])).toBe('25%');
    expect(fixture.nativeElement.querySelector('svg .bar-value title').textContent).toContain('Count: 1; denominator: 4.');
    expect(fixture.nativeElement.querySelector('svg').textContent).not.toContain('@if');
    expect(view.value(view.plot.rows[1])).toBe('Unavailable');
    const cells = [...fixture.nativeElement.querySelectorAll('tbody tr:first-child td')].map((cell: any) => cell.textContent.trim());
    expect(cells.slice(0, 3)).toEqual(['1', '4', '25%']);
  });
  it('renders finite box positions for negative, constant and extreme values with descriptive quartiles', () => {
    const plot: HullResultPlot = { id: 'metadata', title: 'Amount', unit: 'amount', kind: 'box', note: '4/4 numeric observations.', empty: '',
      rows: ['Minimum', 'Lower quartile', 'Median', 'Upper quartile', 'Maximum'].map((label, i) => row(label, [-10, -5, 0, 5, 10][i])) };
    fixture.componentRef.setInput('plot', plot); fixture.componentRef.setInput('axisMinimum', -10); fixture.componentRef.setInput('axisMaximum', 10); fixture.detectChanges();
    expect(view.boxX(2)).toBe(335); expect(view.boxX(0)).toBe(60); expect(view.boxX(4)).toBe(610);
    expect(fixture.nativeElement.querySelector('[data-box-median]').getAttribute('x1')).toBe('335');
    expect(fixture.nativeElement.querySelector('svg [role="img"]').getAttribute('aria-label')).toContain('Lower quartile: -5');
    fixture.componentRef.setInput('axisMinimum', 0); fixture.componentRef.setInput('axisMaximum', 0); fixture.detectChanges();
    expect(view.boxX(2)).toBe(335);
    fixture.componentRef.setInput('axisMinimum', -1e308); fixture.componentRef.setInput('axisMaximum', 1e308); fixture.detectChanges();
    expect(Number.isFinite(view.boxX(2))).toBeTrue();
  });
  it('keeps externally paged comparison table rows aligned with the chart page', () => {
    render(Array.from({ length: 25 }, (_, i) => row('Category ' + i, i)));
    fixture.componentRef.setInput('externalPaging', true); fixture.componentRef.setInput('chartPage', 1); fixture.detectChanges();
    expect(view.tableRows[0].label).toBe('Category 12'); expect(view.rowRange).toBe('Rows 13–24 of 25');
  });
  it('inspects groups from a whole bar row, including an assessed zero, with one tab stop per plot', () => {
    const rows = [{ ...row('G', 2), id: 'G' }, { ...row('Empty group', 0), id: 'empty' }, row('Unavailable', null)];
    render(rows, 'inspect'); const action = spyOn(view.rowAction, 'emit');
    expect(fixture.nativeElement.querySelector('svg').getAttribute('role')).toBe('group');
    expect(bars().map(bar => bar.getAttribute('tabindex'))).toEqual(['0', '-1', null]);
    bars()[0].querySelector('text')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(action).toHaveBeenCalledOnceWith(rows[0]);
    key(bars()[1], 'Enter'); expect(action.calls.mostRecent().args[0]).toBe(rows[1]);
    bars()[2].dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(action.calls.count()).toBe(2);
  });
  it('moves between applicable bars with arrows/Home/End and activates Enter or Space without scrolling or repeating', () => {
    const rows = [row('Zero', 0), row('First', 2, ['A', 'B']), row('Unavailable', null, ['X']), row('Last', 1, ['C'])];
    render(rows); const action = spyOn(view.rowAction, 'emit');
    expect(bars().map(bar => bar.getAttribute('tabindex'))).toEqual([null, '0', null, '-1']);
    bars()[1].focus(); key(bars()[1], 'ArrowRight'); expect(document.activeElement).toBe(bars()[3]);
    key(bars()[3], 'ArrowDown'); expect(document.activeElement).toBe(bars()[1]);
    key(bars()[1], 'End'); expect(document.activeElement).toBe(bars()[3]);
    key(bars()[3], 'Home'); expect(document.activeElement).toBe(bars()[1]);
    expect(key(bars()[1], ' ').defaultPrevented).toBeTrue();
    key(bars()[1], 'Enter'); key(bars()[1], 'Enter', true);
    expect(action.calls.allArgs()).toEqual([[rows[1]], [rows[1]]]);
    expect(bars()[1].getAttribute('aria-label')).toContain('2 original records');
  });
  it('exposes populated date bins as buttons while skipping empty intervals', () => {
    render([row('Jan 1', 1, ['A']), row('Jan 2', 0), row('Jan 3', 1, ['B'])], 'select-records', 'histogram');
    expect(fixture.nativeElement.querySelectorAll('svg [role=button]').length).toBe(2);
    key(bars()[0], 'ArrowRight'); expect(document.activeElement).toBe(bars()[2]);
  });
  it('labels bars, hints and table actions with the selected operation while retaining keyboard controls', () => {
    const rows = [row('Matching', 1, ['A'])]; render(rows);
    const action = spyOn(view.rowAction, 'emit');
    for (const [mode, text, label] of [['add', 'Add to selection', 'Add original records'],
      ['remove', 'Remove from selection', 'Remove original records'], ['intersect', 'Keep matching', 'Keep only selected original records']]) {
      fixture.componentRef.setInput('selectionMode', mode); fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('tbody button') as HTMLButtonElement;
      expect(button.textContent.trim()).toBe(text); expect(button.getAttribute('aria-label')).toContain(label);
      expect(bars()[0].getAttribute('aria-label')).toContain(label);
      expect(fixture.nativeElement.querySelector('.plot-action-hint').textContent).toContain(mode === 'intersect' ? 'keep only' : mode);
      key(bars()[0], ' '); expect(action.calls.mostRecent().args[0]).toBe(rows[0]);
      button.click(); expect(action.calls.mostRecent().args[0]).toBe(rows[0]);
    }
    expect(action).toHaveBeenCalledTimes(6);
    render([{ ...rows[0], id: 'G' }], 'inspect');
    expect(view.tableActionText).toBe('Inspect'); expect(bars()[0].getAttribute('aria-label')).toContain('Inspect group Matching');
  });
  it('leaves unmapped results and genetic-pair plots read-only and keeps table action eligibility consistent', () => {
    render([row('Pairs', 3, ['A'])], undefined, 'histogram');
    // render's default action is intentionally overridden to model a read-only pair distribution.
    fixture.componentRef.setInput('plot', { ...view.plot, action: undefined }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('svg').getAttribute('role')).toBe('img');
    expect(fixture.nativeElement.querySelectorAll('svg [role=button], svg [tabindex]').length).toBe(0);
    const action = spyOn(view.rowAction, 'emit'); view.activate(view.plot.rows[0]); expect(action).not.toHaveBeenCalled();
    render([row('No mapping', 1), row('Zero', 0), { ...row('Not assessed', 1, ['A']), status: 'not-assessed' }]);
    expect([...fixture.nativeElement.querySelectorAll('tbody button')].every((button: HTMLButtonElement) => button.disabled)).toBeTrue();
    bars().forEach(bar => bar.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(action).not.toHaveBeenCalled();
  });
  it('ignores stale row events and resets keyboard navigation when the group changes', () => {
    const old = row('Old', 1, ['A']); render([old, row('Last', 1, ['B'])]);
    key(bars()[0], 'End'); const action = spyOn(view.rowAction, 'emit');
    render([row('New', 1, ['C'])]); fixture.componentRef.setInput('metadata', { revision: 'r2', groupId: 'H' }); fixture.detectChanges();
    view.activate(old); expect(action).not.toHaveBeenCalled();
    expect(bars()[0].getAttribute('tabindex')).toBe('0');
  });
  it('retains an accessible static SVG export without invisible hit targets, controls or focus rings', () => {
    render([row('One', 1, ['A']), row('Two', 2, ['B', 'C'])]);
    const svg = view.svgForExport()!;
    expect(svg.getAttribute('role')).toBe('img'); expect(svg.hasAttribute('aria-describedby')).toBeFalse();
    expect(svg.querySelectorAll('[role=button], [tabindex], [data-plot-hit], [data-plot-focus]').length).toBe(0);
    expect(svg.querySelectorAll('.bar-value').length).toBe(2); expect(svg.querySelector('desc')!.textContent).toContain('r1');
    expect(fixture.nativeElement.querySelectorAll('svg [role=button]').length).toBe(2);
  });
  it('requests the complete table and its context, and blocks duplicate data exports while another job runs', () => {
    render(Array.from({ length: 25 }, (_, index) => row('Row ' + index, index, ['N' + index])));
    (fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement).click(); fixture.detectChanges();
    const requested = spyOn(view.tableExport, 'emit');
    const button = fixture.nativeElement.querySelector('header button[aria-label$="table as CSV"]') as HTMLButtonElement;
    button.click();
    expect(requested).toHaveBeenCalledOnceWith({ kind: 'table', plot: view.plot, metadata: view.metadata });
    expect(requested.calls.mostRecent().args[0].plot.rows.length).toBe(25);
    fixture.componentRef.setInput('exporting', true); fixture.detectChanges();
    expect(button.disabled).toBeTrue(); view.downloadCsv(); expect(requested).toHaveBeenCalledTimes(1);
  });
  const manyRows = () => Array.from({ length: 25 }, (_, index) => row('Row ' + (index + 1), index + 1, ['N' + index]));
  it('shows the complete date distribution while retaining separate table paging and full-range SVG metadata', () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ ...row('Day ' + index, 1, ['N' + index]), lower: index, upper: index + 1 }));
    render(rows, 'select-records', 'histogram');
    fixture.componentRef.setInput('fullChart', true); fixture.componentRef.setInput('showTable', false); fixture.detectChanges();
    expect(bars().length).toBe(50); expect(view.chartPaging).toBeFalse();
    expect(fixture.nativeElement.querySelector('nav.pages')).toBeNull();
    expect(view.rowRange).toContain('Intervals 1–50 of 50 · Full range');
    key(bars()[0], 'End'); expect(document.activeElement).toBe(bars()[49]);
    const action = spyOn(view.rowAction, 'emit'); key(bars()[49], 'Enter'); expect(action).toHaveBeenCalledWith(rows[49]);
    const svg = view.svgForExport()!;
    expect(svg.querySelectorAll('.bar-value').length).toBe(50);
    expect(svg.querySelector('desc')!.textContent).toContain('"displayedRows":{"first":1,"last":50,"total":50}');
    fixture.componentRef.setInput('showChart', false); fixture.componentRef.setInput('showTable', true); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(12);
    (fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(view.page).toBe(1);
    fixture.componentRef.setInput('showChart', true); fixture.componentRef.setInput('showTable', false); fixture.detectChanges();
    expect(bars().length).toBe(50); expect(view.page).toBe(1);
  });
  it('uses a shared scale and externally synchronized category page without truncating CSV data', () => {
    render(manyRows());
    fixture.componentRef.setInput('axisMaximum', 50); fixture.componentRef.setInput('showTable', false);
    fixture.componentRef.setInput('externalPaging', true); fixture.componentRef.setInput('chartPage', 1); fixture.detectChanges();
    expect(view.maximum).toBe(50); expect(view.width(view.plot.rows[24])).toBe(182.5);
    expect(view.chartRows).toEqual(view.plot.rows.slice(12, 24));
    expect(fixture.nativeElement.querySelector('nav.pages')).toBeNull();
    expect(view.svgForExport()!.querySelector('desc')!.textContent).toContain('"chartCategoryPage":2');
    const exported = spyOn(view.tableExport, 'emit'); view.downloadCsv();
    expect(exported.calls.mostRecent().args[0].plot.rows.length).toBe(25);
  });
  const tableLabels = (): string[] => [...fixture.nativeElement.querySelectorAll('tbody th')].map((cell: HTMLElement) => cell.textContent.trim());
  const chartLabels = (): string[] => [...fixture.nativeElement.querySelectorAll('svg .row-label')].map((cell: SVGTextElement) => cell.lastChild.textContent.trim());
  it('keeps bars and table rows on the same page with a labeled range, including the final partial page', () => {
    const rows = manyRows(); render(rows);
    expect(chartLabels()).toEqual(rows.slice(0, 12).map(row => row.label));
    expect(tableLabels()).toEqual(chartLabels());
    const next = fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement;
    next.click(); fixture.detectChanges();
    expect(chartLabels()).toEqual(rows.slice(12, 24).map(row => row.label)); expect(tableLabels()).toEqual(chartLabels());
    expect(fixture.nativeElement.querySelector('[role=status]').textContent).toContain('Rows 13–24 of 25');
    expect(fixture.nativeElement.querySelector('[role=status]').textContent).toContain('Page 2 of 3');
    const action = spyOn(view.rowAction, 'emit'); view.activate(rows[0]); expect(action).not.toHaveBeenCalled();
    next.click(); fixture.detectChanges();
    expect(chartLabels()).toEqual(['Row 25']); expect(tableLabels()).toEqual(['Row 25']);
    expect(next.disabled).toBeTrue(); expect(document.activeElement).toBe(bars()[0]);
    expect(view.maximum).toBe(25);
  });
  it('pages by keyboard, skips inapplicable rows, and activates the currently displayed original records', () => {
    const rows = manyRows(); rows[12] = row('Zero', 0); rows[13] = row('Unavailable', null);
    render(rows); const action = spyOn(view.rowAction, 'emit');
    bars()[0].focus(); expect(key(bars()[0], 'PageDown').defaultPrevented).toBeTrue();
    expect(view.page).toBe(1); expect(document.activeElement).toBe(bars()[2]);
    expect(bars().filter(bar => bar.getAttribute('tabindex') === '0').length).toBe(1);
    key(bars()[2], 'End'); expect(document.activeElement).toBe(bars()[11]);
    key(bars()[11], ' '); expect(action.calls.mostRecent().args[0]).toBe(rows[23]);
    key(bars()[11], 'PageDown'); expect(view.page).toBe(2); expect(document.activeElement).toBe(bars()[0]);
    key(bars()[0], 'Enter'); expect(action.calls.mostRecent().args[0]).toBe(rows[24]);
    key(bars()[0], 'PageDown'); expect(view.page).toBe(2); expect(action.calls.count()).toBe(2);
    key(bars()[0], 'PageUp'); expect(view.page).toBe(1); expect(document.activeElement).toBe(bars()[2]);
    key(bars()[2], 'Home'); expect(document.activeElement).toBe(bars()[2]);
  });
  it('keeps keyboard paging available on pages with no selectable bars without changing selection', () => {
    const rows = manyRows(); rows.splice(12, 12, ...Array.from({ length: 12 }, (_, index) => row('Empty ' + index, 0)));
    render(rows); const action = spyOn(view.rowAction, 'emit');
    key(bars()[0], 'PageDown');
    const svg = fixture.nativeElement.querySelector('svg') as SVGSVGElement;
    expect(document.activeElement).toBe(svg); expect(svg.getAttribute('tabindex')).toBe('0');
    expect(svg.getAttribute('role')).toBe('img'); expect(bars().every(bar => !bar.hasAttribute('tabindex'))).toBeTrue();
    const event = new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true });
    svg.dispatchEvent(event); fixture.detectChanges();
    expect(view.page).toBe(2); expect(document.activeElement).toBe(bars()[0]);
    expect(action).not.toHaveBeenCalled();
  });
  it('pages histograms with their exact table intervals and preserves a common scale across pages', () => {
    const rows = manyRows().map((item, index) => ({ ...item, lower: index, upper: index + 1 }));
    render(rows, 'select-records', 'histogram');
    expect(bars().length).toBe(12); expect(tableLabels()).toEqual(rows.slice(0, 12).map(row => row.label));
    const maximum = view.maximum;
    key(bars()[0], 'PageDown');
    expect(tableLabels()).toEqual(rows.slice(12, 24).map(row => row.label));
    expect(view.chartRows).toEqual(rows.slice(12, 24)); expect(view.maximum).toBe(maximum);
    expect(fixture.nativeElement.querySelector('[role=status]').textContent).toContain('Intervals 13–24 of 25');
    const svg = view.svgForExport()!;
    expect(svg.querySelector('desc').textContent).toContain('Intervals 13–24 of 25');
    expect(svg.hasAttribute('tabindex')).toBeFalse();
  });
  it('retains visible paging when the table is collapsed and includes the displayed page in SVG exports', () => {
    const rows = manyRows(); render(rows);
    (fixture.nativeElement.querySelector('details') as HTMLDetailsElement).open = false;
    const pager = fixture.nativeElement.querySelector('nav.pages') as HTMLElement;
    expect(pager.closest('details')).toBeNull();
    (fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement).click(); fixture.detectChanges();
    const svg = view.svgForExport()!;
    expect([...svg.querySelectorAll('.row-label')].map(item => item.lastChild.textContent.trim())).toEqual(rows.slice(12, 24).map(row => row.label));
    expect(svg.textContent).toContain('Rows 13–24 of 25 · Page 2 of 3');
    expect(svg.querySelector('desc').textContent).toContain('"displayedRows":{"first":13,"last":24,"total":25,"page":2}');
    expect(svg.querySelectorAll('[role=button], [tabindex], [data-plot-hit], [data-plot-focus]').length).toBe(0);
  });
  it('clamps shrinking results and repairs keyboard focus when the plot becomes empty', () => {
    const rows = manyRows(); render(rows);
    const next = fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement;
    next.click(); fixture.detectChanges(); next.click(); fixture.detectChanges();
    expect(document.activeElement).toBe(bars()[0]);
    render(rows.slice(0, 18));
    expect(view.page).toBe(1); expect(chartLabels()).toEqual(rows.slice(12, 18).map(row => row.label));
    expect(document.activeElement).toBe(bars()[0]);
    render([]);
    expect(view.page).toBe(0); expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('h3'));
  });
  it('supports paged table-only checks and leaves the externally paged group chart under its owner controls', () => {
    const rows = manyRows(); render(rows, 'select-records', 'table');
    (fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(tableLabels()).toEqual(rows.slice(12, 24).map(row => row.label));
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[role=status]'));
    render(rows.slice(0, 12), 'inspect');
    fixture.componentRef.setInput('showTable', false); fixture.componentRef.setInput('externalPaging', true);
    fixture.componentRef.setInput('metadata', { revision: 'r1', page: 2 }); fixture.detectChanges();
    expect(view.page).toBe(0); expect(bars().length).toBe(12);
    expect(fixture.nativeElement.querySelector('[role=status], nav.pages')).toBeNull();
    expect(view.chartPaging).toBeFalse();
  });
  it('pages visualizations without tables and preserves the page, actions and export range when switching display', () => {
    const rows = manyRows(); render(rows);
    fixture.componentRef.setInput('showTable', false); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(view.chartPaging).toBeTrue();
    const action = spyOn(view.rowAction, 'emit');
    bars()[0].focus(); key(bars()[0], 'PageDown');
    expect(chartLabels()).toEqual(rows.slice(12, 24).map(row => row.label));
    expect(fixture.nativeElement.querySelector('.pages').textContent).toContain('Rows 13–24 of 25');
    expect(view.svgForExport()!.querySelector('desc')!.textContent).toContain('"displayedRows":{"first":13,"last":24,"total":25,"page":2}');
    fixture.componentRef.setInput('showChart', false); fixture.componentRef.setInput('showTable', true); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('svg, .plot-action-hint, header button[aria-label$="plot as SVG"]')).toBeNull();
    expect(tableLabels()).toEqual(rows.slice(12, 24).map(row => row.label));
    expect(fixture.nativeElement.querySelector('.pages button').getAttribute('aria-controls')).toBe(view.tableId);
    (fixture.nativeElement.querySelector('tbody button') as HTMLButtonElement).click();
    expect(action).toHaveBeenCalledOnceWith(rows[12]);
    fixture.componentRef.setInput('showChart', true); fixture.componentRef.setInput('showTable', false); fixture.detectChanges();
    expect(chartLabels()).toEqual(rows.slice(12, 24).map(row => row.label));
    expect(fixture.nativeElement.querySelector('.pages button').getAttribute('aria-controls')).toBe(view.chartId);
    key(bars()[0], 'Enter'); expect(action).toHaveBeenCalledTimes(2);
  });
  it('shows data quality findings as actionable cards in visualizations without inventing a shared chart scale', () => {
    const rows = manyRows(); render(rows, 'select-records', 'table');
    fixture.componentRef.setInput('showTable', false); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('table, svg')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.finding').length).toBe(12);
    const action = spyOn(view.rowAction, 'emit');
    (fixture.nativeElement.querySelector('.finding button') as HTMLButtonElement).click();
    expect(action).toHaveBeenCalledOnceWith(rows[0]);
    (fixture.nativeElement.querySelector('button[aria-label="Next Example rows"]') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.finding dt').textContent).toBe('Row 13');
    fixture.componentRef.setInput('showChart', false); fixture.componentRef.setInput('showTable', true); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.finding')).toBeNull();
    expect(tableLabels()).toEqual(rows.slice(12, 24).map(row => row.label));
  });
});
