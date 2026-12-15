import { TestBed, ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { AnalyticalGroupComparisonsComponent } from './analytical-group-comparisons.component';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';

describe('Reference and intersection comparison UI', () => {
  let fixture: ComponentFixture<AnalyticalGroupComparisonsComponent>, hulls: AnalyticalHullsService, common: any, ids: string[];
  beforeEach(() => {
    const nodes = ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) => ({ id, marker: i < 2 || id === 'D' ? 'X' : 'Y', amount: i * 10 - 20, visible: true }));
    common = { session: { data: { nodes, links: [], nodeFields: ['id', 'marker', 'amount'] }, state: {}, style: { widgets: {} } }, temp: { style: {} },
      getVisibleNodes: () => nodes.filter(node => node.visible), getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    ids = [['G', ['A', 'B', 'C']], ['H', ['B', 'C', 'D']], ['I', ['C', 'E']]].map(([name, members]) =>
      hulls.localCohortGroupId(hulls.createLocalCohort(name as string, members as string[])!));
    ids.forEach(id => hulls.toggleCompare(id));
    TestBed.configureTestingModule({ imports: [AnalyticalGroupComparisonsComponent], providers: [{ provide: AnalyticalHullsService, useValue: hulls }] });
    fixture = TestBed.createComponent(AnalyticalGroupComparisonsComponent);
    fixture.componentRef.setInput('field', 'marker'); fixture.componentRef.setInput('metadataKind', 'categorical');
    fixture.componentRef.setInput('referenceTargetId', ids[0]); fixture.componentRef.setInput('displayMode', 'tables'); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); hulls.ngOnDestroy(); });
  it('shows direct differences, reuses rows between modes and selects reference records with 2D closed', () => {
    const view = fixture.componentInstance, rows = view.reference!.rows;
    expect(fixture.nativeElement.textContent).toContain('+33.33 pp');
    const row = rows.find(row => row.label === 'X')!;
    view.select(row, 'reference'); expect(hulls.selectedOriginalIds()).toEqual(['D']);
    view.selectionMode = 'add'; view.select(row); expect(hulls.selectedOriginalIds()).toEqual(['A', 'B', 'D']);
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    expect(view.reference!.rows).toBe(rows); expect(fixture.nativeElement.querySelectorAll('svg')).toHaveSize(2);
    expect(fixture.nativeElement.querySelector('table[aria-label="Group versus reference differences"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="hull-reference-differences"]').textContent).toContain('+33.33 pp');
  });
  it('exports reference SVGs with the correct label and population on each side', () => {
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    const captions = () => fixture.debugElement.queryAll(By.directive(AnalyticalHullResultPlotComponent))
      .map(element => (element.componentInstance as AnalyticalHullResultPlotComponent).svgForExport()!.querySelector('text[y="43"]')!.textContent);
    expect(captions()).toEqual(['G · 3 included original records', 'Remaining included records · 3 included original records']);
    fixture.componentRef.setInput('referenceMode', 'group'); fixture.componentRef.setInput('referenceGroupId', ids[1]); fixture.detectChanges();
    expect(captions()).toEqual(['G · 3 included original records', 'H · 3 included original records']);
  });
  it('uses shared numeric axes and reports original-unit differences', () => {
    fixture.componentRef.setInput('field', 'amount'); fixture.componentRef.setInput('metadataKind', 'numeric');
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    const view = fixture.componentInstance;
    expect(view.axisMinimum).toBe(-20); expect(view.axisMaximum).toBe(30);
    expect(view.reference!.rows.find(row => row.label === 'Median')!.difference).toBe(-30);
    expect(fixture.nativeElement.textContent).toContain('-30 amount');
  });
  it('shows inclusive pairwise cells, exclusive combinations and records unique to each group', () => {
    fixture.componentRef.setInput('analysis', 'overlaps'); fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    const view = fixture.componentInstance;
    expect(view.pair(ids[0], ids[1])!.affectedIds).toEqual(['B', 'C']);
    const button = fixture.nativeElement.querySelector('button[aria-label="G and H: select 2 shared records"]') as HTMLButtonElement;
    button.click(); expect(hulls.selectedOriginalIds()).toEqual(['B', 'C']);
    view.overlapView = 'combinations'; view.change(); fixture.detectChanges();
    const exact = view.intersectionRows.find(row => row.groupIds.length === 2)!;
    view.select(exact); expect(hulls.selectedOriginalIds()).toEqual(['B']);
    expect(fixture.nativeElement.querySelector('table[aria-label="Exact membership combination chart"]')).toBeTruthy();
    expect(view.intersections!.unique.map(row => row.value)).toEqual([1, 1, 1]);
  });
  it('rejects stale selection actions after metadata edits and filters change', () => {
    const view = fixture.componentInstance, old = view.reference!.rows[0];
    hulls.selectRecords(['F']); common.session.data.nodes[0].marker = 'changed'; view.select(old);
    expect(hulls.selectedOriginalIds()).toEqual(['F']);
    fixture.componentRef.setInput('analysis', 'overlaps'); fixture.detectChanges();
    const pair = view.pair(ids[0], ids[1])!;
    common.session.data.nodes[1].visible = false; hulls.configure(); view.select(pair);
    expect(hulls.selectedOriginalIds()).toEqual(['F']); expect(view.pair(ids[0], ids[1])!.affectedIds).toEqual(['C']);
  });
  it('exports every combination with its context independently of the visible page', () => {
    fixture.componentRef.setInput('analysis', 'overlaps'); fixture.detectChanges();
    const view = fixture.componentInstance, exported = spyOn(view.tableExport, 'emit');
    view.overlapView = 'combinations'; view.change(); view.page = 2; view.csv('combinations');
    const payload = exported.calls.mostRecent().args[0];
    expect(payload.plot.rows).toHaveSize(6); expect(payload.metadata.comparedGroups).toEqual(ids);
    expect(payload.plot.rows.find(row => row.value === 1)!.exportValues!.intersection_type).toBe('exact combination');
    expect((view.snapshot() as any).intersections.combinations).toHaveSize(6);
  });
});
