import { sharedHullRecords } from './analytical-hulls-overlap.model';
import { AnalyticalHullGroup } from './analytical-hulls.model';

describe('Shared group record membership', () => {
  const group = (id: string, loadedIds: string[], includedIds = loadedIds) => ({ id, loadedIds, includedIds } as AnalyticalHullGroup);
  it('distinguishes included and loaded original records and intersects every group', () => {
    const groups = [group('one', ['A', 'B', 'C'], ['A', 'B']), group('two', ['B', 'C', 'D']), group('three', ['C', 'B', 'B'])];
    expect(sharedHullRecords(groups)).toEqual({ available: true, includedIds: ['B'], loadedIds: ['B', 'C'] });
    expect(groups[2].loadedIds).toEqual(['C', 'B', 'B']);
  });
  it('does not infer shared membership from boundaries or broaden unresolved comparisons', () => {
    expect(sharedHullRecords([group('one', ['A']), group('two', ['B'])])).toEqual({ available: true, includedIds: [], loadedIds: [] });
    expect(sharedHullRecords([group('one', ['A']), undefined]).available).toBeFalse();
    expect(sharedHullRecords([group('one', ['A']), group('one', ['A'])]).available).toBeFalse();
    expect(sharedHullRecords([]).available).toBeFalse();
  });
});
