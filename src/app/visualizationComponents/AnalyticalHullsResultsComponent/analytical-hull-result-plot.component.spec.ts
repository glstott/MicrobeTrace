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
});
