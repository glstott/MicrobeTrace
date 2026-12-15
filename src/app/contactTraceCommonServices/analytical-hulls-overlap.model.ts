import type { AnalyticalHullGroup } from './analytical-hulls.model';
import type { HullResultRow } from './analytical-hulls-results.model';

export interface HullIntersectionRow extends HullResultRow {
  groupIds: string[];
  excludedGroupIds: string[];
  union: number;
}
export interface HullIntersectionResult {
  available: boolean;
  reason: string;
  groups: { id: string; label: string; count: number }[];
  pairs: HullIntersectionRow[];
  combinations: HullIntersectionRow[];
  unique: HullIntersectionRow[];
  population: number;
}
export const HULL_INTERSECTION_GROUP_LIMIT = 12;

/** Enumerate observed membership signatures, never all 2^N possible intersections. */
export function buildHullIntersections(groups: readonly (AnalyticalHullGroup | undefined)[], included: ReadonlySet<string>): HullIntersectionResult {
  const result: HullIntersectionResult = { available: false, reason: '', groups: [], pairs: [], combinations: [], unique: [], population: included.size };
  if (groups.some(group => !group)) { result.reason = 'Remove or replace unresolved comparison groups before analysing overlaps.'; return result; }
  const distinct = [...new Map(groups.map(group => [group!.id, group!])).values()];
  if (distinct.length < 2 || distinct.length > HULL_INTERSECTION_GROUP_LIMIT) {
    result.reason = 'Choose 2–' + HULL_INTERSECTION_GROUP_LIMIT + ' comparison groups in Groups to analyse overlaps. All chosen groups are used.'; return result;
  }
  const sets = distinct.map(group => new Set(group.includedIds.filter(id => included.has(id))));
  result.groups = distinct.map((group, index) => ({ id: group.id, label: group.label, count: sets[index].size }));
  const memberships = new Map<string, number[]>();
  sets.forEach((set, index) => set.forEach(id => { if (!memberships.has(id)) memberships.set(id, []); memberships.get(id)!.push(index); }));
  const signatures = new Map<string, { indices: number[]; ids: string[] }>();
  included.forEach(id => {
    const indices = memberships.get(id) || [], key = indices.join(',');
    if (!signatures.has(key)) signatures.set(key, { indices, ids: [] });
    signatures.get(key)!.ids.push(id);
  });
  const row = (indices: number[], ids: string[], exact: boolean, union = included.size): HullIntersectionRow => {
    const groupIds = indices.map(index => distinct[index].id);
    const excluded = exact ? distinct.filter(group => !groupIds.includes(group.id)).map(group => group.id) : [];
    const label = indices.length ? indices.map(index => distinct[index].label).join(' ∩ ') : 'None of the compared groups';
    return { id: JSON.stringify([exact, groupIds]), label, value: ids.length, total: included.size,
      groupIds, excludedGroupIds: excluded, union, affectedIds: [...ids].sort(),
      detail: exact ? 'In exactly these compared groups and no other compared group.' : 'Shared by this pair; may also belong to other compared groups.',
      exportValues: { intersection_id: JSON.stringify([exact, groupIds]), included_group_ids: JSON.stringify(groupIds), excluded_group_ids: JSON.stringify(excluded),
        intersection_type: exact ? 'exact combination' : 'pairwise inclusive', union_count: union,
        jaccard_percentage: !exact && union ? 100 * ids.length / union : null } };
  };
  result.combinations = [...signatures.values()].map(({ indices, ids }) => row(indices, ids, true))
    .sort((a, b) => b.value! - a.value! || a.id!.localeCompare(b.id!));
  result.unique = distinct.map((_, index) => row([index], signatures.get(String(index))?.ids || [], true));
  for (let i = 0; i < distinct.length; i++) for (let j = i; j < distinct.length; j++) {
    const smaller = sets[i].size <= sets[j].size ? sets[i] : sets[j], larger = smaller === sets[i] ? sets[j] : sets[i];
    const ids = [...smaller].filter(id => larger.has(id));
    result.pairs.push(row(i === j ? [i] : [i, j], ids, false, sets[i].size + sets[j].size - ids.length));
  }
  result.available = true;
  return result;
}

/** Exact original-record membership, independent of polygon geometry and counting unit. */
export function sharedHullRecords(groups: readonly (AnalyticalHullGroup | undefined)[]): {
  available: boolean; includedIds: string[]; loadedIds: string[];
} {
  if (groups.length < 2 || groups.some(group => !group)) return { available: false, includedIds: [], loadedIds: [] };
  groups = [...new Map(groups.map(group => [group!.id, group])).values()];
  if (groups.length < 2) return { available: false, includedIds: [], loadedIds: [] };
  const intersect = (field: 'includedIds' | 'loadedIds'): string[] => {
    const lists = groups.map(group => group![field]).sort((a, b) => a.length - b.length);
    let shared = new Set(lists[0]);
    for (const list of lists.slice(1)) {
      if (!shared.size) break;
      const members = new Set(list);
      shared = new Set([...shared].filter(id => members.has(id)));
    }
    return [...shared].sort();
  };
  return { available: true, includedIds: intersect('includedIds'), loadedIds: intersect('loadedIds') };
}
