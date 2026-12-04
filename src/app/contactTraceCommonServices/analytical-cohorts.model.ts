import { HullCohort, validateHullCohorts, validateHullCohortDates } from './analytical-hulls.model';
import type { CohortDateDraft } from './analytical-date-cohorts.model';

export type CohortImportMode = 'merge' | 'replace';
export type CohortCreationMethod = '' | 'dates' | 'selection' | 'group' | 'empty' | 'import';
export interface CohortImportIssue { row?: number; message: string; }
export interface CohortImportResult { cohorts: HullCohort[]; issues: CohortImportIssue[]; }
export interface CohortChange {
  cohort: HullCohort;
  previousName?: string;
  action: 'add' | 'update' | 'unchanged' | 'remove';
  addedIds: string[];
  removedIds: string[];
  unresolvedIds: string[];
  matched: number;
}
export interface CohortImportPlan { cohorts: HullCohort[]; changes: CohortChange[]; }
/** Temporary editor state; never part of applied cohort definitions or session files. */
export interface CohortEditorDraft {
  original: HullCohort;
  name: string;
  memberText: string;
  memberFormat: 'lines' | 'json';
  originalMemberText: string;
  mergeSourceId: string;
  dates?: CohortDateDraft;
}

/** IDs are exact original references: never trim, change case, or match names. */
export function cohortMemberLines(text: string): string[] {
  return [...new Set(text.split(/\r\n|\n|\r/).filter(id => id.trim() !== ''))];
}
export function unionCohortMembers(...memberships: readonly string[][]): string[] {
  return [...new Set(memberships.flat())];
}

export function inspectCohortJson(value: unknown): CohortImportResult {
  const rows = Array.isArray(value) ? value : (value as any)?.cohorts;
  if (!Array.isArray(rows)) return { cohorts: [], issues: [{ message: 'Expected a cohort array or a cohorts collection.' }] };
  const issues: CohortImportIssue[] = [], seen = new Set<string>();
  rows.forEach((row, index) => {
    const issue = (message: string) => issues.push({ row: index + 1, message });
    if (typeof row?.id !== 'string' || !row.id.trim()) issue('Cohort ID must be a nonblank string.');
    else if (seen.has(row.id)) issue('Duplicate cohort ID: ' + row.id);
    else seen.add(row.id);
    if (typeof row?.name !== 'string' || !row.name.trim()) issue('Cohort name must be a nonblank string.');
    if (!Array.isArray(row?.nodeIds)) issue('nodeIds must be an array of original record IDs.');
    else row.nodeIds.forEach((id: unknown, member: number) => {
      if (!['string', 'number'].includes(typeof id) || String(id).trim() === '')
        issue('Member ' + (member + 1) + ' must be a nonblank original record ID.');
    });
    if (row?.dateCriteria !== undefined) {
      try { validateHullCohortDates(row.dateCriteria); }
      catch (error) { issue((error as Error).message); }
    }
  });
  return { cohorts: issues.length ? [] : validateHullCohorts(rows), issues };
}

export function inspectCohortCsv(rows: Record<string, unknown>[], fields: string[]): CohortImportResult {
  const issues: CohortImportIssue[] = [];
  ['cohort_id', 'cohort_name', 'member_id'].forEach(field => {
    if (!fields.includes(field)) issues.push({ row: 1, message: 'Missing CSV column: ' + field });
  });
  const groups = new Map<string, HullCohort>();
  rows.forEach((row, index) => {
    if (Object.values(row).every(value => value === null || value === undefined || String(value).trim() === '')) return;
    const values = ['cohort_id', 'cohort_name', 'member_id'].map(field => row[field]);
    const valid = values.map((value, column) => {
      if (!['string', 'number'].includes(typeof value) || !String(value).trim()) {
        issues.push({ row: index + 2, message: ['cohort_id', 'cohort_name', 'member_id'][column] + ' must be nonblank.' });
        return false;
      }
      return true;
    });
    if (valid.includes(false)) return;
    const [id, rawName, member] = values.map(String), name = rawName.trim();
    const group = groups.get(id) || { id, name, nodeIds: [] };
    if (group.name !== name) issues.push({ row: index + 2, message: 'Conflicting names for cohort ID: ' + id });
    group.nodeIds.push(member); groups.set(id, group);
  });
  if (!groups.size) issues.push({ message: 'No cohort memberships were found. Use JSON to represent empty cohorts.' });
  return { cohorts: issues.length ? [] : validateHullCohorts([...groups.values()]), issues };
}

/** Build the complete result before a single mutation is made. */
export function planCohortImport(current: readonly HullCohort[], incoming: readonly HullCohort[],
  mode: CohortImportMode, loadedIds: ReadonlySet<string>): CohortImportPlan {
  const validated = validateHullCohorts([...incoming]), before = new Map(current.map(cohort => [cohort.id, cohort]));
  const next = new Map<string, HullCohort>(mode === 'merge' ? current.map(cohort => [cohort.id, cohort]) : []);
  validated.forEach(cohort => next.set(cohort.id, cohort));
  const changes: CohortChange[] = validated.map(cohort => {
    const previous = before.get(cohort.id), previousIds = new Set(previous?.nodeIds || []), ids = new Set(cohort.nodeIds);
    const addedIds = cohort.nodeIds.filter(id => !previousIds.has(id));
    const removedIds = (previous?.nodeIds || []).filter(id => !ids.has(id));
    const unresolvedIds = cohort.nodeIds.filter(id => !loadedIds.has(id));
    return { cohort, previousName: previous?.name, action: !previous ? 'add'
      : previous.name !== cohort.name || addedIds.length || removedIds.length
        || JSON.stringify(previous.dateCriteria) !== JSON.stringify(cohort.dateCriteria) ? 'update' : 'unchanged',
      addedIds, removedIds, unresolvedIds, matched: cohort.nodeIds.length - unresolvedIds.length };
  });
  if (mode === 'replace') current.filter(cohort => !next.has(cohort.id)).forEach(cohort => changes.push({
    cohort, action: 'remove', addedIds: [], removedIds: [...cohort.nodeIds],
    unresolvedIds: cohort.nodeIds.filter(id => !loadedIds.has(id)),
    matched: cohort.nodeIds.filter(id => loadedIds.has(id)).length,
  }));
  return { cohorts: validateHullCohorts([...next.values()]), changes };
}
