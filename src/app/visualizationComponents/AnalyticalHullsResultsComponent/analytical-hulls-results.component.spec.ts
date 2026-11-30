import { ChangeDetectorRef, ElementRef } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BaseComponentDirective } from '@app/base-component.directive';
import { AnalyticalCohortManagerComponent } from '../TwoDComponent/analytical-cohort-manager.component';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { normalizeHullState } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { AnalyticalHullsResultsComponent } from './analytical-hulls-results.component';

describe('Analytical Hulls Results view', () => {
  let view: AnalyticalHullsResultsComponent, hulls: AnalyticalHullsService, common: any, container: any;
  beforeEach(() => {
    const nodes = [{ id: 'A', group: 'G', exposure: false }, { id: 'B', group: 'G', exposure: null }, { id: 'C', group: 'H', exposure: 0 }];
    const links = [{ id: 'ab', source: 'A', target: 'B', distance: 0, hasDistance: true }];
    common = { session: { data: { nodes, links, nodeFields: ['id', 'group', 'exposure'] },
      state: { analyticalHulls: normalizeHullState(null) }, style: { widgets: { 'polygons-foci': 'group' } } }, temp: { style: {} },
      getVisibleNodes: () => nodes, getVisibleLinksForCurrentTimeline: () => links,
      getAnalyticalHullDistanceLinks: () => links, getLinkDistanceOrigins: () => [], getNetworkSubsetFilterLabel: () => '' };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    hulls.state.config.distanceMetric = 'SNP'; hulls.state.config.missingFields = [{ field: 'exposure', kinds: [], missingTokens: [] }]; hulls.configure();
    container = { on: jasmine.createSpy('on'), off: jasmine.createSpy('off') };
    view = new AnalyticalHullsResultsComponent(container, new ElementRef(document.createElement('div')), hulls,
      { markForCheck: () => {}, detectChanges: () => {} } as ChangeDetectorRef);
    view.ngOnInit();
  });
  afterEach(() => { view.ngOnDestroy(); hulls.ngOnDestroy(); });
  it('shows built-in QC findings and selects only the affected original records', () => {
    const plot = view.plots.find(plot => plot.id === 'quality');
    expect(plot.kind).toBe('table');
    const row = plot.rows.find(row => row.label === 'Missing exposure');
    expect(row.value).toBe(1);
    view.selectAssessment('quality', row);
    expect(hulls.selectedOriginalIds()).toEqual(['B']); expect(view.selectionPlotId).toBe('quality');
    expect(view.selectionMessage).toContain('from Missing exposure');
    common.session.data.nodes[1].exposure = false; hulls.sync(); view.refresh();
    expect(view.selectionMessage).toBe('');
  });
  it('displays original-record plots and reuses pair data for selection-only updates', () => {
    expect(view.catalog.rows.map(row => row.value)).toEqual([2, 1]);
    expect(view.plots.find(plot => plot.id === 'distances')!.rows[0].label).toBe('0');
    const values = spyOn(hulls, 'distanceValues').and.callThrough();
    view.refresh(); expect(values).not.toHaveBeenCalled();
    view.selectMissing(view.plots.find(plot => plot.id === 'missingness')!.rows[0]);
    expect(hulls.selectedOriginalIds()).toEqual(['B']); expect(view.selectionMessage).toContain('1 original record');
    view.refresh(); expect(values).not.toHaveBeenCalled();
    common.session.data.links[0].distance = 4; hulls.sync(); view.refresh();
    expect(values).toHaveBeenCalledTimes(1);
    expect(view.plots.find(plot => plot.id === 'distances')!.rows[0].label).toBe('4');
  });
  it('bounds group analysis to a page and preserves unresolved comparisons as unavailable', () => {
    hulls.state.cohorts = Array.from({ length: 55 }, (_, index) => ({ id: 'c' + index, name: 'Cohort ' + index, nodeIds: ['A'] })); hulls.configure();
    view.refresh(); expect(view.count).toBe(57); expect(view.catalog.rows.length).toBe(12);
    view.changePage(99); expect(view.catalog.rows.length).toBe(9); expect(view.page).toBe(4);
    hulls.state.compared = [hulls.groups.find(group => group.label === 'G')!.id, 'unresolved'];
    hulls.state.comparisonLabels = { unresolved: 'Previous group' };
    view.scope = 'comparison'; view.filter();
    expect(view.catalog.rows.map(row => row.value)).toEqual([2, null]);
    expect(view.catalog.rows[1].detail).toContain('Unresolved');
  });
  it('retains successful selection feedback through analytical refreshes and clears it when no longer applicable', () => {
    view.selectMissing(view.plots.find(plot => plot.id === 'missingness')!.rows[0]);
    hulls.configure(); view.refresh(); expect(view.selectionMessage).toContain('1 original record');
    hulls.nodes.get('B').selected = false; view.refresh(); expect(view.selectionMessage).toBe('');
  });
  it('selects location rows with identical display labels without confusing their record populations', () => {
    common.session.data.nodes[0].site = 'Missing location'; common.session.data.nodes[1].site = null;
    common.session.data.nodeFields.push('site'); hulls.state.config.locationField = 'site'; hulls.configure(); view.refresh();
    const rows = view.plots.find(plot => plot.id === 'locations')!.rows;
    expect(rows.map(row => row.label)).toEqual(['Missing location', 'Missing location']);
    view.selectAssessment('locations', rows[1]); expect(hulls.selectedOriginalIds()).toEqual(['B']);
    expect(view.selectionMessage).toContain('1 original record');
    view.selectAssessment('locations', rows[0]); expect(hulls.selectedOriginalIds()).toEqual(['A']);
    expect(view.selectionMessage).toContain('1 original record');
  });
  it('ignores stale and unmapped plot actions without clearing the existing selection', () => {
    const old = view.plots.find(plot => plot.id === 'missingness')!.rows[0], select = spyOn(hulls, 'select').and.callThrough();
    common.getVisibleNodes = () => common.session.data.nodes.slice(1); hulls.sync();
    view.selectMissing(old); expect(select).not.toHaveBeenCalled(); view.refresh();
    view.selectMissing(old); expect(select).not.toHaveBeenCalled();
    const current = view.plots.find(plot => plot.id === 'missingness')!.rows[0];
    current.affectedIds!.push('C'); view.selectMissing(current); expect(hulls.selectedOriginalIds()).toEqual(['B']);
    select.calls.reset(); current.affectedIds = []; view.selectMissing(current); expect(select).not.toHaveBeenCalled();
    expect(hulls.selectedOriginalIds()).toEqual(['B']);
  });
  it('updates filters, searches and session replacements without retaining a stale group', () => {
    common.getVisibleNodes = () => common.session.data.nodes.slice(1); hulls.sync(); view.refresh();
    expect(view.catalog.rows.map(row => row.value)).toEqual([1, 1]);
    expect(view.plots.find(plot => plot.id === 'missingness')!.rows[0].total).toBe(1);
    view.search = 'H'; view.filter(); expect(view.group!.label).toBe('H');
    common.session.state.analyticalHulls = normalizeHullState(null); hulls.sync(); view.refresh();
    expect(view.group!.label).toBe('H'); expect(view.page).toBe(0);
    expect(view.plots.find(plot => plot.id === 'missingness')!.rows).toEqual([]);
  });
  it('queues workspace configuration and releases listeners when closed', fakeAsync(() => {
    const opened = spyOn(hulls.workspaceRequested, 'next').and.callThrough();
    view.openSettings('missingness'); expect(opened).toHaveBeenCalled();
    expect(hulls.takeWorkspaceRequest()).toEqual({ task: 'configuration', section: 'missingness' });
    view.setVisibility(false); const refresh = spyOn(view, 'refresh'); hulls.changes.next(); tick();
    expect(refresh).not.toHaveBeenCalled();
    view.setVisibility(true); tick(); expect(refresh).toHaveBeenCalledTimes(1);
  }));
  it('sorts the entire matching catalog before paging and retains the selected group', fakeAsync(() => {
    hulls.state.cohorts = Array.from({ length: 25 }, (_, index) => ({ id: 'c' + index,
      name: index === 24 ? 'Last large cohort' : 'Cohort ' + index, nodeIds: index === 24 ? ['A', 'B', 'C'] : ['A'] }));
    hulls.configure(); view.refresh(); const selected = view.selectedGroupId;
    view.changePage(1); view.sortBy = 'size'; view.changeSort(); tick();
    expect(view.ranking).toBeFalse(); expect(view.page).toBe(0);
    expect(view.catalog.rows[0].label).toBe('Last large cohort');
    expect(view.catalog.rows[0].overview!.size.value).toBe(3);
    expect(view.selectedGroupId).toBe(selected);
    expect(view.catalogMetadata.sortBy).toBe('size'); expect(view.catalogMetadata.sortDirection).toBe('desc');
    view.changePage(99); expect(view.catalog.rows.length).toBe(3);
    view.search = 'Cohort 2'; view.filter(); tick();
    expect(view.page).toBe(0); expect(view.count).toBe(5);
  }));
  it('sorts newly observed and QC results while keeping missing baselines and unresolved references explicit', fakeAsync(() => {
    hulls.state.compared = hulls.groups.map(group => group.id).concat('missing'); view.scope = 'comparison';
    view.sortBy = 'growthObserved'; view.changeSort(); tick();
    expect(view.catalog.rows.every(row => !row.overview || row.overview.growthObserved.value === null)).toBeTrue();
    const snapshot = hulls.addBaseline({ id: 'earlier', name: 'Earlier', capturedAt: '2026-01-01T00:00:00Z',
      datasetId: hulls.state.datasetId, recordIds: ['A', 'B'] });
    hulls.state.config.baselineId = snapshot.id; hulls.configure(); view.refresh(); tick();
    expect(view.catalog.rows[0].label).toBe('H'); expect(view.catalog.rows[0].overview!.growthObserved.value).toBe(1);
    view.sortColumn('qc'); tick();
    expect(view.catalog.rows[0].label).toBe('G'); expect(view.catalog.rows[0].overview!.qc.status).toBe('partial');
    expect(view.catalog.rows[0].overview!.qc.eligible).toBeGreaterThan(view.catalog.rows[0].overview!.qc.assessed);
    view.sortColumn('qc'); tick();
    expect(view.catalog.rows.at(-1)!.detail).toContain('Unresolved');
  }));
  it('ranks dated growth by current-window entities and includes the previous window and coverage', fakeAsync(() => {
    common.session.data.nodeFields.push('date');
    common.session.data.nodes.forEach((node, index) => node.date = ['2026-01-09', '2026-01-10', '2026-01-05'][index]);
    Object.assign(hulls.state.config, { dateField: 'date', referenceDate: '2026-01-10', lookbackDays: 3 });
    hulls.configure(); view.sortBy = 'growthDated'; view.changeSort(); tick();
    expect(view.catalog.rows[0].label).toBe('G');
    expect(view.catalog.rows[0].overview!.growthDated.value).toBe(2);
    expect(view.catalog.rows[0].overview!.growthDated.comparison).toBe('Previous 0 · Change +2');
    expect(view.catalog.rows[1].overview!.growthDated.value).toBe(0);
    expect(view.catalog.rows[1].overview!.growthDated.comparison).toBe('Previous 1 · Change -1');
  }));
  it('waits for shared assessment results before committing a metric order', fakeAsync(() => {
    (hulls as any).providers = [{ id: 'shared-size', revision: '1', metrics: ['size'], analyze: async (_context, group) => ({
      size: { status: 'available', value: group.label === 'H' ? 9 : 1, unit: 'cases', definition: 'Shared size' } }) }];
    hulls.configure(); view.refresh(); view.sortBy = 'size'; view.changeSort(); tick();
    expect(view.ranking).toBeFalse(); expect(view.catalog.rows[0].label).toBe('H');
    expect(view.catalog.rows[0].overview!.size.value).toBe(9);
    expect(view.catalog.rows[0].pendingAssessments).toBeFalse();
  }));
  it('ignores a pending sort after cancellation or replacement of its analytical inputs', fakeAsync(() => {
    hulls.state.cohorts = Array.from({ length: 15 }, (_, index) => ({ id: 'c' + index, name: 'Cohort ' + index, nodeIds: ['A'] }));
    hulls.configure(); view.refresh();
    let resolve: (value: any) => void;
    spyOn(hulls, 'resolvedSummary').and.callFake(() => new Promise(done => resolve = done));
    view.sortBy = 'qc'; view.changeSort(); tick(); expect(view.ranking).toBeTrue();
    view.cancelRanking(); expect(view.ranking).toBeFalse(); expect(view.sortBy).toBe('name');
    const rows = view.catalog.rows; resolve(undefined); tick(); expect(view.catalog.rows).toBe(rows);
    view.sortBy = 'growthObserved'; view.changeSort(); tick(); const late = resolve;
    common.getVisibleNodes = () => common.session.data.nodes.slice(1); hulls.sync();
    view.cancelRanking(); const revision = hulls.context.revision; late(undefined); tick();
    expect(view.catalogMetadata.revision).toBe(revision); expect(view.ranking).toBeFalse();
  }));
  it('retains resolved overview values when the bounded full-summary cache evicts earlier groups', fakeAsync(() => {
    (hulls as any).providers = [{ id: 'shared-size', revision: '1', metrics: ['size'], analyze: async (_context, group) => ({
      size: { status: 'available', value: group.label === 'Cohort 0' ? 999 : 0, unit: 'cases', definition: 'Shared size' } }) }];
    hulls.state.cohorts = Array.from({ length: 150 }, (_, index) => ({ id: 'c' + index, name: 'Cohort ' + index, nodeIds: ['A'] }));
    hulls.configure(); view.sortBy = 'size'; view.changeSort(); tick();
    expect(view.catalog.rows[0].label).toBe('Cohort 0');
    expect(view.catalog.rows[0].value).toBe(999); expect(view.catalog.rows[0].overview!.size.value).toBe(999);
    expect((hulls as any).cache.size).toBeLessThanOrEqual(128);
  }));
  it('delivers navigation requested before the workspace editor is mounted', () => {
    hulls.openWorkspace({ task: 'cohorts', review: true });
    view.applyWorkspaceRequest();
    const editor = { reviewUnsavedChanges: jasmine.createSpy('review'), configureSection: jasmine.createSpy('configure'),
      showGroups: jasmine.createSpy('groups'), setTask: jasmine.createSpy('task') };
    view.inspector = editor as any; view.applyWorkspaceRequest();
    expect(editor.reviewUnsavedChanges).toHaveBeenCalledWith('cohorts');
    expect(hulls.takeWorkspaceRequest()).toBeUndefined();
    hulls.openWorkspace({ task: 'configuration', section: 'dates' }); view.applyWorkspaceRequest();
    expect(editor.configureSection).toHaveBeenCalledWith('dates');
  });
  it('retains shared applied settings, cohorts and unsaved drafts when the rendered workspace is closed', fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls },
      { provide: BaseComponentDirective.GoldenLayoutContainerInjectionToken, useValue: container },
    ] });
    const first = TestBed.createComponent(AnalyticalHullsResultsComponent); first.detectChanges(); tick(32);
    const saved = hulls.createLocalCohort('Saved cohort', ['A', 'B']);
    const editor = first.componentInstance.inspector!;
    editor.draftConfig.dateField = 'exposure'; editor.updatePreview();
    const cohorts = first.debugElement.query(By.directive(AnalyticalCohortManagerComponent)).componentInstance as AnalyticalCohortManagerComponent;
    cohorts.editCohort(saved); cohorts.draftName = 'Unsaved cohort';
    first.destroy();
    expect(hulls.drafts.configurationDraft()!.config.dateField).toBe('exposure');
    expect(hulls.cohortDrafts.get(saved)!.name).toBe('Unsaved cohort');
    expect(hulls.state.cohorts[0].name).toBe('Saved cohort'); expect(hulls.state.config.dateField).toBe('');
    const second = TestBed.createComponent(AnalyticalHullsResultsComponent); second.detectChanges(); tick(32);
    expect(second.componentInstance.inspector!.draftConfig.dateField).toBe('exposure');
    expect(second.componentInstance.inspector!.configurationDirty).toBeTrue();
    const restored = second.debugElement.query(By.directive(AnalyticalCohortManagerComponent)).componentInstance as AnalyticalCohortManagerComponent;
    restored.editCohort(saved); expect(restored.draftName).toBe('Unsaved cohort');
    second.destroy();
  }));
});
