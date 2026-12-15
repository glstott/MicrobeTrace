import { AnalyticalHullGroup, HullAnalysisContext, hullKey, hullMissing, normalizeHullCategory } from './analytical-hulls.model';
import type { HullResultPlot, HullResultRow } from './analytical-hulls-results.model';

export type HullResultValueMode = 'counts' | 'percentages';
export type HullMetadataKind = 'auto' | 'categorical' | 'numeric';
export interface HullComparisonOptions {
  valueMode?: HullResultValueMode;
  metadataField?: string;
  metadataKind?: HullMetadataKind;
}

export const hullPlotIsPercentage = (plot: HullResultPlot): boolean =>
  plot.valueMode ? plot.valueMode === 'percentages' : plot.kind === 'percent';
export function hullPlotPercentage(row: HullResultRow): number | null {
  return row.value !== null && Number.isFinite(row.value) && Number.isFinite(row.total) && row.total! > 0
    ? 100 * row.value / row.total! : null;
}
export function hullPlotPercentageLabel(row: HullResultRow): string {
  const value = hullPlotPercentage(row);
  return value === null ? 'Unavailable' : value.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%';
}
export function hullPlotDisplayValue(plot: HullResultPlot, row: HullResultRow): number | null {
  return hullPlotIsPercentage(plot) ? hullPlotPercentage(row) : row.value;
}

/** A presentation choice: retain counts and exact denominators in every row and export. */
export function hullPlotWithValueMode(plot: HullResultPlot, mode: HullResultValueMode | undefined,
  denominator: number, denominatorLabel: string): HullResultPlot {
  if (!mode || plot.kind === 'box') return plot;
  return { ...plot, valueMode: mode, denominatorLabel, unit: plot.kind === 'percent' && mode === 'counts' ? 'missing records' : plot.unit,
    rows: plot.rows.map(row => ({ ...row, total: row.total ?? denominator })),
    note: plot.note + ' Percentages use ' + denominatorLabel + ' as the denominator; counts and denominators are retained in the table and CSV.' };
}

function numeric(value: unknown): number | undefined {
  if (hullMissing(value) || typeof value !== 'number' && typeof value !== 'string') return;
  if (typeof value === 'string' && !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return;
  const result = Number(value);
  return Number.isFinite(result) ? result : undefined;
}
function categories(value: unknown): string[] {
  return [...new Set((Array.isArray(value) ? value : [value]).flatMap(item => {
    if (item !== null && typeof item === 'object') return [];
    const category = normalizeHullCategory(item);
    return category === null ? [] : [category];
  }))];
}
export function hullMetadataKind(context: HullAnalysisContext, nodes: ReadonlyMap<string, any>,
  field: string, requested: HullMetadataKind = 'auto'): Exclude<HullMetadataKind, 'auto'> {
  if (requested !== 'auto') return requested;
  let present = false;
  for (const id of context.includedIds) {
    const value = nodes.get(id)?.[field];
    if (hullMissing(value)) continue;
    if (numeric(value) === undefined) return 'categorical';
    present = true;
  }
  return present ? 'numeric' : 'categorical';
}

/** Detect arbitrary metadata edits without changing scientific configuration or summary caches. */
export function hullMetadataSignature(context: HullAnalysisContext, nodes: ReadonlyMap<string, any>, field: string): string {
  return field ? hullKey([context.nodeFields?.includes(field), [...context.includedIds].map(id => {
    const value = nodes.get(id)?.[field];
    return [id, typeof value, typeof value === 'number' && !Number.isFinite(value) ? String(value) : value];
  })]) : '';
}

export function buildHullMetadataPlots(context: HullAnalysisContext, groups: readonly AnalyticalHullGroup[],
  nodes: ReadonlyMap<string, any>, options: HullComparisonOptions): HullResultPlot[] {
  const field = options.metadataField || '', kind = hullMetadataKind(context, nodes, field, options.metadataKind);
  const loaded = !!field && (context.nodeFields ? context.nodeFields.includes(field)
    : context.nodes.some(node => Object.prototype.hasOwnProperty.call(node, field)));
  const plots = groups.map(group => {
    const ids = [...new Set(group.includedIds)].filter(id => context.includedIds.has(id) && nodes.has(id));
    const plot: HullResultPlot = { id: 'metadata', title: field ? field + (kind === 'numeric' ? ' distribution' : ' composition') : 'Metadata comparison',
      kind: kind === 'numeric' ? 'box' : 'bar', unit: kind === 'numeric' ? field : 'original records', rows: [],
      categoryLabel: kind === 'numeric' ? 'Statistic' : 'Category', valueLabel: kind === 'numeric' ? 'Value' : 'Count',
      note: 'Field: ' + (field || 'not selected') + '. Uses included original records, independently of the summary counting unit. ',
      empty: !field ? 'Choose a metadata field above.' : !loaded ? 'The selected metadata field is not loaded. Choose another field.' : 'No included original records.' };
    if (!loaded || !ids.length) return plot;
    if (kind === 'numeric') {
      const values: number[] = []; let missing = 0, invalid = 0;
      ids.forEach(id => {
        const raw = nodes.get(id)[field], value = numeric(raw);
        if (hullMissing(raw)) missing++; else if (value === undefined) invalid++; else values.push(value);
      });
      values.sort((a, b) => a - b);
      plot.note += values.length + '/' + ids.length + ' usable numeric observations; ' + missing + ' missing; ' + invalid
        + ' nonnumeric or nonfinite. Values retain their original units; no conversion is applied. Quartiles use linear interpolation; whiskers show the minimum and maximum.';
      plot.empty = 'No usable numeric observations. ' + missing + ' missing; ' + invalid + ' nonnumeric or nonfinite.';
      if (values.length) {
        const quantile = (p: number) => {
          const index = (values.length - 1) * p, lower = Math.floor(index), fraction = index - lower;
          return fraction ? values[lower] * (1 - fraction) + values[Math.ceil(index)] * fraction : values[lower];
        };
        plot.rows = ['Minimum', 'Lower quartile (25%)', 'Median', 'Upper quartile (75%)', 'Maximum'].map((label, index) => ({
          label, value: quantile(index / 4), detail: values.length + '/' + ids.length + ' included original records have usable numeric values.' }));
      }
      return plot;
    }
    const members = new Map<string, string[]>(), missing: string[] = []; let multivalued = false;
    plot.action = 'select-records';
    ids.forEach(id => {
      const values = categories(nodes.get(id)[field]);
      if (!values.length) missing.push(id);
      if (values.length > 1) multivalued = true;
      values.forEach(value => { if (!members.has(value)) members.set(value, []); members.get(value)!.push(id); });
    });
    plot.rows = [...members].sort(([a], [b]) => a.localeCompare(b)).map(([label, affectedIds]) => ({
      id: 'category:' + label, label, value: affectedIds.length, total: ids.length, affectedIds, detail: 'Included original records with this category.' }));
    if (missing.length) plot.rows.push({ id: 'missing', label: 'Missing value', value: missing.length, total: ids.length,
      affectedIds: missing, detail: 'No usable scalar category.' });
    plot.note += (ids.length - missing.length) + '/' + ids.length + ' records have usable categories; ' + missing.length + ' missing. '
      + 'Each original counts once per distinct category. ' + (multivalued ? 'Multiple categories are nonexclusive, so percentages can sum above 100%.' : 'Missing values have a separate category.');
    return plot;
  });
  if (kind === 'categorical') {
    const union = new Map<string, HullResultRow>();
    plots.forEach(plot => plot.rows.forEach(row => union.set(row.id!, row)));
    const ordered = [...union].sort(([a], [b]) => a === 'missing' ? 1 : b === 'missing' ? -1 : a.localeCompare(b));
    plots.forEach(plot => {
      if (!plot.rows.length) return;
      const rows = new Map(plot.rows.map(row => [row.id!, row])), total = plot.rows[0].total;
      plot.rows = ordered.map(([id, row]) => rows.get(id) || { id, label: row.label, value: 0, total, detail: row.detail, affectedIds: [] });
    });
  }
  return plots.map(plot => hullPlotWithValueMode(plot, options.valueMode, 0, 'all included original records in this group'));
}
