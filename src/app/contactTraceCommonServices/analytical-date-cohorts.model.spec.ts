import { cohortDateChoices, cohortDateDraft, cohortRangeSelected, indexCohortDates, normalizeCohortRanges,
  previewCohortDates, toggleCohortDay, toggleCohortRange } from './analytical-date-cohorts.model';
import { normalizeHullState, validateHullCohortDates, validateHullCohorts } from './analytical-hulls.model';
import { inspectCohortJson, planCohortImport } from './analytical-cohorts.model';

describe('date cohort snapshots', () => {
  const criteria = () => validateHullCohortDates({ version: 1, policy: 'calendar-utc-v2', field: 'Collection Date', scope: 'loaded',
    ranges: [{ start: '2026-01-01', end: '2026-01-03' }, { start: '2026-01-05', end: '2026-01-05' }] });
  const nodes = new Map([
    [' A ', { 'Collection Date': '1/1/2026' }], ['B', { 'Collection Date': '2026-01-03T23:00:00-02:00' }],
    ['C', { 'Collection Date': 'Jan 5, 2026' }], ['D', { 'Collection Date': '' }],
    ['E', { 'Collection Date': '2026-02-30' }], ['F', { 'Collection Date': '2026-01-02 12:00' }],
    ['G', { 'Collection Date': '2026-01' }],
  ]);
  const included = new Set([' A ', 'B', 'D', 'E']);
  it('uses inclusive union membership, preserves IDs, and shares UTC/missing-date interpretation', () => {
    const draft = cohortDateDraft(criteria()), index = indexCohortDates(nodes, included, ['Collection Date'], draft.field);
    const preview = previewCohortDates(draft, index);
    expect(preview.error).toBe(''); expect(preview.ids).toEqual([' A ', 'C', 'F']);
    expect(preview.included).toBe(1); expect(preview.outside).toBe(2);
    expect(preview.missing).toBe(1); expect(preview.unreadable).toBe(2); expect(preview.assumedUtc).toBe(1);
    expect(index.dates.map(date => date.day)).toEqual(['2026-01-01', '2026-01-02', '2026-01-04', '2026-01-05']);
    expect(index.dates[0]).toEqual({ day: '2026-01-01', loaded: 1, included: 1 });
    const filtered = previewCohortDates({ ...draft, scope: 'included' }, index);
    expect(filtered.ids).toEqual([' A ']); expect(filtered.excludedByScope).toBe(2);
    expect(filtered.assumedUtc).toBe(0);
  });
  it('merges overlaps/adjacent days once and splits a range when an individual day is unchecked', () => {
    const ranges = normalizeCohortRanges([{ start: '2026-01-03', end: '2026-01-05' },
      { start: '2026-01-01', end: '2026-01-03' }, { start: '2026-01-06', end: '2026-01-06' }]);
    expect(ranges).toEqual([{ start: '2026-01-01', end: '2026-01-06' }]);
    const split = toggleCohortDay(ranges, '2026-01-03');
    expect(split).toEqual([{ start: '2026-01-01', end: '2026-01-02' }, { start: '2026-01-04', end: '2026-01-06' }]);
    expect(toggleCohortDay(split, '2026-01-03')).toEqual(ranges);
    expect(toggleCohortDay([{ start: '2024-02-28', end: '2024-03-01' }], '2024-02-29')).toEqual([
      { start: '2024-02-28', end: '2024-02-28' }, { start: '2024-03-01', end: '2024-03-01' }]);
  });
  it('blocks missing fields and unapplied range inputs without losing a saved selection', () => {
    const draft = cohortDateDraft(criteria()), index = indexCohortDates(nodes, included, ['Collection Date'], draft.field);
    expect(previewCohortDates({ ...draft, start: '2026-02-01' }, index).error).toContain('pending range');
    expect(previewCohortDates(draft, { ...index, available: false }).criteria).toBeUndefined();
  });
  it('groups calendar weeks Monday through Sunday across years with loaded and included counts', () => {
    const choices = cohortDateChoices([
      { day: '2026-01-05', loaded: 4, included: 2 }, { day: '2026-01-01', loaded: 2, included: 1 },
      { day: '2025-12-29', loaded: 1, included: 0 }, { day: '2026-01-04', loaded: 3, included: 1 },
    ], 'week');
    expect(choices.map(({ start, end, loaded, included }) => ({ start, end, loaded, included }))).toEqual([
      { start: '2025-12-29', end: '2026-01-04', loaded: 6, included: 2 },
      { start: '2026-01-05', end: '2026-01-11', loaded: 4, included: 2 },
    ]);
    expect(choices[0].search).toContain('2026-01-01');
  });
  it('selects full calendar months, including leap days and the end of the supported year range', () => {
    const choices = cohortDateChoices(['2024-02-02', '2024-02-29', '2026-12-31'].map(day => ({ day, loaded: 1, included: 1 })), 'month');
    expect(choices.map(({ start, end }) => ({ start, end }))).toEqual([
      { start: '2024-02-01', end: '2024-02-29' }, { start: '2026-12-01', end: '2026-12-31' },
    ]);
    expect(cohortDateChoices([{ day: '9999-12-31', loaded: 1, included: 0 }], 'week')[0].end).toBe('9999-12-31');
  });
  it('completes a partly selected period, then removes only that period from a larger range', () => {
    const week = { start: '2025-12-29', end: '2026-01-04' };
    const before = [{ start: '2026-01-01', end: '2026-01-31' }];
    expect(cohortRangeSelected(before, week)).toBeFalse();
    const selected = toggleCohortRange(before, week);
    expect(selected).toEqual([{ start: '2025-12-29', end: '2026-01-31' }]);
    expect(cohortRangeSelected(selected, week)).toBeTrue();
    expect(toggleCohortRange(selected, week)).toEqual([{ start: '2026-01-05', end: '2026-01-31' }]);
    expect(before).toEqual([{ start: '2026-01-01', end: '2026-01-31' }]);
  });
  it('round-trips date choices while keeping membership fixed, including empty snapshots', () => {
    const cohort = { id: 'dates', name: 'Dates', nodeIds: ['unresolved'], dateCriteria: criteria() };
    const restored = normalizeHullState(JSON.parse(JSON.stringify({ ...normalizeHullState(null), cohorts: [cohort] })));
    expect(restored.cohorts).toEqual([cohort]);
    expect(validateHullCohorts([{ ...cohort, nodeIds: [] }])[0].dateCriteria).toEqual(criteria());
    restored.cohorts[0].dateCriteria.ranges[0].start = '2026-01-02';
    expect(cohort.dateCriteria.ranges[0].start).toBe('2026-01-01');
  });
  it('rejects damaged recipes transactionally on import but recovers their saved IDs on session load', () => {
    const good = { id: 'good', name: 'Good', nodeIds: ['A'], dateCriteria: criteria() };
    const bad = { id: 'bad', name: 'Bad', nodeIds: ['unresolved'], dateCriteria: { ...criteria(), policy: 'unknown' } };
    const imported = inspectCohortJson([good, bad]);
    expect(imported.cohorts).toEqual([]); expect(imported.issues.length).toBe(1); expect(imported.issues[0].row).toBe(2);
    const restored = normalizeHullState({ ...normalizeHullState(null), cohorts: [good, bad] });
    expect(restored.cohorts[1]).toEqual({ id: 'bad', name: 'Bad', nodeIds: ['unresolved'] });
    expect(restored.recovery[0].issues.join(' ')).toContain('dateCriteria');
  });
  it('detects imports changing only date choices and rejects invalid inclusive bounds', () => {
    const before = { id: 'dates', name: 'Dates', nodeIds: ['A'], dateCriteria: criteria() };
    const after = { ...before, dateCriteria: { ...criteria(), field: 'Other Date' } };
    expect(planCohortImport([before], [after], 'merge', new Set(['A'])).changes[0].action).toBe('update');
    for (const range of [{ start: '2026-02-30', end: '2026-03-01' }, { start: '2026-01-05', end: '2026-01-01' },
      { start: '01/01/2026', end: '2026-01-02' }])
      expect(() => validateHullCohortDates({ ...criteria(), ranges: [range] })).toThrow();
  });
});
