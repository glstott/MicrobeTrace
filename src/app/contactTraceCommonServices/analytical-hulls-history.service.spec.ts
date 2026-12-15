import { AnalyticalHullHistoryService } from './analytical-hulls-history.service';
import { AnalyticalHullsService } from './analytical-hulls.service';
import { CommonStoreService } from './common-store.services';
import { compareHullHistoricalSnapshots, HULL_HISTORY_KEY, HULL_SNAPSHOT_FORMAT, validateHullHistoricalSnapshot } from './analytical-hulls-history.model';

describe('Frozen analytical snapshot history', () => {
  let hulls: AnalyticalHullsService, history: AnalyticalHullHistoryService, common: any, groupId: string;
  beforeEach(() => {
    const nodes = [{ id: 'A', location: 'X', date: '2026-01-01', amount: 0 }, { id: 'B', location: 'X', date: '2026-01-08', amount: 5 },
      { id: 'C', location: 'Y', date: '2026-01-15', amount: 10 }];
    common = { session: { data: { nodes, links: [], nodeFields: ['id', 'location', 'date', 'amount'] }, state: {}, style: { widgets: {} } }, temp: { style: {} },
      getVisibleNodes: () => common.session.data.nodes.filter(n => n.visible !== false), getVisibleLinksForCurrentTimeline: () => [],
      getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    hulls.state.config.dateField = 'date'; hulls.state.config.referenceDate = '2026-01-31'; hulls.state.config.locationField = 'location'; hulls.configure();
    groupId = hulls.localCohortGroupId(hulls.createLocalCohort('G', ['A', 'B'])); hulls.toggleCompare(groupId);
    history = new AnalyticalHullHistoryService(hulls);
  });
  afterEach(() => hulls.ngOnDestroy());
  it('cancels promptly while a provider is pending and does not commit a late result', async () => {
    let resolve!: (summary: any) => void;
    spyOn(hulls, 'resolvedSummary').and.returnValue(new Promise(done => { resolve = done; }));
    const controller = new AbortController(), pending = history.capture('Pending', '', controller.signal);
    controller.abort(); await expectAsync(pending).toBeRejectedWithError(/cancelled/);
    resolve(undefined); await Promise.resolve(); expect(history.snapshots()).toHaveSize(0);
  });
  it('freezes fields, memberships, summaries and context across edits, filters and session round trips', async () => {
    const before = await history.capture('Before', 'amount');
    common.session.data.nodes[0].location = 'changed'; common.session.data.nodes[0].amount = 99; common.session.data.nodes[0].visible = false;
    hulls.state.cohorts[0].nodeIds = ['B', 'C']; hulls.configure();
    const after = await history.capture('After', 'amount');
    expect(before.records.find(n => n.id === 'A')!.values.amount).toBe(0);
    expect(before.groups[0].summary.metrics.locations.value.counts).toEqual({ X: 2 });
    expect(before.groups[0].group.includedIds).toEqual(['A', 'B']);
    const delta = compareHullHistoricalSnapshots(before, after, groupId, groupId);
    expect(delta.membership.rows.map(r => r.affectedIds)).toEqual([['B'], ['C'], ['A']]);
    expect(delta.warnings.join(' ')).toContain('filters changed');
    expect(delta.summaries.find(r => r.id === 'locations')!.before).toContain('X: 2');
    const metadata = compareHullHistoricalSnapshots(before, after, groupId, groupId, false, 'amount');
    const median = metadata.summaries.find(row => row.label === 'amount · Median')!;
    expect(median.before).toBe('2.5'); expect(median.after).toBe('7.5'); expect(median.difference).toBe(5);
    expect(compareHullHistoricalSnapshots(before, after, groupId, groupId, false, 'not-captured').warnings.join(' ')).toContain('not captured');
    common.session = JSON.parse(JSON.stringify(common.session)); hulls.sync();
    const restored = new AnalyticalHullHistoryService(hulls).snapshots();
    expect(restored).toHaveSize(2); expect(restored[0]).toEqual(before); expect(restored[1]).toEqual(after);
  });
  it('withholds numeric deltas when definitions/configuration change and requires acknowledgement for foreign IDs', async () => {
    const before = await history.capture('Before'); hulls.state.config.unit = 'cases'; hulls.state.config.idFields.cases = 'location'; hulls.configure();
    const after = JSON.parse(JSON.stringify(await history.capture('After')));
    const delta = compareHullHistoricalSnapshots(before, after, groupId, groupId);
    expect(delta.summaries.find(r => r.id === 'size')!.difference).toBeNull();
    expect(delta.warnings.join(' ')).toContain('configuration changed');
    after.context.datasetId = 'foreign';
    expect(compareHullHistoricalSnapshots(before, after, groupId, groupId).available).toBeFalse();
    expect(compareHullHistoricalSnapshots(before, after, groupId, groupId, true).available).toBeTrue();
  });
  it('imports validated snapshots without overwriting conflicts and preserves unreadable saved history', async () => {
    const before = await history.capture('Before');
    const other = new AnalyticalHullHistoryService(hulls);
    expect(other.importSnapshot(JSON.parse(JSON.stringify(before)))).toEqual(before);
    expect(history.snapshots()).toHaveSize(1);
    expect(() => other.importSnapshot({ ...before, name: 'Conflict' })).toThrowError(/already has this ID/);
    expect(() => validateHullHistoricalSnapshot({ ...before, records: [] })).toThrowError(/historical record/);
    const damaged = { version: 99, snapshots: [before] }; common.session.state[HULL_HISTORY_KEY] = damaged;
    expect(() => history.snapshots()).toThrowError(/preserved/); expect(common.session.state[HULL_HISTORY_KEY]).toBe(damaged);
  });
  it('rejects omitted captured values atomically while accepting explicit missing observations', async () => {
    const before = await history.capture('Before', 'amount'), original = common.session.state[HULL_HISTORY_KEY];
    for (const field of before.context.fields) {
      const incomplete = JSON.parse(JSON.stringify(before)); incomplete.id = 'incomplete-' + field;
      delete incomplete.records[0].values[field];
      expect(() => history.importSnapshot(incomplete)).toThrowError(/captured field/);
      expect(common.session.state[HULL_HISTORY_KEY]).toBe(original);
    }
    const explicit = JSON.parse(JSON.stringify(before)); explicit.id = 'explicit-null'; explicit.records[0].values.location = null;
    expect(history.importSnapshot(explicit).records[0].values.location).toBeNull();
  });
  it('compares configuration and scope values independently of nested object key order', async () => {
    const before = JSON.parse(JSON.stringify(await history.capture('Before')));
    hulls.state.cohorts[0].nodeIds.push('C'); hulls.configure();
    const after = JSON.parse(JSON.stringify(await history.capture('After')));
    const reverseKeys = (value: any): any => Array.isArray(value) ? value.map(reverseKeys)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, value]) => [key, reverseKeys(value)])) : value;
    before.context.scope = { threshold: 2, filter: { field: 'location', operator: 'equals', value: 'X' }, layers: [['nodes', true]] };
    after.context.scope = reverseKeys(before.context.scope); after.context.config = reverseKeys(after.context.config);
    const original = JSON.stringify([before, after]);
    const result = compareHullHistoricalSnapshots(validateHullHistoricalSnapshot(before), validateHullHistoricalSnapshot(after), groupId, groupId);
    expect(result.summaries.find(row => row.id === 'size')!.difference).toBe(1);
    expect(result.warnings.join(' ')).not.toContain('configuration changed');
    expect(result.warnings.join(' ')).not.toContain('population or filters changed');
    expect(JSON.stringify([before, after])).toBe(original);
    after.context.config.lookbackDays++;
    expect(compareHullHistoricalSnapshots(before, after, groupId, groupId).summaries.find(row => row.id === 'size')!.difference).toBeNull();
  });
  it('aborts capture on changed analysis, cancelled work, unresolved groups and session replacement', async () => {
    const original = hulls.resolvedSummary.bind(hulls);
    spyOn(hulls, 'resolvedSummary').and.callFake(async id => { const summary = await original(id); common.session.data.nodes[0].date = '2020-01-01'; return summary; });
    await expectAsync(history.capture('Changed')).toBeRejectedWithError(/changed during capture/);
    expect(history.snapshots()).toHaveSize(0);
    const controller = new AbortController(); controller.abort();
    await expectAsync(history.capture('Cancelled', '', controller.signal)).toBeRejectedWithError(/cancelled/);
    hulls.state.compared.push('unresolved'); await expectAsync(history.capture('Missing')).toBeRejectedWithError(/resolved comparison groups/);
  });
  it('renames only the name, keeps captured evidence immutable, and measures actual UTF-8 storage', async () => {
    const before = await history.capture('Before', 'amount'), original = JSON.parse(JSON.stringify(before));
    const renamed = history.rename(before.id, '  Après 🧬  ');
    expect(renamed).toEqual({ ...original, name: 'Après 🧬' });
    expect(renamed.records).toBe(before.records); expect(renamed.context).toBe(before.context);
    expect(Object.isFrozen(renamed.records[0].values)).toBeTrue();
    expect(Object.isFrozen(common.session.state[HULL_HISTORY_KEY].snapshots)).toBeTrue();
    const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
    expect(history.usage().bytes).toBe(bytes(common.session.state[HULL_HISTORY_KEY]));
    expect(history.snapshotBytes(renamed)).toBe(bytes({ format: HULL_SNAPSHOT_FORMAT, version: 1, snapshot: renamed }));
    expect(() => history.rename(before.id, ' ')).toThrowError(/name/);
    expect(() => history.rename(before.id, 'x'.repeat(201))).toThrowError(/200/);
    expect(history.snapshots()[0]).toBe(renamed);
  });
  it('restores the last deletion at its original position without losing intervening captures', async () => {
    const a = await history.capture('A'), b = await history.capture('B'), c = await history.capture('C');
    history.remove(b.id); expect(history.deletedSnapshot()).toBe(b);
    const d = await history.capture('D'); history.undoDelete();
    expect(history.snapshots().map(s => s.id)).toEqual([a.id, b.id, c.id, d.id]);
    expect(history.deletedSnapshot()).toBeUndefined();
    history.remove(a.id); history.remove(c.id); history.undoDelete();
    expect(history.snapshots().map(s => s.id)).toEqual([b.id, c.id, d.id]);
    history.remove(d.id); expect(history.deletedSnapshot()).toBe(d);
    common.session = JSON.parse(JSON.stringify(common.session)); hulls.sync();
    expect(history.deletedSnapshot()).toBeUndefined(); expect(() => history.undoDelete()).toThrowError(/no snapshot deletion/);
    expect(history.snapshots().map(s => s.id)).toEqual([b.id, c.id]);
  });
  it('enforces the count limit atomically for captures, imports and Undo while allowing duplicate imports', async () => {
    history = new AnalyticalHullHistoryService(hulls, { maxBytes: 1000000, maxSnapshots: 2 });
    const a = await history.capture('A'), b = await history.capture('B'), full = common.session.state[HULL_HISTORY_KEY];
    await expectAsync(history.capture('C')).toBeRejectedWithError(/full/);
    expect(() => history.importSnapshot({ ...a, id: 'new' })).toThrowError(/full/);
    expect(history.importSnapshot(a)).toBe(a); expect(common.session.state[HULL_HISTORY_KEY]).toBe(full);
    history.remove(a.id); const c = await history.capture('C'), current = common.session.state[HULL_HISTORY_KEY];
    expect(() => history.undoDelete()).toThrowError(/full/); expect(common.session.state[HULL_HISTORY_KEY]).toBe(current);
    expect(history.deletedSnapshot()).toBe(a); expect(history.snapshots().map(s => s.id)).toEqual([b.id, c.id]);
  });
  it('enforces byte limits for capture, import, rename and Undo without discarding existing evidence', async () => {
    const a = await history.capture('A'), initialBytes = history.usage().bytes;
    history = new AnalyticalHullHistoryService(hulls, { maxBytes: initialBytes, maxSnapshots: 100 });
    const original = common.session.state[HULL_HISTORY_KEY];
    expect(() => history.rename(a.id, 'A longer name')).toThrowError(/full/);
    expect(() => history.importSnapshot({ ...a, id: 'another' })).toThrowError(/full/);
    await expectAsync(history.capture('B')).toBeRejectedWithError(/full/);
    expect(common.session.state[HULL_HISTORY_KEY]).toBe(original);
    const roomForPreflight = new AnalyticalHullHistoryService(hulls, { maxBytes: initialBytes + 1, maxSnapshots: 100 });
    await expectAsync(roomForPreflight.capture('B')).toBeRejectedWithError(/full/);
    expect(common.session.state[HULL_HISTORY_KEY]).toBe(original);
    history.remove(a.id); history.importSnapshot({ ...a, id: a.id.replace(/.$/, a.id.endsWith('a') ? 'b' : 'a') });
    const replacement = common.session.state[HULL_HISTORY_KEY];
    expect(() => history.undoDelete()).toThrowError(/full/); expect(history.deletedSnapshot()!.id).toBe(a.id);
    expect(common.session.state[HULL_HISTORY_KEY]).toBe(replacement);
  });
  it('preserves and manages legacy histories over the limit, including Undo to their previous size', async () => {
    const a = await history.capture('Long name'), b = await history.capture('B');
    history = new AnalyticalHullHistoryService(hulls, { maxBytes: history.usage().bytes - 2, maxSnapshots: 1 });
    expect(history.usage().overLimit).toBeTrue(); expect(history.snapshots()).toHaveSize(2);
    history.rename(a.id, 'A'); history.remove(b.id); history.undoDelete();
    expect(history.snapshots().map(s => s.name)).toEqual(['A', 'B']);
    expect(history.usage().overLimit).toBeTrue();
  });
  it('keeps a conflicting deleted snapshot recoverable and clears Undo on incoming history replacement', async () => {
    const a = await history.capture('A'); history.remove(a.id);
    const different = history.importSnapshot({ ...a, name: 'Different' });
    expect(() => history.undoDelete()).toThrowError(/different snapshot/);
    expect(history.snapshots()[0]).toBe(different); expect(history.deletedSnapshot()).toBe(a);
    common.session.state[HULL_HISTORY_KEY] = JSON.parse(JSON.stringify(common.session.state[HULL_HISTORY_KEY]));
    expect(history.deletedSnapshot()).toBeUndefined();
  });
});
