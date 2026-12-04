import { HullCohortDateCriteria, HullCohortDateRange, hullMissing, parseExactHullDate,
  validateHullCohortDates } from './analytical-hulls.model';

export interface CohortDateDraft {
  field: string;
  scope: 'loaded' | 'included';
  ranges: HullCohortDateRange[];
  start: string;
  end: string;
}
export interface CohortDateBucket { day: string; loaded: number; included: number; }
export type CohortDateUnit = 'day' | 'week' | 'month';
export interface CohortDateChoice extends HullCohortDateRange {
  label: string;
  search: string;
  loaded: number;
  included: number;
}
export interface CohortDateIndex {
  field: string;
  available: boolean;
  records: { id: string; day: string | null; included: boolean; missing: boolean; assumedUtc: boolean }[];
  dates: CohortDateBucket[];
}
export interface CohortDatePreview {
  ids: string[];
  included: number;
  outside: number;
  excludedByScope: number;
  missing: number;
  unreadable: number;
  assumedUtc: number;
  error: string;
  criteria?: HullCohortDateCriteria;
}
export function cohortDateDraft(criteria?: HullCohortDateCriteria, field = ''): CohortDateDraft {
  return { field: criteria?.field ?? field, scope: criteria?.scope ?? 'loaded',
    ranges: criteria?.ranges.map(range => ({ ...range })) ?? [], start: '', end: '' };
}
export function cloneCohortDateDraft(draft: CohortDateDraft): CohortDateDraft {
  return { ...draft, ranges: draft.ranges.map(range => ({ ...range })) };
}
export function normalizeCohortRanges(ranges: HullCohortDateRange[]): HullCohortDateRange[] {
  return ranges.length ? validateHullCohortDates({ version: 1, policy: 'calendar-utc-v2', field: '_', scope: 'loaded', ranges }).ranges : [];
}
export function cohortDaySelected(ranges: HullCohortDateRange[], day: string): boolean {
  return cohortRangeSelected(ranges, { start: day, end: day });
}
export function cohortRangeSelected(ranges: HullCohortDateRange[], range: HullCohortDateRange): boolean {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1, selected = ranges[mid];
    if (range.start < selected.start) hi = mid - 1;
    else if (range.start > selected.end) lo = mid + 1;
    else return range.end <= selected.end;
  }
  return false;
}
export function toggleCohortDay(ranges: HullCohortDateRange[], day: string): HullCohortDateRange[] {
  return toggleCohortRange(ranges, { start: day, end: day });
}
export function toggleCohortRange(ranges: HullCohortDateRange[], choice: HullCohortDateRange): HullCohortDateRange[] {
  if (!cohortRangeSelected(ranges, choice)) return normalizeCohortRanges([...ranges, choice]);
  const adjacent = (day: string, offset: number) => new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
  return ranges.flatMap(range => choice.end < range.start || choice.start > range.end ? [{ ...range }] : [
    ...(range.start < choice.start ? [{ start: range.start, end: adjacent(choice.start, -1) }] : []),
    ...(range.end > choice.end ? [{ start: adjacent(choice.end, 1), end: range.end }] : []),
  ]);
}
/** Calendar periods use the same UTC calendar days as cohort membership. */
export function cohortDateChoices(dates: readonly CohortDateBucket[], unit: CohortDateUnit): CohortDateChoice[] {
  const choices = new Map<string, CohortDateChoice>();
  dates.forEach(date => {
    const start = new Date(date.day + 'T00:00:00Z'), end = new Date(start);
    if (unit === 'week') {
      start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
      end.setTime(start.getTime()); end.setUTCDate(end.getUTCDate() + 6);
    } else if (unit === 'month') {
      start.setUTCDate(1); end.setUTCMonth(end.getUTCMonth() + 1, 0);
    }
    const first = start.getUTCFullYear() < 0 ? '0000-01-01' : start.toISOString().slice(0, 10);
    const last = end.getUTCFullYear() > 9999 ? '9999-12-31' : end.toISOString().slice(0, 10);
    const label = unit === 'month' ? first.slice(0, 7) : unit === 'week' ? first + ' – ' + last : first;
    const choice = choices.get(first) || { start: first, end: last, label, search: label, loaded: 0, included: 0 };
    choice.loaded += date.loaded; choice.included += date.included;
    choice.search += ' ' + date.day;
    choices.set(first, choice);
  });
  return [...choices.values()].sort((a, b) => a.start.localeCompare(b.start));
}
/** Parse once per changed field/data input, rather than once per date choice. */
export function indexCohortDates(nodes: ReadonlyMap<string, any>, included: ReadonlySet<string>, fields: readonly string[], field: string): CohortDateIndex {
  if (!field || !fields.includes(field)) return { field, available: false, records: [], dates: [] };
  const buckets = new Map<string, CohortDateBucket>();
  const records = [...nodes].map(([id, node]) => {
    const parsed = parseExactHullDate(node[field]), day = parsed?.iso.slice(0, 10) ?? null;
    const inScope = included.has(id);
    if (day) {
      const bucket = buckets.get(day) || { day, loaded: 0, included: 0 };
      bucket.loaded++; if (inScope) bucket.included++;
      buckets.set(day, bucket);
    }
    return { id, day, included: inScope, missing: hullMissing(node[field]), assumedUtc: !!parsed?.assumedUtc };
  });
  return { field, available: fields.includes(field), records, dates: [...buckets.values()].sort((a, b) => a.day.localeCompare(b.day)) };
}
export function previewCohortDates(draft: CohortDateDraft, index: CohortDateIndex): CohortDatePreview {
  const preview: CohortDatePreview = { ids: [], included: 0, outside: 0, excludedByScope: 0, missing: 0, unreadable: 0, assumedUtc: 0, error: '' };
  try {
    if (!draft.field) throw new Error('Choose a date field.');
    if (!index.available || index.field !== draft.field) throw new Error('This date field is not loaded. Choose an available date field to update membership.');
    if (draft.start || draft.end) throw new Error('Add the pending range, or clear its dates before saving.');
    if (!draft.ranges.length) throw new Error('Choose an individual date or add a date range.');
    preview.criteria = validateHullCohortDates({ version: 1, policy: 'calendar-utc-v2', field: draft.field, scope: draft.scope, ranges: draft.ranges });
  } catch (error) { preview.error = (error as Error).message; }
  let ranges = preview.criteria?.ranges ?? [];
  if (!preview.criteria) {
    try { ranges = normalizeCohortRanges(draft.ranges); }
    catch { /* Keep malformed drafts reviewable without matching any records. */ }
  }
  index.records.forEach(record => {
    const inScope = draft.scope === 'loaded' || record.included;
    if (inScope) {
      if (record.missing) preview.missing++;
      else if (!record.day) preview.unreadable++;
      if (record.assumedUtc) preview.assumedUtc++;
    }
    if (!record.day || !cohortDaySelected(ranges, record.day)) return;
    if (!inScope) { preview.excludedByScope++; return; }
    preview.ids.push(record.id);
    if (record.included) preview.included++; else preview.outside++;
  });
  return preview;
}
export function suggestDateCohortName(draft: CohortDateDraft): string {
  if (!draft.field || !draft.ranges.length) return '';
  const ranges = normalizeCohortRanges(draft.ranges);
  const dates = ranges.length === 1 ? ranges[0].start === ranges[0].end ? ranges[0].start : ranges[0].start + '–' + ranges[0].end
    : ranges.length + ' date selections';
  return draft.field + ': ' + dates;
}
/** Navigation/search choices do not make an applied date recipe dirty. */
export function cohortDateDraftKey(draft: CohortDateDraft): string {
  return JSON.stringify([draft.field, draft.scope, draft.ranges, draft.start, draft.end]);
}
