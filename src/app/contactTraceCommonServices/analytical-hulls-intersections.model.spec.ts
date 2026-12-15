import { AnalyticalHullGroup } from './analytical-hulls.model';
import { buildHullIntersections } from './analytical-hulls-overlap.model';

describe('Pairwise and exact membership combinations', () => {
  const group = (id: string, ids: string[]): AnalyticalHullGroup => ({ id, label: id, source: 'cohort', field: '', loadedIds: ids,
    includedIds: ids, unresolvedIds: [], color: '' });
  const groups = () => [group('G', ['A', 'B', 'C', 'C']), group('H', ['B', 'C', 'D']), group('I', ['C', 'E'])];
  const included = new Set(['A', 'B', 'C', 'D', 'E', 'F']);
  it('distinguishes inclusive pairwise intersections from exclusive combinations', () => {
    const result = buildHullIntersections(groups(), included);
    const pair = result.pairs.find(row => row.groupIds.join() === 'G,H')!;
    expect(pair.affectedIds).toEqual(['B', 'C']); expect(pair.union).toBe(4); expect(pair.exportValues!.jaccard_percentage).toBe(50);
    expect(result.combinations.find(row => row.groupIds.join() === 'G,H')!.affectedIds).toEqual(['B']);
    expect(result.combinations.find(row => row.groupIds.length === 3)!.affectedIds).toEqual(['C']);
    expect(result.unique.map(row => row.affectedIds)).toEqual([['A'], ['D'], ['E']]);
  });
  it('includes records in no compared group and partitions all included originals once', () => {
    const result = buildHullIntersections(groups(), included);
    expect(result.combinations.find(row => !row.groupIds.length)!.affectedIds).toEqual(['F']);
    expect(result.combinations.reduce((total, row) => total + row.value!, 0)).toBe(6);
    expect(result.combinations.flatMap(row => row.affectedIds!).sort()).toEqual([...included]);
    expect(result.pairs).toHaveSize(6);
  });
  it('follows current inclusion and returns exact IDs without duplicates', () => {
    const result = buildHullIntersections(groups(), new Set(['C', 'D']));
    expect(result.groups.map(group => group.count)).toEqual([1, 2, 1]);
    expect(result.combinations.find(row => row.groupIds.length === 3)!.affectedIds).toEqual(['C']);
    expect(result.unique.map(row => row.value)).toEqual([0, 1, 0]);
  });
  it('never treats unresolved or excessive comparisons as empty intersections', () => {
    expect(buildHullIntersections([...groups(), undefined], included).available).toBeFalse();
    expect(buildHullIntersections(Array.from({ length: 13 }, (_, i) => group(String(i), [])), included).available).toBeFalse();
    expect(buildHullIntersections([groups()[0], groups()[0]], included).available).toBeFalse();
  });
  it('keeps zero counts and an undefined Jaccard share for empty groups', () => {
    const result = buildHullIntersections([group('G', []), group('H', [])], new Set());
    expect(result.available).toBeTrue(); expect(result.pairs.map(row => row.value)).toEqual([0, 0, 0]);
    expect(result.pairs[1].exportValues!.jaccard_percentage).toBeNull(); expect(result.combinations).toEqual([]);
  });
});
