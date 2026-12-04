import { cohortMemberLines, inspectCohortCsv, inspectCohortJson, planCohortImport, unionCohortMembers } from './analytical-cohorts.model';

describe('cohort management contracts', () => {
  it('preserves exact IDs, deduplicates membership, and accepts same names with different IDs', () => {
    const result = inspectCohortJson({ cohorts: [
      { id: 'one', name: 'Same', nodeIds: [' A ', 'A', 0, 'A'] },
      { id: 'two', name: 'Same', nodeIds: ['line\nbreak'] },
    ] });
    expect(result.issues).toEqual([]);
    expect(result.cohorts[0].nodeIds).toEqual([' A ', 'A', '0']);
    expect(result.cohorts[1].nodeIds).toEqual(['line\nbreak']);
    expect(cohortMemberLines(' A \r\nA\n\nA\n0')).toEqual([' A ', 'A', '0']);
  });
  it('collects issues across JSON definitions and commits none of the valid subset', () => {
    const result = inspectCohortJson([
      { id: 'one', name: 'Valid', nodeIds: ['A'] },
      { id: 'one', name: '', nodeIds: [null, {}] },
      { id: '', name: 42 },
    ]);
    expect(result.cohorts).toEqual([]);
    expect(result.issues.length).toBe(7);
    expect(result.issues.filter(issue => issue.row === 2).length).toBe(4);
    expect(result.issues.some(issue => issue.message.includes('Duplicate cohort ID'))).toBeTrue();
  });
  it('reports CSV row and header issues together without a partial import', () => {
    const result = inspectCohortCsv([
      { cohort_id: 'one', cohort_name: 'First', member_id: 'A' },
      { cohort_id: 'one', cohort_name: 'Conflict', member_id: 'B' },
      { cohort_id: '', cohort_name: '', member_id: '' },
      { cohort_id: 'two', cohort_name: '', member_id: 'C' },
    ], ['cohort_id', 'cohort_name']);
    expect(result.cohorts).toEqual([]);
    expect(result.issues.map(issue => issue.row)).toEqual([1, 3, 5]);
  });
  it('groups CSV memberships without normalizing original identifiers', () => {
    const result = inspectCohortCsv([
      { cohort_id: 'stable', cohort_name: 'First', member_id: ' A ' },
      { cohort_id: 'stable', cohort_name: 'First', member_id: 'A' },
      { cohort_id: 'stable', cohort_name: 'First', member_id: 'A' },
    ], ['cohort_id', 'cohort_name', 'member_id']);
    expect(result.issues).toEqual([]);
    expect(result.cohorts[0].nodeIds).toEqual([' A ', 'A']);
  });
  it('previews additions, ID-based updates, renames, unmatched members, and explicit removals', () => {
    const before = [{ id: 'one', name: 'Old', nodeIds: ['A', 'B'] }, { id: 'keep', name: 'Keep', nodeIds: ['C'] }];
    const incoming = [{ id: 'one', name: 'Renamed', nodeIds: ['B', 'unknown'] }, { id: 'new', name: 'Old', nodeIds: ['A'] }];
    const merge = planCohortImport(before, incoming, 'merge', new Set(['A', 'B', 'C']));
    expect(merge.cohorts.map(cohort => cohort.id)).toEqual(['one', 'keep', 'new']);
    expect(merge.changes[0]).toEqual({ cohort: incoming[0], previousName: 'Old', action: 'update',
      addedIds: ['unknown'], removedIds: ['A'], unresolvedIds: ['unknown'], matched: 1 });
    expect(merge.changes[1].action).toBe('add');
    const replace = planCohortImport(before, incoming, 'replace', new Set(['A', 'B', 'C']));
    expect(replace.changes.find(change => change.cohort.id === 'keep')!.action).toBe('remove');
    expect(before[0].name).toBe('Old'); expect(before[0].nodeIds).toEqual(['A', 'B']);
  });
  it('keeps reordered memberships unchanged and represents empty replacement explicitly', () => {
    const before = [{ id: 'one', name: 'One', nodeIds: ['A', 'B'] }];
    expect(planCohortImport(before, [{ ...before[0], nodeIds: ['B', 'A'] }], 'merge', new Set()).changes[0].action).toBe('unchanged');
    const empty = planCohortImport(before, [], 'replace', new Set());
    expect(empty.cohorts).toEqual([]); expect(empty.changes[0].removedIds).toEqual(['A', 'B']);
  });
  it('merges overlapping cohorts without changing sources or losing unresolved IDs', () => {
    const source = ['B', 'unknown'], target = ['A', 'B'];
    expect(unionCohortMembers(target, source)).toEqual(['A', 'B', 'unknown']);
    expect(source).toEqual(['B', 'unknown']); expect(target).toEqual(['A', 'B']);
  });
});
