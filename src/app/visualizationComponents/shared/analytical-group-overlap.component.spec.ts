import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { AnalyticalGroupOverlapComponent } from './analytical-group-overlap.component';
import { AnalyticalGroupChooserComponent } from './analytical-group-chooser.component';

describe('Overlapping group navigation', () => {
  let hulls: AnalyticalHullsService, common: any, ids: string[], fixture: ComponentFixture<any>;
  beforeEach(() => {
    const nodes = ['A', 'B', 'C', 'D'].map(id => ({ id, category: 'G', visible: true }));
    common = { session: { data: { nodes, links: [], nodeFields: ['id', 'category'] }, state: {},
      style: { widgets: { 'polygons-foci': 'category', 'polygons-show': true } } }, temp: { style: {} },
      getVisibleNodes: () => nodes.filter(node => node.visible), getVisibleLinksForCurrentTimeline: () => [],
      getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null);
    hulls.attach({ redraw: () => {}, selection: () => {}, focus: () => {}, position: () => undefined, updatePosition: () => {} });
    const left = hulls.createLocalCohort('Left', ['A', 'B', 'C'])!, right = hulls.createLocalCohort('Right', ['B', 'C', 'D'])!;
    ids = [hulls.localCohortGroupId(left), hulls.localCohortGroupId(right)]; hulls.selectRecords(['A']);
    TestBed.configureTestingModule({ imports: [AnalyticalGroupOverlapComponent, AnalyticalGroupChooserComponent],
      providers: [{ provide: AnalyticalHullsService, useValue: hulls }, provideNoopAnimations()] });
  });
  afterEach(() => { fixture?.destroy(); hulls.ngOnDestroy(); });
  const overlap = () => {
    fixture = TestBed.createComponent(AnalyticalGroupOverlapComponent);
    fixture.componentRef.setInput('groupIds', ids); fixture.detectChanges();
    return fixture.componentInstance as AnalyticalGroupOverlapComponent;
  };
  it('inspects exact shared IDs and searches without changing configuration or selection', () => {
    const view = overlap(), context = hulls.context, config = structuredClone(hulls.state.config);
    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((button: HTMLButtonElement) => button.textContent.includes('Inspect shared')) as HTMLButtonElement;
    button.click(); fixture.detectChanges();
    expect(Array.from(fixture.nativeElement.querySelectorAll('tbody td')).map((cell: HTMLElement) => cell.textContent)).toEqual(['B', 'C']);
    const search = fixture.nativeElement.querySelector('input[type=search]') as HTMLInputElement;
    search.value = 'C'; search.dispatchEvent(new Event('input')); fixture.detectChanges();
    expect(view.rows).toEqual(['C']); expect(view.shared.loadedIds).toEqual(['B', 'C']);
    expect(hulls.selectedOriginalIds()).toEqual(['A']); expect(hulls.context).toBe(context); expect(hulls.state.config).toEqual(config);
  });
  it('supports replace, add and remove selection while keeping inspection search independent', () => {
    const view = overlap(); view.search = 'C'; view.updateRows();
    view.select(); expect(hulls.selectedOriginalIds()).toEqual(['B', 'C']);
    hulls.selectRecords(['A']); view.selectionMode = 'add'; view.select(); expect(hulls.selectedOriginalIds()).toEqual(['A', 'B', 'C']);
    view.selectionMode = 'remove'; view.select(); expect(hulls.selectedOriginalIds()).toEqual(['A']);
    fixture.detectChanges(); expect(fixture.nativeElement.textContent).toContain('1 original records selected across views.');
  });
  it('follows current filters and never clears selection for empty or unresolved intersections', () => {
    const view = overlap(); common.session.data.nodes.find(node => node.id === 'C').visible = false;
    hulls.configure(); fixture.detectChanges();
    expect(view.shared).toEqual({ available: true, includedIds: ['B'], loadedIds: ['B', 'C'] });
    view.select(); expect(hulls.selectedOriginalIds()).toEqual(['B']);
    common.session.data.nodes.find(node => node.id === 'B').visible = false; hulls.configure(); view.select();
    expect(hulls.selectedOriginalIds()).toEqual(['B']);
    fixture.componentRef.setInput('groupIds', [ids[0], 'unresolved']); fixture.detectChanges(); view.select();
    expect(view.shared.available).toBeFalse(); expect(hulls.selectedOriginalIds()).toEqual(['B']);
  });
  it('offers every unique available boundary and inspects the chosen group without changing selection', async () => {
    fixture = TestBed.createComponent(AnalyticalGroupChooserComponent); fixture.detectChanges();
    const before = hulls.inspectedId, open = spyOn(hulls, 'openWorkspace').and.callThrough();
    hulls.inspectBoundaryGroups([...ids, ids[0], 'missing']); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.groupIds).toEqual(ids); expect(hulls.inspectedId).toBe(before);
    const panel = document.querySelector('[data-testid=hull-boundary-chooser]')!;
    expect(panel.textContent).toContain('2 group boundaries');
    const button = Array.from(panel.querySelectorAll('button')).find(button => button.textContent === 'Inspect Left')!;
    button.click(); fixture.detectChanges();
    expect(hulls.inspectedId).toBe(ids[0]); expect(open).toHaveBeenCalledWith({ task: 'groups' });
    expect(fixture.componentInstance.groupIds).toEqual([]); expect(hulls.selectedOriginalIds()).toEqual(['A']);
  });
  it('dismisses stale choices when a boundary disappears or a new session arrives', () => {
    fixture = TestBed.createComponent(AnalyticalGroupChooserComponent); fixture.detectChanges();
    hulls.inspectBoundaryGroups(ids); expect(fixture.componentInstance.groupIds.length).toBe(2);
    hulls.state.showCohorts = false; hulls.configure(); expect(fixture.componentInstance.groupIds).toEqual([]);
    hulls.state.showCohorts = true; hulls.configure(); hulls.inspectBoundaryGroups(ids);
    common.session = { ...common.session, state: {} }; hulls.sync(); hulls.changes.next();
    expect(fixture.componentInstance.groupIds).toEqual([]);
  });
  it('opens a single boundary directly and ignores unavailable groups', () => {
    const choose = jasmine.createSpy('choose'); hulls.boundaryInspectionRequested.subscribe(choose);
    hulls.inspectBoundaryGroups([ids[0], ids[0], 'missing']); expect(hulls.inspectedId).toBe(ids[0]); expect(choose).not.toHaveBeenCalled();
    hulls.inspectBoundaryGroups(['missing']); expect(choose).not.toHaveBeenCalled();
  });
});
