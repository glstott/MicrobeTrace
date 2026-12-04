import { ChangeDetectorRef, ElementRef, SimpleChange } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BaseComponentDirective } from '@app/base-component.directive';
import { AnalyticalCohortManagerComponent } from '../TwoDComponent/analytical-cohort-manager.component';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { HullSelectionMode, normalizeHullState } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { HULL_EXPORT_DOWNLOAD, HULL_EXPORT_WORKER_FACTORY } from '@app/contactTraceCommonServices/analytical-hulls-export-job';
import type { HullExportRequest } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import { AnalyticalHullsResultsComponent } from './analytical-hulls-results.component';

class ResultsWorker extends EventTarget {
  messages: HullExportRequest[] = [];
  terminated = false;
  postMessage(message: HullExportRequest) { this.messages.push(structuredClone(message)); }
  terminate() { this.terminated = true; }
  ready() { this.dispatchEvent(new MessageEvent('message', { data: { kind: 'ready', blob: new Blob(['complete']) } })); }
}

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
  it('mounts in Settings without a dashboard container and retains drafts while hidden', fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls },
    ] });
    const fixture = TestBed.createComponent(AnalyticalHullsResultsComponent);
    fixture.componentRef.setInput('embedded', true); fixture.detectChanges(); tick(32);
    const embedded = fixture.componentInstance;
    embedded.inspector!.configureSection('dates'); fixture.detectChanges();
    embedded.inspector!.draftConfig.dateField = 'group';
    expect(hulls.drafts.configurationDraft()?.config.dateField).toBe('group');
    const close = spyOn(embedded.inspector!, 'closeWorkspace').and.callThrough();
    fixture.componentRef.setInput('active', false); fixture.detectChanges(); tick(32);
    expect(close).toHaveBeenCalledTimes(1);
    expect(hulls.state.config.dateField).not.toBe('group');
    expect(hulls.drafts.configurationDraft()?.config.dateField).toBe('group');
    fixture.componentRef.setInput('active', true); fixture.detectChanges(); tick(32);
    expect(embedded.inspector!.draftConfig.dateField).toBe('group');
    expect(fixture.nativeElement.classList.contains('settings-workspace')).toBeTrue();
    fixture.destroy();
    expect(hulls.summary(hulls.groups[0].id)).toBeDefined();
  }));
  it('supersedes pending ranking when the outer settings tab is hidden', fakeAsync(() => {
    hulls.state.cohorts = Array.from({ length: 15 }, (_, index) => ({ id: 'hidden-' + index, name: 'Hidden ' + index, nodeIds: ['A'] }));
    hulls.configure(); view.refresh();
    let release!: (value: any) => void;
    spyOn(hulls, 'resolvedSummary').and.callFake(() => new Promise(resolve => release = resolve));
    view.sortBy = 'qc'; view.changeSort(); expect(view.ranking).toBeTrue();
    view.active = false; view.ngOnChanges({ active: new SimpleChange(true, false, false) });
    expect(view.ranking).toBeFalse();
    const rows = view.catalog.rows; release(undefined); tick();
    expect(view.catalog.rows).toBe(rows);
  }));
  it('offers explicit network focus from Settings with 2D closed', fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls },
    ] });
    const fixture = TestBed.createComponent(AnalyticalHullsResultsComponent); fixture.detectChanges(); tick(32);
    const embedded = fixture.componentInstance;
    hulls.inspectGroup(hulls.groups[0].id); embedded.inspector!.showGroups(); fixture.detectChanges(); tick(32);
    const request = spyOn(hulls.networkFocusRequested, 'next');
    const button = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find(item => item.textContent!.trim() === 'Focus members')!;
    expect(hulls.hasRenderer).toBeFalse(); expect(button.disabled).toBeFalse();
    button.click(); expect(request).toHaveBeenCalledWith(hulls.groups[0].id);
    fixture.destroy();
  }));
  const selectionCases: { mode: HullSelectionMode; before: string[]; after: string[]; feedback: string }[] = [
    { mode: 'replace', before: ['A', 'C'], after: ['B'], feedback: '1 original record missing exposure selected' },
    { mode: 'add', before: ['A', 'C'], after: ['A', 'B', 'C'], feedback: 'Added 1 original record missing exposure' },
    { mode: 'remove', before: ['B', 'C'], after: ['C'], feedback: 'Removed 1 original record missing exposure' },
    { mode: 'intersect', before: ['B', 'C'], after: ['B'], feedback: 'Kept 1 original record matching exposure' },
    { mode: 'intersect', before: ['A', 'C'], after: [], feedback: 'Kept 0 original records matching exposure' },
  ];
  selectionCases.forEach(({ mode, before, after, feedback }) => it('applies ' + mode + ' to plot records with accurate feedback for ' + after.join(','), () => {
    common.getVisibleNodes = () => common.session.data.nodes.slice(0, 2); hulls.sync(); view.refresh();
    hulls.selectRecords(before); view.selectionMode = mode;
    view.selectMissing(view.plots.find(plot => plot.id === 'missingness')!.rows[0]);
    expect(hulls.selectedOriginalIds()).toEqual(after); expect(view.selectedRecordCount).toBe(after.length);
    expect(view.selectionMessage).toContain(feedback); expect(view.selectionPlotId).toBe('missingness');
    hulls.configure(); view.refresh(); expect(view.selectionMessage).toContain(feedback);
    hulls.selectRecords(after.length ? [] : ['C']); view.refresh();
    expect(view.selectionMessage).toBe(''); expect(view.selectedRecordCount).toBe(after.length ? 0 : 1);
  }));
  it('reports zero added or removed records accurately and resets the action for a replacement session', () => {
    hulls.selectRecords(['B']); view.selectionMode = 'add';
    const row = view.plots.find(plot => plot.id === 'missingness')!.rows[0];
    view.selectMissing(row); expect(view.selectionMessage).toContain('Added 0 original records');
    view.selectionMode = 'remove'; view.selectMissing(row); view.selectMissing(row);
    expect(view.selectionMessage).toContain('Removed 0 original records'); expect(view.selectedRecordCount).toBe(0);
    common.session.state.analyticalHulls = normalizeHullState(null); hulls.sync(); view.refresh();
    expect(view.selectionMode).toBe('replace'); expect(view.selectionMessage).toBe('');
  });
  it('does not let unavailable, empty or stale results clear a selection in Keep matching mode', () => {
    hulls.selectRecords(['A', 'C']); view.selectionMode = 'intersect';
    const row = view.plots.find(plot => plot.id === 'missingness')!.rows[0];
    row.value = 0; view.selectMissing(row); row.value = null; view.selectMissing(row);
    row.value = 1; row.status = 'unavailable'; view.selectMissing(row); row.status = 'not-assessed'; view.selectMissing(row);
    row.status = 'available'; row.affectedIds = []; view.selectMissing(row);
    row.affectedIds = ['B']; common.getVisibleNodes = () => common.session.data.nodes.slice(1); hulls.sync(); view.selectMissing(row);
    expect(hulls.selectedOriginalIds()).toEqual(['A', 'C']);
  });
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
    const old = view.plots.find(plot => plot.id === 'missingness')!.rows[0], select = spyOn(hulls, 'selectRecords').and.callThrough();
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
    it('routes selection-cohort navigation once, including when requested before the editor is mounted', () => {
      hulls.openWorkspace({ task: 'cohorts', createFromSelection: true }); view.applyWorkspaceRequest();
      const editor = { createCohortFromSelection: jasmine.createSpy('selection cohort'), setTask: jasmine.createSpy('task') };
      view.inspector = editor as any; view.applyWorkspaceRequest(); view.applyWorkspaceRequest();
      expect(editor.createCohortFromSelection).toHaveBeenCalledTimes(1);
      expect(editor.setTask).not.toHaveBeenCalled(); expect(hulls.takeWorkspaceRequest()).toBeUndefined();
    });
    it('opens the rendered selection form from an already active cohort editor and preserves its unsaved draft', fakeAsync(() => {
      TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
        { provide: AnalyticalHullsService, useValue: hulls },
        { provide: BaseComponentDirective.GoldenLayoutContainerInjectionToken, useValue: container },
      ] });
      const saved = hulls.createLocalCohort('Saved cohort', ['A']);
      const fixture = TestBed.createComponent(AnalyticalHullsResultsComponent); fixture.detectChanges(); tick(32);
      fixture.componentInstance.inspector!.setTask('cohorts'); fixture.detectChanges();
      const manager = fixture.debugElement.query(By.directive(AnalyticalCohortManagerComponent)).componentInstance as AnalyticalCohortManagerComponent;
      manager.editCohort(saved); manager.draftName = 'Unsaved edit'; manager.updateEditorPreview();
      common.session.data.nodes[0].selected = true;
      expect(hulls.openSelectionCohort()).toBeTrue(); tick(32); fixture.detectChanges(); tick(32);
      expect(manager.mode).toBe('create'); expect(manager.creationMethod).toBe('selection');
      expect(fixture.nativeElement.querySelector('#cohort-new-name')).toBeTruthy();
      expect(hulls.cohortDrafts.get(saved)!.name).toBe('Unsaved edit');
      expect(hulls.state.cohorts).toEqual([{ id: saved, name: 'Saved cohort', nodeIds: ['A'] }]);
      fixture.destroy();
    }));
  it('shares an accessible selection action between rendered table buttons and keyboard plot activation', fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls },
      { provide: BaseComponentDirective.GoldenLayoutContainerInjectionToken, useValue: container },
    ] });
    const fixture = TestBed.createComponent(AnalyticalHullsResultsComponent); fixture.detectChanges(); tick(32); fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('#hull-result-selection-mode') as HTMLSelectElement;
    expect(select.labels[0].textContent).toBe('Result selection'); expect(select.value).toBe('replace');
    const choose = (value: string) => { select.value = value; select.dispatchEvent(new Event('change')); tick(32); fixture.detectChanges(); };
    const plot = fixture.nativeElement.querySelector('[data-testid="hull-result-missingness"]') as HTMLElement;
    const bar = () => plot.querySelector('svg [role=button]') as SVGGElement;
    hulls.selectRecords(['A', 'C']); tick(32); fixture.detectChanges();
    choose('add'); expect(plot.querySelector('details').open).toBeTrue();
    (plot.querySelector('tbody button') as HTMLButtonElement).click(); tick(32); fixture.detectChanges();
    expect(hulls.selectedOriginalIds()).toEqual(['A', 'B', 'C']);
    expect(plot.querySelector('tbody button').textContent.trim()).toBe('Add to selection');
    expect(bar().getAttribute('aria-label')).toContain('to selection');
    choose('remove'); bar().focus(); bar().dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); tick(32); fixture.detectChanges();
    expect(hulls.selectedOriginalIds()).toEqual(['A', 'C']); expect(document.activeElement).toBe(bar());
    choose('intersect'); bar().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); tick(32); fixture.detectChanges();
    expect(hulls.selectedOriginalIds()).toEqual([]);
    expect(plot.querySelector('.feedback').textContent).toContain('Kept 0 original records');
    expect(fixture.nativeElement.querySelector('[data-testid="hull-result-selection"] [role=status]').textContent).toContain('0 original records selected');
    expect(fixture.nativeElement.querySelector('#hull-result-selection-help').textContent).toContain('can leave no records selected');
    fixture.destroy();
  }));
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
  it('routes rendered JSON and table buttons through one accessible job and restores their keyboard focus', fakeAsync(() => {
    const workers: ResultsWorker[] = [], download = jasmine.createSpy('download');
    TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls },
      { provide: BaseComponentDirective.GoldenLayoutContainerInjectionToken, useValue: container },
      { provide: HULL_EXPORT_DOWNLOAD, useValue: download },
      { provide: HULL_EXPORT_WORKER_FACTORY, useValue: () => { const worker = new ResultsWorker(); workers.push(worker); return worker; } },
    ] });
    const fixture = TestBed.createComponent(AnalyticalHullsResultsComponent); fixture.detectChanges(); tick(32); fixture.detectChanges();
    const resultView = fixture.componentInstance, editor = resultView.inspector!;
    const json = fixture.nativeElement.querySelector('button[aria-label="Download displayed results (JSON)"]') as HTMLButtonElement;
    json.focus(); json.click(); fixture.detectChanges(); tick(32); fixture.detectChanges();
    const status = fixture.nativeElement.querySelector('[data-testid="hull-export-status"]') as HTMLElement;
    expect(status.textContent).toContain('Preparing download'); expect(status.textContent).toContain('rows collected');
    expect(document.activeElement!.textContent).toBe('Cancel export'); expect(json.disabled).toBeTrue();
    expect([...fixture.nativeElement.querySelectorAll('header button[aria-label$="table as CSV"]')]
      .every((button: HTMLButtonElement) => button.disabled)).toBeTrue();
    expect(workers[0].messages.some(message => message.kind === 'results')).toBeTrue();
    hulls.inspectGroup(hulls.groups[1].id); resultView.refresh(); fixture.detectChanges();
    workers[0].ready(); tick(); fixture.detectChanges();
    expect(download.calls.mostRecent().args[1]).toBe('analytical-hulls-results.json');
    (status.querySelector('button') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(document.activeElement).toBe(json); expect(json.disabled).toBeFalse();
    const csv = fixture.nativeElement.querySelector('[data-testid="hull-result-missingness"] header button[aria-label$="table as CSV"]') as HTMLButtonElement;
    const groupId = resultView.group!.id;
    csv.focus(); csv.click(); fixture.detectChanges(); tick(32); fixture.detectChanges();
    expect(workers.length).toBe(2); expect(editor.exportJob!.format).toBe('table');
    const start = workers[1].messages.find(message => message.kind === 'start')!;
    expect(start.kind === 'start' && start.metadata.groupId).toBe(groupId);
    expect(workers[1].messages.find(message => message.kind === 'table')!.plot.id).toBe('missingness');
    editor.cancelExport(); tick(); fixture.detectChanges();
    expect(workers[1].terminated).toBeTrue(); expect(download).toHaveBeenCalledTimes(1);
    (fixture.nativeElement.querySelector('[data-testid="hull-export-status"] button') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(document.activeElement).toBe(csv);
    fixture.destroy();
  }));
  for (const format of ['results', 'table'] as const) it('discards a pending ' + format + ' download when the rendered workspace closes', fakeAsync(() => {
    const worker = new ResultsWorker(), download = jasmine.createSpy('download');
    TestBed.configureTestingModule({ imports: [AnalyticalHullsResultsComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls },
      { provide: BaseComponentDirective.GoldenLayoutContainerInjectionToken, useValue: container },
      { provide: HULL_EXPORT_DOWNLOAD, useValue: download }, { provide: HULL_EXPORT_WORKER_FACTORY, useValue: () => worker },
    ] });
    const fixture = TestBed.createComponent(AnalyticalHullsResultsComponent); fixture.detectChanges(); tick(32);
    const resultView = fixture.componentInstance;
    if (format === 'results') void resultView.exportResults();
    else void resultView.exportTable({ kind: 'table', plot: resultView.plots[0], metadata: resultView.metadata });
    tick(32); const job = resultView.inspector!.exportJob!;
    fixture.destroy(); tick(); worker.ready(); tick();
    expect(job.status).toBe('interrupted'); expect(worker.terminated).toBeTrue(); expect(download).not.toHaveBeenCalled();
  }));
});
