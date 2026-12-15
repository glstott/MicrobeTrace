import type { AnalyticalHullGroup, HullAnalysisContext } from './analytical-hulls.model';
import { buildHullMetadataPlots, hullMetadataKind, HullMetadataKind, HullResultValueMode, hullPlotPercentage } from './analytical-hulls-comparison.model';
import type { HullResultPlot, HullResultRow } from './analytical-hulls-results.model';

export interface HullReferenceRow extends HullResultRow {
  referenceValue: number | null;
  referenceTotal: number;
  referenceIds: string[];
  difference: number | null;
}
export interface HullReferenceResult {
  available: boolean;
  reason: string;
  numeric: boolean;
  groupId: string;
  groupLabel: string;
  referenceLabel: string;
  groupIds: string[];
  referenceIds: string[];
  overlap: number;
  rows: HullReferenceRow[];
  plots: HullResultPlot[];
  plot: HullResultPlot;
}

/** Descriptive, scope-matched contrasts of original records; reference membership is never inferred from hull geometry. */
export function buildHullReference(context: HullAnalysisContext, nodes: ReadonlyMap<string, any>,
  group: AnalyticalHullGroup | undefined, reference: AnalyticalHullGroup | undefined | 'remaining',
  field: string, kind: HullMetadataKind, valueMode: HullResultValueMode = 'counts'): HullReferenceResult {
  const numeric = hullMetadataKind(context, nodes, field, kind) === 'numeric';
  const plot: HullResultPlot = { id: 'reference', title: 'Group versus reference population',
    kind: numeric ? 'box' : 'bar', rows: [], unit: numeric ? field : 'original records',
    note: '', empty: '', categoryLabel: numeric ? 'Statistic' : 'Category' };
  const result: HullReferenceResult = { available: false, reason: '', numeric, groupId: group?.id || '',
    groupLabel: group?.label || '', referenceLabel: reference === 'remaining' ? 'Remaining included records' : reference?.label || 'Unresolved reference',
    groupIds: [], referenceIds: [], overlap: 0, rows: [], plots: [], plot };
  const unavailable = (reason: string) => { result.reason = reason; plot.empty = reason; return result; };
  if (!group) return unavailable('Choose an available target group from the comparison groups.');
  if (!reference) return unavailable('The reference group is unresolved. Choose an available reference group.');
  if (reference !== 'remaining' && reference.id === group.id) return unavailable('Choose a reference group different from the target group.');
  const clean = (ids: Iterable<string>) => [...new Set(ids)].filter(id => context.includedIds.has(id) && nodes.has(id)).sort();
  result.groupIds = clean(group.includedIds);
  const members = new Set(result.groupIds);
  result.referenceIds = clean(reference === 'remaining' ? [...context.includedIds].filter(id => !members.has(id)) : reference.includedIds);
  result.overlap = result.referenceIds.filter(id => members.has(id)).length;
  const target = { ...group, includedIds: result.groupIds };
  const ref: AnalyticalHullGroup = { ...group, id: '__reference_population__', label: result.referenceLabel,
    loadedIds: result.referenceIds, includedIds: result.referenceIds, unresolvedIds: [] };
  const plots = buildHullMetadataPlots(context, [target, ref], nodes,
    { metadataField: field, metadataKind: kind, valueMode });
  result.plots = plots;
  if (!field || !plots.some(plot => plot.rows.length)) return unavailable(plots[0].empty);
  const keys = [...new Set(plots.flatMap(plot => plot.rows.map(row => numeric ? row.label : row.id!)))];
  const indexed = plots.map(plot => new Map(plot.rows.map(row => [numeric ? row.label : row.id!, row])));
  result.rows = keys.map(key => {
    const left = indexed[0].get(key), right = indexed[1].get(key);
    const value = left?.value ?? (numeric ? null : 0), referenceValue = right?.value ?? (numeric ? null : 0);
    const total = result.groupIds.length, referenceTotal = result.referenceIds.length;
    const share = hullPlotPercentage({ value, total } as HullResultRow);
    const referenceShare = hullPlotPercentage({ value: referenceValue, total: referenceTotal } as HullResultRow);
    const rawDifference = numeric ? value === null || referenceValue === null ? null : value - referenceValue
      : share === null || referenceShare === null ? null : share - referenceShare;
    const difference = rawDifference !== null && Number.isFinite(rawDifference) ? rawDifference : null;
    return { id: key, label: left?.label || right!.label, value, total: numeric ? undefined : total,
      referenceValue, referenceTotal, difference, affectedIds: left?.affectedIds || [], referenceIds: right?.affectedIds || [],
      detail: 'Group minus reference; ' + (numeric ? 'original numeric units.' : 'percentage points. Missing values are a separate category.'),
      exportValues: { target_group_id: group.id, reference_group_id: reference === 'remaining' ? '' : reference.id,
        reference_population: result.referenceLabel, group_count: numeric ? null : value, group_population: total,
        group_percentage: numeric ? null : share, reference_value: referenceValue, reference_population_size: referenceTotal,
        reference_percentage: numeric ? null : referenceShare, difference, difference_unit: numeric ? field : 'percentage points',
        reference_original_ids: JSON.stringify(right?.affectedIds || []) } };
  });
  plot.rows = result.rows;
  plot.note = 'Field: ' + field + '. ' + result.groupIds.length + ' target / ' + result.referenceIds.length + ' reference included original records. '
    + result.overlap + ' records occur in both populations. ' + plots.map((plot, index) => (index ? 'Reference: ' : 'Target: ') + plot.note).join(' ');
  result.available = true;
  return result;
}
