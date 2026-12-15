import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticalHullHistoryService } from '@app/contactTraceCommonServices/analytical-hulls-history.service';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { AnalyticalSnapshotLibraryComponent } from './analytical-snapshot-library.component';

describe('Analytical snapshot library', () => {
  let fixture: ComponentFixture<AnalyticalSnapshotLibraryComponent>, view: AnalyticalSnapshotLibraryComponent;
  let hulls: AnalyticalHullsService, history: AnalyticalHullHistoryService, common: any;
  beforeEach(async () => {
    common = { session: { data: { nodes: [{ id: 'A', date: '2026-01-01' }], links: [], nodeFields: ['id', 'date'] }, state: {}, style: { widgets: {} } }, temp: { style: {} },
      getVisibleNodes: () => common.session.data.nodes, getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    const id = hulls.localCohortGroupId(hulls.createLocalCohort('North cohort', ['A'])); hulls.toggleCompare(id);
    history = new AnalyticalHullHistoryService(hulls);
    const captured = await history.capture('Original');
    for (let i = 1; i <= 9; i++) history.importSnapshot({ ...captured, id: `library-${i}`, name: `Visit ${i}`, capturedAt: `2026-01-${String(i).padStart(2, '0')}T12:00:00.000Z` });
    TestBed.configureTestingModule({ imports: [AnalyticalSnapshotLibraryComponent], providers: [{ provide: AnalyticalHullsService, useValue: hulls }, { provide: AnalyticalHullHistoryService, useValue: history }] });
    fixture = TestBed.createComponent(AnalyticalSnapshotLibraryComponent); view = fixture.componentInstance; fixture.detectChanges();
    fixture.nativeElement.querySelector('details').open = true;
  });
  afterEach(() => { fixture.destroy(); hulls.ngOnDestroy(); });
  it('lists dates, counts and sizes with bounded pages and searches names, IDs and groups', () => {
    expect(fixture.nativeElement.querySelectorAll('[data-snapshot-id]')).toHaveSize(8);
    expect(fixture.nativeElement.textContent).toContain('Captured records');
    expect(fixture.nativeElement.querySelector('time').textContent).toContain('UTC');
    expect(fixture.nativeElement.querySelector('meter').value).toBe(history.usage().bytes);
    view.page = 1; fixture.detectChanges(); expect(fixture.nativeElement.querySelectorAll('[data-snapshot-id]')).toHaveSize(2);
    view.search = 'visit 9'; view.filter(true); expect(view.rows.map(r => r.snapshot.id)).toEqual(['library-9']); expect(view.page).toBe(0);
    view.search = 'LIBRARY-3'; view.filter(); expect(view.rows.map(r => r.snapshot.name)).toEqual(['Visit 3']);
    view.search = 'North cohort'; view.filter(); expect(view.filtered).toHaveSize(10);
    view.search = '2026-01-05'; view.filter(); expect(view.filtered).toHaveSize(1);
  });
  it('orders captures by their actual time when only one timestamp has fractional seconds', () => {
    const snapshot = history.snapshots()[0];
    history.importSnapshot({ ...snapshot, id: 'same-second-later', name: 'Later', capturedAt: '2026-02-01T12:00:00.001Z' });
    history.importSnapshot({ ...snapshot, id: 'same-second-earlier', name: 'Earlier', capturedAt: '2026-02-01T12:00:00Z' });
    view.search = 'same-second'; view.filter();
    expect(view.filtered.map(entry => entry.snapshot.id)).toEqual(['same-second-later', 'same-second-earlier']);
  });
  it('supports keyboard form submission, Cancel and Undo with sensible focus', async () => {
    const first = view.rows[0].snapshot;
    fixture.nativeElement.querySelector('[data-action="rename"]').click(); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[name="snapshotName"]');
    expect(document.activeElement).toBe(input);
    input.value = 'Renamed'; input.dispatchEvent(new Event('input')); await fixture.whenStable(); fixture.detectChanges();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true })); fixture.detectChanges();
    expect(history.snapshots().find(s => s.id === first.id)!.name).toBe('Renamed'); expect(view.editing).toBeUndefined();
    expect((document.activeElement as HTMLElement).textContent).toBe('Rename');
    view.startRename(view.rows[0].snapshot); view.newName = 'Discard'; view.cancelRename(); fixture.detectChanges();
    expect(history.snapshots().find(s => s.id === first.id)!.name).toBe('Renamed');
    view.remove(view.rows[0].snapshot); fixture.detectChanges(); expect(document.activeElement!.textContent).toBe('Undo deletion');
    expect(view.entries).toHaveSize(9); expect(fixture.nativeElement.textContent).toContain('Deleted snapshot JSON');
    view.undo(); fixture.detectChanges(); expect(view.entries).toHaveSize(10); expect(view.deleted).toBeUndefined();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-action="rename"]'));
    await fixture.whenStable();
  });
  [false, true].forEach(filtered => it('keeps focus on the collapsed library after Undo' + (filtered ? ' with a filter hiding the restored row' : ''), async () => {
    await fixture.whenStable();
    const snapshot = view.rows[0].snapshot, library: HTMLDetailsElement = fixture.nativeElement.querySelector('details.library');
    view.remove(snapshot); fixture.detectChanges();
    if (filtered) { view.search = 'Visit'; view.filter(true); fixture.detectChanges(); }
    const summary = library.querySelector('summary')!; summary.click(); fixture.detectChanges();
    expect(library.open).toBeFalse();
    const undo: HTMLButtonElement = fixture.nativeElement.querySelector('.undo-status button'); undo.focus(); undo.click(); fixture.detectChanges();
    expect(history.snapshots()).toContain(snapshot); expect(view.deleted).toBeUndefined();
    expect(library.open).toBeFalse(); expect(document.activeElement).toBe(summary);
    expect(summary.getClientRects().length).toBeGreaterThan(0);
    expect(view.search).toBe(filtered ? 'Visit' : '');
  }));
  it('focuses the visible search field when Undo restores a filtered-out row in an open library', async () => {
    await fixture.whenStable();
    const snapshot = view.rows[0].snapshot;
    view.remove(snapshot); fixture.detectChanges();
    view.search = 'Visit'; view.filter(true); fixture.detectChanges();
    view.undo(); fixture.detectChanges();
    expect(history.snapshots()).toContain(snapshot); expect(view.search).toBe('Visit');
    expect(fixture.nativeElement.querySelector('details.library').open).toBeTrue();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('input[type="search"]'));
  });
  it('keeps the current page and focuses search when Undo restores a row on another page', async () => {
    await fixture.whenStable();
    const snapshot = view.rows[0].snapshot;
    view.remove(snapshot); fixture.detectChanges(); view.page = 1; fixture.detectChanges();
    view.undo(); fixture.detectChanges();
    expect(history.snapshots()).toContain(snapshot); expect(view.page).toBe(1);
    expect(view.rows.some(entry => entry.snapshot.id === snapshot.id)).toBeFalse();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('input[type="search"]'));
  });
  it('blocks stale edits and busy actions and resets local state on session replacement', () => {
    const first = view.rows[0].snapshot; view.startRename(first); history.rename(first.id, 'Changed elsewhere');
    view.newName = 'Stale'; view.saveName(); expect(view.error).toContain('changed or is no longer available');
    expect(history.snapshots().find(s => s.id === first.id)!.name).toBe('Changed elsewhere');
    fixture.componentRef.setInput('disabled', true); fixture.detectChanges();
    const current = history.snapshots()[0]; view.remove(current); expect(history.snapshots()).toHaveSize(10);
    expect([...fixture.nativeElement.querySelectorAll('.snapshot button')].every((b: HTMLButtonElement) => b.disabled)).toBeTrue();
    view.search = 'Visit'; view.filter(); common.session = JSON.parse(JSON.stringify(common.session)); hulls.sync(); view.refresh();
    expect(view.search).toBe(''); expect(view.editing).toBeUndefined(); expect(view.error).toBe('');
  });
});
