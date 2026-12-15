import { TestBed, ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullHistoryService } from '@app/contactTraceCommonServices/analytical-hulls-history.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { HULL_SNAPSHOT_FORMAT } from '@app/contactTraceCommonServices/analytical-hulls-history.model';
import { AnalyticalGroupHistoryComponent } from './analytical-group-history.component';
import { AnalyticalHullResultPlotComponent } from './analytical-hull-result-plot.component';

describe('Growth and saved snapshot comparison UI', () => {
  let fixture: ComponentFixture<AnalyticalGroupHistoryComponent>, view: AnalyticalGroupHistoryComponent, hulls: AnalyticalHullsService, history: AnalyticalHullHistoryService, common: any, ids: string[];
  beforeEach(() => {
    const nodes = [{ id: 'A', date: '2026-01-01', location: 'X' }, { id: 'B', date: '2026-01-08', location: 'X' }, { id: 'C', date: '2026-01-15', location: 'Y' }];
    common = { session: { data: { nodes, links: [], nodeFields: ['id', 'date', 'location'] }, state: {}, style: { widgets: {} } }, temp: { style: {} },
      getVisibleNodes: () => common.session.data.nodes.filter(n => n.visible !== false), getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    hulls.state.config.dateField = 'date'; hulls.state.config.referenceDate = '2026-01-31'; hulls.state.config.locationField = 'location'; hulls.configure();
    ids = [['G', ['A', 'B']], ['H', ['B', 'C']]].map(([name, members]) => hulls.localCohortGroupId(hulls.createLocalCohort(name as string, members as string[])));
    ids.forEach(id => hulls.toggleCompare(id)); history = new AnalyticalHullHistoryService(hulls);
    TestBed.configureTestingModule({ imports: [AnalyticalGroupHistoryComponent], providers: [{ provide: AnalyticalHullsService, useValue: hulls }, { provide: AnalyticalHullHistoryService, useValue: history }] });
    fixture = TestBed.createComponent(AnalyticalGroupHistoryComponent); view = fixture.componentInstance;
    fixture.componentRef.setInput('analysis', 'trends'); fixture.componentRef.setInput('displayMode', 'tables'); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); hulls.ngOnDestroy(); });
  it('folds only wholly unavailable summaries and retains one-sided values, zeros and full exports in both modes', async () => {
    fixture.componentRef.setInput('analysis', 'snapshots'); fixture.detectChanges();
    hulls.state.config.referenceDate = '2026-03-31'; hulls.configure();
    view.snapshotName = 'Before'; await view.capture(); fixture.detectChanges();
    hulls.state.config.dateField = ''; hulls.configure();
    view.snapshotName = 'After'; await view.capture(); fixture.detectChanges();
    expect(view.availableSummaries.find(row => row.id === 'dates')!.before).toContain('2026-01-01');
    expect(view.availableSummaries.find(row => row.id === 'dates')!.after).toBe('Unavailable');
    expect(view.availableSummaries.find(row => row.id === 'size')!.difference).toBeNull();
    expect(view.availableSummaries.find(row => row.id === 'growthDated')!.before).toBe('0');
    expect(view.unavailableSummaries.map(row => row.id)).toContain('distance');
    const unavailable: HTMLDetailsElement = fixture.nativeElement.querySelector('[data-testid="hull-unavailable-summaries"]');
    expect(unavailable.open).toBeFalse();
    const mainTable = fixture.nativeElement.querySelector('table[aria-label="Historical summary changes"]');
    expect(mainTable.textContent).toContain('Date range'); expect(mainTable.textContent).not.toContain('Complete-pair median');
    const exported = spyOn(view.tableExport, 'emit'); view.csvSummary();
    expect(exported.calls.mostRecent().args[0].plot.rows.length).toBe(view.difference!.summaries.length);
    expect(exported.calls.mostRecent().args[0].plot.rows.map(row => row.id)).toContain('distance');
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    expect(unavailable.open).toBeFalse();
    unavailable.querySelector('summary')!.click(); expect(unavailable.open).toBeTrue();
    expect(unavailable.querySelector('.summary-cards')!.textContent).toContain('Complete-pair median');
    expect((view.snapshot() as any).difference.summaries.length).toBe(view.difference!.summaries.length);
  });
  it('switches shared-scale growth charts and tables, selects originals without 2D, and retains complete paged exports', () => {
    expect(view.series).toHaveSize(2); expect(view.axisMaximum).toBe(1);
    const row = view.series[0].plot.rows.find(row => row.affectedIds?.includes('A'))!; view.select(row); expect(hulls.selectedOriginalIds()).toEqual(['A']);
    view.settings.periods = 24; view.change(); fixture.detectChanges(); view.periodPage = 1; fixture.detectChanges();
    expect(view.series[0].plot.rows).toHaveSize(24);
    const payload = view.snapshot() as any; expect(payload.series[0].plot.rows).toHaveSize(24);
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('svg')).toHaveSize(2);
    expect(fixture.nativeElement.querySelector('nav[aria-label="Growth period pages"]')).toBeTruthy();
    const stale = view.series[0].plot.rows.find(row => row.value)!; common.session.data.nodes[0].visible = false; hulls.configure();
    view.select(stale); expect(hulls.selectedOriginalIds()).toEqual(['A']);
  });
  it('captures named history, compares retained/added/removed records and exports historical summaries', async () => {
    fixture.componentRef.setInput('analysis', 'snapshots'); fixture.detectChanges();
    view.snapshotName = 'Before'; await view.capture(); fixture.detectChanges();
    hulls.state.cohorts[0].nodeIds = ['B', 'C']; common.session.data.nodes[0].visible = false; hulls.configure();
    view.snapshotName = 'After'; await view.capture(); fixture.detectChanges();
    expect(view.snapshots).toHaveSize(2); expect(view.difference!.available).toBeTrue();
    expect(view.difference!.membership.rows.map(row => row.value)).toEqual([1, 1, 1]);
    expect(view.difference!.membership.rows[2].actionDisabled).toBeTrue();
    view.select(view.difference!.membership.rows[1]); expect(hulls.selectedOriginalIds()).toEqual(['C']);
    expect(fixture.nativeElement.textContent).toContain('Removed: 1 historical; 0 currently selectable');
    const exported = spyOn(view.tableExport, 'emit'); view.csvSummary();
    expect(exported.calls.mostRecent().args[0].plot.rows.find(row => row.id === 'locations')!.exportValues!.before_value).toContain('X: 2');
    expect((view.snapshot() as any).beforeSnapshot.records).toHaveSize(3);
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.summary-cards')).toBeTruthy();
    view.chooseHistoricalField('location'); fixture.detectChanges();
    expect(view.difference!.summaries.find(row => row.label === 'location · X')!.difference).toBe(-50);
  });
  it('restores saved identities explicitly and never matches snapshots or groups by label', async () => {
    const a = await history.capture('Same name'), b = await history.capture('Same name');
    fixture.componentRef.setInput('analysis', 'snapshots');
    view.settings.beforeSnapshotId = a.id; view.settings.afterSnapshotId = b.id; view.settings.beforeGroupId = ids[0]; view.settings.afterGroupId = ids[0]; view.change(); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    const choices = JSON.parse(JSON.stringify(view.settings)); expect(view.difference!.available).toBeTrue();
    fixture.componentRef.setInput('settings', { ...view.settings, afterGroupId: 'unresolved' }); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges(); expect(view.difference!.available).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Unavailable saved group');
    fixture.componentRef.setInput('settings', choices); fixture.detectChanges(); expect(view.difference!.available).toBeTrue();
    view.settings.afterSnapshotId = 'missing'; view.chooseSnapshot('after'); expect(view.settings.afterGroupId).toBe('');
  });
  it('advances the selected snapshot and group together when capturing the next comparison', async () => {
    const before = await history.capture('Before'), after = await history.capture('After');
    fixture.componentRef.setInput('analysis', 'snapshots');
    Object.assign(view.settings, { beforeSnapshotId: before.id, beforeGroupId: ids[0], afterSnapshotId: after.id, afterGroupId: ids[1] });
    view.change(); fixture.detectChanges(); view.snapshotName = 'Next'; await view.capture(); fixture.detectChanges();
    expect(view.settings.beforeSnapshotId).toBe(after.id); expect(view.settings.beforeGroupId).toBe(ids[1]);
    expect(view.settings.afterSnapshotId).not.toBe(after.id); expect(view.settings.afterGroupId).toBe(ids[1]);
    expect(view.difference!.membership.rows[0].affectedIds).toEqual(['B', 'C']);
  });
  it('keeps a selected group explicitly unavailable when it is absent from the next capture', async () => {
    const before = await history.capture('Before'), after = await history.capture('After');
    fixture.componentRef.setInput('analysis', 'snapshots');
    Object.assign(view.settings, { beforeSnapshotId: before.id, beforeGroupId: ids[0], afterSnapshotId: after.id, afterGroupId: ids[1] });
    view.change(); hulls.toggleCompare(ids[1]); fixture.detectChanges();
    view.snapshotName = 'Only G'; await view.capture(); fixture.detectChanges();
    expect(view.settings.beforeSnapshotId).toBe(after.id); expect(view.settings.beforeGroupId).toBe(ids[1]);
    expect(view.settings.afterGroupId).toBe(ids[1]); expect(view.missingAfterGroup).toBeTrue();
    expect(view.difference!.available).toBeFalse(); expect(fixture.nativeElement.textContent).toContain('Unavailable saved group');
  });
  it('exports growth SVGs with the original-record population when counting another unit', () => {
    hulls.state.config.unit = 'cases'; hulls.state.config.idFields.cases = 'location'; hulls.configure();
    fixture.componentRef.setInput('displayMode', 'visualizations'); fixture.detectChanges();
    const plot = fixture.debugElement.queryAll(By.directive(AnalyticalHullResultPlotComponent))[0].componentInstance as AnalyticalHullResultPlotComponent;
    expect(view.series[0].eligible).toBe(1);
    expect(plot.svgForExport()!.querySelector('text[y="43"]')!.textContent).toBe('G · 2 included original records');
  });
  it('exports snapshot SVGs with both historical snapshots and their chosen groups', async () => {
    fixture.componentRef.setInput('analysis', 'snapshots'); fixture.componentRef.setInput('displayMode', 'visualizations');
    view.snapshotName = 'Before'; await view.capture(); view.snapshotName = 'After'; await view.capture(); fixture.detectChanges();
    await fixture.whenStable();
    view.settings.afterGroupId = ids[1]; view.change(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(view.settings.afterGroupId).toBe(ids[1]);
    const plot = fixture.debugElement.query(By.directive(AnalyticalHullResultPlotComponent)).componentInstance as AnalyticalHullResultPlotComponent;
    expect(plot.svgForExport()!.querySelector('text[y="43"]')!.textContent).toBe('Before (G) → After (H)');
  });
  it('rejects ID-only baseline imports and keeps existing snapshots intact', async () => {
    await history.capture('Before');
    const file = new File([JSON.stringify({ format: 'microbetrace-analytical-baseline', version: 1, baseline: { recordIds: ['A'] } })], 'baseline.json');
    await view.importFile({ target: { files: [file], value: 'baseline.json' } } as unknown as Event);
    expect(view.error).toContain('ID-only baselines'); expect(history.snapshots()).toHaveSize(1);
    const snapshot = JSON.parse(JSON.stringify(history.snapshots()[0])); snapshot.id = 'imported';
    await view.importFile({ target: { files: [new File([JSON.stringify({ format: HULL_SNAPSHOT_FORMAT, version: 1, snapshot })], 'snapshot.json')], value: '' } } as unknown as Event);
    expect(history.snapshots()).toHaveSize(2);
  });
  it('retains comparison identities through renaming, deletion and Undo in both results modes', async () => {
    const a = await history.capture('Before'), b = await history.capture('After');
    fixture.componentRef.setInput('analysis', 'snapshots');
    view.settings.beforeSnapshotId = a.id; view.settings.afterSnapshotId = b.id;
    view.settings.beforeGroupId = ids[0]; view.settings.afterGroupId = ids[0]; view.change(); fixture.detectChanges();
    history.rename(a.id, 'Renamed before'); fixture.detectChanges();
    expect(view.before!.name).toBe('Renamed before'); expect(view.settings.beforeSnapshotId).toBe(a.id);
    expect(view.difference!.available).toBeTrue();
    for (const mode of ['tables', 'visualizations']) {
      fixture.componentRef.setInput('displayMode', mode); fixture.detectChanges(); view.allowForeign = true;
      history.remove(a.id); fixture.detectChanges();
      expect(view.settings.beforeSnapshotId).toBe(a.id); expect(view.settings.beforeGroupId).toBe(ids[0]);
      expect(view.before).toBeUndefined(); expect(view.allowForeign).toBeFalse();
      expect(fixture.nativeElement.textContent).toContain('Unavailable saved snapshot');
      history.undoDelete(); fixture.detectChanges(); expect(view.before!.name).toBe('Renamed before'); expect(view.difference!.available).toBeTrue();
    }
    const restored = new AnalyticalHullHistoryService(hulls).snapshots();
    expect(restored.find(s => s.id === a.id)!.name).toBe('Renamed before');
  });
});
