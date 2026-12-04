import { ChangeDetectorRef } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { normalizeHullState } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { HULL_EXPORT_DOWNLOAD, HULL_EXPORT_WORKER_FACTORY } from '@app/contactTraceCommonServices/analytical-hulls-export-job';
import type { HullExportRequest, HullResultsExportSource } from '@app/contactTraceCommonServices/analytical-hulls-export.model';
import { AnalyticalHullInspectorComponent } from './analytical-hull-inspector.component';

class ExportWorker extends EventTarget {
  messages: HullExportRequest[] = [];
  terminated = false;
  postMessage(message: HullExportRequest) { this.messages.push(structuredClone(message)); }
  terminate() { this.terminated = true; }
  ready() { this.dispatchEvent(new MessageEvent('message', { data: { kind: 'ready', blob: new Blob(['complete']) } })); }
}
describe('Analytical Hulls export controls', () => {
  let inspector: AnalyticalHullInspectorComponent, hulls: AnalyticalHullsService, common: any;
  let workers: ExportWorker[], download: jasmine.Spy, factory: () => Worker;
  beforeEach(() => {
    common = { session: { data: { nodes: [{ id: 'A', category: 'G', selected: true }, { id: 'B', category: 'H', selected: false }],
      links: [], nodeFields: ['id', 'category'] }, state: { analyticalHulls: normalizeHullState(null) },
      style: { widgets: { 'polygons-foci': 'category' } } }, temp: { style: {} },
      getVisibleNodes: () => common.session.data.nodes, getVisibleLinksForCurrentTimeline: () => common.session.data.links,
      getAnalyticalHullDistanceLinks: () => common.session.data.links, getLinkDistanceOrigins: () => [], getNetworkSubsetFilterLabel: () => '' };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); workers = []; download = jasmine.createSpy('download');
    factory = () => { const worker = new ExportWorker(); workers.push(worker); return worker as unknown as Worker; };
    inspector = new AnalyticalHullInspectorComponent(hulls, { markForCheck: () => {} } as ChangeDetectorRef, factory, download);
    hulls.inspectGroup(hulls.groups[0].id);
  });
  afterEach(() => { inspector.ngOnDestroy(); hulls.ngOnDestroy(); });
  it('interrupts exports when Settings hides without disposing shared analysis or the draft editor', fakeAsync(() => {
    void inspector.export('json'); tick();
    expect(inspector.exporting).toBeTrue();
    inspector.draftConfig.dateField = 'category';
    inspector.closeWorkspace(); tick(); workers[0].ready(); tick();
    expect(inspector.exportJob!.status).toBe('interrupted');
    expect(workers[0].terminated).toBeTrue(); expect(download).not.toHaveBeenCalled();
    expect(hulls.drafts.configurationDraft()?.config.dateField).toBe('category');
    expect(hulls.summary(hulls.groups[0].id)).toBeDefined();
    void inspector.export('json'); tick(); workers[1].ready(); tick();
    expect(download).toHaveBeenCalledTimes(1);
    expect(inspector.exportJob!.status).toBe('completed');
  }));
  const resultSource = (count = 200): Extract<HullResultsExportSource, { kind: 'results' }> => ({ kind: 'results', report: {
    revision: hulls.context.revision, configuration: hulls.state.config, scope: hulls.context.scope,
    baseline: { recordIds: ['A'] }, summary: hulls.summary(hulls.groups[0].id),
    groupTable: { scope: 'comparison', search: 'Before', page: 2, sortBy: 'size', sortDirection: 'desc',
      rows: [{ label: 'G', id: hulls.groups[0].id, value: 1, detail: '' }] },
    plots: [{ id: 'example', title: 'Example', kind: 'bar', unit: 'records', note: '', empty: '',
      rows: Array.from({ length: count }, (_, index) => ({ label: 'Row ' + index, value: index, detail: '', affectedIds: ['N' + index] })) }],
  } });
  it('freezes selection and comparison scope while users continue inspecting and editing drafts', fakeAsync(() => {
    const ids = hulls.groups.map(group => group.id); hulls.state.compared = [...ids];
    let release!: () => void;
    spyOn(hulls, 'resolvedSummary').and.callFake(id => id === ids[0]
      ? new Promise(resolve => release = () => resolve(hulls.summary(id))) : Promise.resolve(hulls.summary(id)));
    const counts = spyOn(hulls, 'counts').and.callThrough();
    void inspector.exportContext('comparison', 'json'); tick(32);
    expect(inspector.exporting).toBeTrue(); expect(counts).not.toHaveBeenCalled();
    hulls.nodes.get('A').selected = false; hulls.nodes.get('B').selected = true;
    hulls.toggleCompare(ids[1]); hulls.inspectGroup(ids[1]); inspector.setTask('cohorts');
    void inspector.exportContext('inspected', 'members'); expect(inspector.exportScope).toBe('comparison');
    release(); tick();
    const start = workers[0].messages.find(message => message.kind === 'start')!;
    expect(start.kind === 'start' && start.metadata.comparisons).toEqual(ids);
    expect(start.kind === 'start' && start.metadata.exportScope).toBe('comparison');
    const groups = workers[0].messages.filter(message => message.kind === 'group');
    expect(groups.map(message => message.kind === 'group' && message.group.selectedMemberIds)).toEqual([['A'], []]);
    expect(inspector.exportJob!.completedGroups).toBe(2); expect(inspector.exportJob!.phase).toBe('preparing');
    expect(download).not.toHaveBeenCalled(); workers[0].ready(); tick();
    expect(download).toHaveBeenCalledTimes(1); expect(download.calls.mostRecent().args[1]).toBe('analytical-hulls.json');
    expect(inspector.exportJob!.status).toBe('completed'); expect(inspector.exporting).toBeFalse();
  }));
  it('cancels collection inside one large group without handing off a partial member file', fakeAsync(() => {
    common.session.data.nodes = Array.from({ length: 1024 }, (_, index) => ({ id: 'N' + index, category: 'G' }));
    hulls.sync(); hulls.inspectGroup(hulls.groups[0].id);
    let time = 0; spyOn(performance, 'now').and.callFake(() => time += 10);
    void inspector.exportMembers(); tick(0, { processNewMacroTasksSynchronously: false });
    expect(inspector.exportJob!.memberRows).toBeGreaterThan(0); expect(inspector.exportJob!.memberRows).toBeLessThan(1024);
    inspector.cancelExport(); tick(); workers[0].ready(); tick();
    expect(inspector.exportJob!.status).toBe('cancelled'); expect(workers[0].terminated).toBeTrue();
    expect(workers[0].messages.some(message => message.kind === 'finish')).toBeFalse(); expect(download).not.toHaveBeenCalled();
  }));
  it('cancels file preparation, permits an immediate new export and ignores the old worker', fakeAsync(() => {
    void inspector.export('json'); tick(); const previous = inspector.exportJob!;
    expect(previous.phase).toBe('preparing'); inspector.cancelExport();
    void inspector.exportMembers(); workers[0].ready(); tick();
    expect(previous.status).toBe('cancelled'); expect(inspector.exporting).toBeTrue();
    expect(download).not.toHaveBeenCalled(); workers[1].ready(); tick();
    expect(download).toHaveBeenCalledTimes(1); expect(download.calls.mostRecent().args[1]).toBe('analytical-hull-members.csv');
    expect(inspector.exportJob!.status).toBe('completed');
  }));
  for (const replacement of [false, true]) it('interrupts preparation on ' + (replacement ? 'session replacement' : 'applied input changes'), fakeAsync(() => {
    void inspector.export('csv'); tick();
    if (replacement) common.session.state.analyticalHulls = normalizeHullState(null);
    else hulls.state.config.dateField = 'category';
    hulls.configure(); tick(); workers[0].ready(); tick();
    expect(inspector.exportJob!.status).toBe('interrupted'); expect(inspector.exportJob!.message).toContain('Nothing was downloaded');
    expect(workers[0].terminated).toBeTrue(); expect(download).not.toHaveBeenCalled();
  }));
  it('stops a pending export when the workspace closes', fakeAsync(() => {
    void inspector.export('json'); tick(); inspector.ngOnDestroy(); tick(); workers[0].ready(); tick();
    expect(inspector.exportJob!.status).toBe('interrupted'); expect(workers[0].terminated).toBeTrue(); expect(download).not.toHaveBeenCalled();
  }));
  it('reports a worker failure and allows a fresh export afterward', fakeAsync(() => {
    void inspector.export('json'); tick();
    workers[0].dispatchEvent(new MessageEvent('message', { data: { kind: 'failed', message: 'Could not prepare file' } })); tick();
    expect(inspector.exportJob!.status).toBe('failed'); expect(inspector.exporting).toBeFalse(); expect(download).not.toHaveBeenCalled();
    inspector.dismissExport(); void inspector.export('csv'); tick(); workers[1].ready(); tick();
    expect(inspector.exportJob!.status).toBe('completed'); expect(download).toHaveBeenCalledTimes(1);
  }));
  it('captures displayed Results metadata and full plot tables while inspection, page and provider results change', fakeAsync(() => {
    const source = resultSource(), summary = source.report.summary!;
    void inspector.exportResultsData(source);
    source.report.groupTable.page = 3; source.report.groupTable.search = 'After'; source.report.groupTable.rows = [];
    source.report.plots[0].rows = [];
    summary.metrics.size = { ...summary.metrics.size, value: 99 }; summary.issues.push('Later provider result');
    hulls.inspectGroup(hulls.groups[1].id); inspector.setTask('cohorts'); tick(32);
    const messages = workers[0].messages;
    const start = messages.find(message => message.kind === 'start')!;
    const report = messages.find(message => message.kind === 'results')!.report;
    expect(start.kind === 'start' && start.metadata.baseline.recordIds).toEqual(['A']);
    expect(report.groupTable.page).toBe(2); expect(report.groupTable.search).toBe('Before');
    expect(report.summary!.metrics.size.value).toBe(1); expect(report.summary!.issues).not.toContain('Later provider result');
    const rows = messages.filter(message => message.kind === 'result-rows' && message.target === 0).flatMap(message => message.kind === 'result-rows' ? message.rows : []);
    expect(rows.length).toBe(200); expect(rows[199].affectedIds).toEqual(['N199']);
    expect(inspector.exportJob!.completedGroups).toBe(201); expect(inspector.exportJob!.progressUnit).toBe('rows');
    expect(download).not.toHaveBeenCalled(); workers[0].ready(); tick();
    expect(download.calls.mostRecent().args[1]).toBe('analytical-hulls-results.json');
  }));
  it('cancels a Results export during bounded row collection without preparing a partial file', fakeAsync(() => {
    let time = 0; spyOn(performance, 'now').and.callFake(() => time += 10);
    void inspector.exportResultsData(resultSource(1024)); tick(0, { processNewMacroTasksSynchronously: false });
    expect(inspector.exportJob!.completedGroups).toBeGreaterThan(0); expect(inspector.exportJob!.completedGroups).toBeLessThan(1025);
    inspector.cancelExport(); tick(32); workers[0].ready(); tick();
    expect(inspector.exportJob!.status).toBe('cancelled'); expect(workers[0].terminated).toBeTrue();
    expect(workers[0].messages.some(message => message.kind === 'finish')).toBeFalse(); expect(download).not.toHaveBeenCalled();
  }));
  it('shares one job across table, displayed Results and group exports, and retries after a worker failure', fakeAsync(() => {
    const source = resultSource(25), plot = source.report.plots[0];
    void inspector.exportResultsData({ kind: 'table', plot, metadata: source.report }); tick(32);
    void inspector.exportResultsData(source); void inspector.export('json');
    expect(workers.length).toBe(1); expect(inspector.exportJob!.format).toBe('table');
    workers[0].dispatchEvent(new MessageEvent('message', { data: { kind: 'failed', message: 'Unavailable' } })); tick();
    expect(inspector.exportJob!.status).toBe('failed'); expect(download).not.toHaveBeenCalled();
    void inspector.exportResultsData(source); tick(32); workers[0].ready(); expect(download).not.toHaveBeenCalled();
    workers[1].ready(); tick(); expect(download).toHaveBeenCalledTimes(1);
    expect(download.calls.mostRecent().args[1]).toBe('analytical-hulls-results.json');
  }));
  it('interrupts table preparation on applied changes and rejects a stale Results display before creating a worker', fakeAsync(() => {
    const source = resultSource(25);
    void inspector.exportResultsData({ kind: 'table', plot: source.report.plots[0], metadata: source.report }); tick(32);
    hulls.state.config.dateField = 'category'; hulls.configure(); tick(); workers[0].ready(); tick();
    expect(inspector.exportJob!.status).toBe('interrupted'); expect(download).not.toHaveBeenCalled();
    void inspector.exportResultsData(source); tick(32);
    expect(workers.length).toBe(1); expect(inspector.exportJob!.status).toBe('interrupted');
    expect(inspector.exportJob!.message).toContain('out of date'); expect(download).not.toHaveBeenCalled();
  }));
  it('keeps an accessible export status across tabs and preserves keyboard focus on Cancel/Dismiss', fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [AnalyticalHullInspectorComponent, NoopAnimationsModule], providers: [
      { provide: AnalyticalHullsService, useValue: hulls }, { provide: HULL_EXPORT_WORKER_FACTORY, useValue: factory },
      { provide: HULL_EXPORT_DOWNLOAD, useValue: download },
    ] });
    const fixture = TestBed.createComponent(AnalyticalHullInspectorComponent), view = fixture.componentInstance;
    fixture.detectChanges(); hulls.state.compared = hulls.groups.map(group => group.id);
    void view.exportContext('comparison', 'json'); fixture.detectChanges(); tick(32); fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-testid="hull-export-status"] button') as HTMLButtonElement;
    expect(button.textContent).toContain('Cancel export'); expect(document.activeElement).toBe(button);
    view.setTask('cohorts'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="hull-export-status"]').textContent).toContain('Preparing download');
    expect(fixture.nativeElement.querySelector('progress').hasAttribute('value')).toBeFalse();
    button.click(); tick(); fixture.detectChanges();
    expect(button.textContent).toContain('Dismiss'); expect(document.activeElement).toBe(button);
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Export cancelled');
    button.click(); fixture.detectChanges(); expect(fixture.nativeElement.querySelector('[data-testid="hull-export-status"]')).toBeNull();
    fixture.destroy();
  }));
});
