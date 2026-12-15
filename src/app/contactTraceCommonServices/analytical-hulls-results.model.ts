import { AnalyticalHullGroup, exactHullDate, HullAnalysisContext, HullStatus, HullSummary, normalizeHullCategory } from './analytical-hulls.model';
import type { HullOverviewMetrics } from './analytical-hulls-overview.model';
import { buildHullMetadataPlots, HullComparisonOptions, HullResultValueMode, hullPlotWithValueMode } from './analytical-hulls-comparison.model';

export interface HullResultRow {
  label: string;
  value: number | null;
  detail: string;
  id?: string;
  total?: number;
  lower?: number;
  upper?: number;
  affectedIds?: string[];
  /** Historical values remain valid even when their original records cannot currently be selected. */
  actionDisabled?: boolean;
  status?: HullStatus;
  unit?: string;
  overview?: HullOverviewMetrics;
  pendingAssessments?: boolean;
  /** Additional exact columns for reference and intersection exports. Core CSV columns remain protected. */
  exportValues?: Record<string, string | number | null>;
}
export interface HullResultPlot {
  id: string;
  title: string;
  unit: string;
  kind: 'bar' | 'histogram' | 'percent' | 'table' | 'box';
  rows: HullResultRow[];
  note: string;
  empty: string;
  configure?: string;
  action?: 'inspect' | 'select' | 'select-records';
  xLabel?: string;
  valueMode?: HullResultValueMode;
  denominatorLabel?: string;
  categoryLabel?: string;
  valueLabel?: string;
}
export const hullResultNumber = (value: number) => Number(value.toPrecision(10)).toLocaleString('en-US', { maximumSignificantDigits: 10 });
export type HullDateInterval = 'auto' | 'day' | 'week' | 'month' | 'year';
export interface HullResultPlotOptions {
  dateInterval?: HullDateInterval;
  dateDomain?: { min: number; max: number };
  distanceDomain?: { min: number; max: number; count: number };
}

/** Bound date buckets, including empty intervals, using UTC calendar boundaries. */
export function hullDateHistogram(values: readonly number[], requested: HullDateInterval = 'auto',
  domain?: { min: number; max: number }): { rows: HullResultRow[]; interval: string } {
  if (!values.length) return { rows: [], interval: 'day' };
  let min = Infinity, max = -Infinity;
  values.forEach(value => { min = Math.min(min, value); max = Math.max(max, value); });
  if (domain) { min = Math.min(min, domain.min); max = Math.max(max, domain.max); }
  const first = new Date(min), last = new Date(max);
  const days = (max - min) / 86400000;
  const months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth();
  const interval = requested === 'auto' ? (days < 59 ? 'day' : days < 406 ? 'week' : months < 59 ? 'month' : 'year') : requested;
  // Keep explicit fine-grained choices usable even across centuries. The note names the actual interval.
  const span = interval === 'year' ? last.getUTCFullYear() - first.getUTCFullYear() + 1
    : interval === 'month' ? months + 1 : interval === 'week' ? days / 7 + 1 : days + 1;
  const step = Math.max(1, Math.ceil(span / (requested === 'auto' ? 60 : 366)));
  const start = new Date(min); start.setUTCHours(0, 0, 0, 0);
  if (interval === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  if (interval === 'month') start.setUTCDate(1);
  if (interval === 'year') { start.setUTCMonth(0, 1); start.setUTCFullYear(Math.floor(start.getUTCFullYear() / step) * step); }
  const rows: HullResultRow[] = [];
  for (let lower = start.getTime(); lower <= max;) {
    const next = new Date(lower);
    if (interval === 'month') next.setUTCMonth(next.getUTCMonth() + step);
    else if (interval === 'year') next.setUTCFullYear(next.getUTCFullYear() + step);
    else next.setUTCDate(next.getUTCDate() + step * (interval === 'week' ? 7 : 1));
    const upper = next.getTime(), iso = new Date(lower).toISOString();
    const label = interval === 'month' ? iso.slice(0, 7) : interval === 'year'
      ? String(new Date(lower).getUTCFullYear()) + (step > 1 ? '–' + (next.getUTCFullYear() - 1) : '') : iso.slice(0, 10);
    rows.push({ label, value: 0, lower, upper, detail: iso.slice(0, 10) + ' to ' + new Date(upper - 1).toISOString().slice(0, 10) });
    lower = upper;
  }
  values.forEach(value => { const row = rows.find(row => value >= row.lower! && value < row.upper!); if (row) row.value!++; });
  return { rows, interval: step > 1 ? step + ' ' + interval + 's' : interval };
}

/** Histogram observed, deduplicated comparable pairs; never invent unknown distances. */
export function hullDistanceHistogram(values: readonly number[], domain?: HullResultPlotOptions['distanceDomain']): HullResultRow[] {
  if (!values.length) return [];
  let min = Infinity, max = -Infinity;
  values.forEach(value => { min = Math.min(min, value); max = Math.max(max, value); });
  if (domain) { min = Math.min(min, domain.min); max = Math.max(max, domain.max); }
  if (min === max) return [{ label: hullResultNumber(min), value: values.length, lower: min, upper: max, detail: 'Distance = ' + hullResultNumber(min) }];
  const count = Math.min(12, Math.ceil(Math.sqrt(domain?.count || values.length)));
  const width = (max - min) / count;
  const rows = Array.from({ length: count }, (_, index) => {
    const lower = min + width * index, upper = index === count - 1 ? max : min + width * (index + 1);
    return { label: hullResultNumber(lower) + '–' + hullResultNumber(upper), value: 0, lower, upper,
      detail: hullResultNumber(lower) + ' ≤ distance ' + (index === count - 1 ? '≤ ' : '< ') + hullResultNumber(upper) };
  });
  values.forEach(value => rows[Math.min(count - 1, Math.floor((value - min) / width))].value++);
  return rows;
}

export function buildHullResultPlots(context: HullAnalysisContext, group: AnalyticalHullGroup,
  nodes: ReadonlyMap<string, any>, summary: HullSummary, distances: readonly number[], options: HullResultPlotOptions = {}): HullResultPlot[] {
  const config = context.config, metrics = summary.metrics;
  const dated = group.includedIds.flatMap(id => {
    const value = exactHullDate(nodes.get(id)?.[config.dateField]);
    return value ? [{ id, time: new Date(value).getTime() }] : [];
  });
  const histogram = hullDateHistogram(dated.map(record => record.time), options.dateInterval, options.dateDomain);
  histogram.rows.forEach(row => row.affectedIds = dated.filter(record => record.time >= row.lower! && record.time < row.upper!).map(record => record.id));
  const locationIds = new Map<string, string[]>(), unknownLocationIds: string[] = [];
  group.includedIds.filter(id => nodes.has(id)).forEach(id => {
    const raw = nodes.get(id)[config.locationField];
    // Use the same normalization and nonexclusive membership rules as the summary.
    const values = new Set((Array.isArray(raw) ? raw : [raw])
      .map(value => typeof value === 'object' ? null : normalizeHullCategory(value)).filter(value => value !== null));
    if (!values.size) unknownLocationIds.push(id);
    values.forEach(value => {
      if (!locationIds.has(value!)) locationIds.set(value!, []);
      locationIds.get(value!)!.push(id);
    });
  });
  const locations = metrics.locations.value;
  const locationRows: HullResultRow[] = Object.entries(locations?.counts || {}).map(([label, value]) => ({
    label, value: Number(value), detail: 'Included original records',
    affectedIds: locationIds.get(label)?.length === Number(value) ? locationIds.get(label) : undefined,
  })).sort((a, b) => b.value! - a.value! || a.label.localeCompare(b.label));
  if (locations?.unknown) locationRows.push({ label: 'Missing location', value: locations.unknown, detail: 'No usable location value',
    affectedIds: unknownLocationIds.length === locations.unknown ? unknownLocationIds : undefined });
  return [
    { id: 'dates', title: 'Date distribution', unit: 'original records', kind: 'histogram', rows: histogram.rows, xLabel: 'Exact dates (UTC)',
      note: 'By ' + histogram.interval + ' · ' + dated.length + '/' + group.includedIds.length + ' records have exact dates. ' + (metrics.dates.reason || ''),
      empty: metrics.dates.reason || 'No exact dates are available.', configure: 'dates', action: 'select-records' },
    { id: 'locations', title: 'Location composition', unit: 'original records', kind: 'bar', rows: locationRows,
      note: 'Field: ' + (config.locationField || 'not configured') + (config.locationLevel ? ' · Level: ' + config.locationLevel : '')
        + '. Multiple locations per record are nonexclusive.', empty: metrics.locations.reason || 'No usable locations.', configure: 'geography', action: 'select-records' },
    { id: 'distances', title: 'Genetic distance distribution', unit: 'comparable pairs', kind: 'histogram', rows: hullDistanceHistogram(distances, options.distanceDomain), xLabel: metrics.knownDistance.unit,
      note: (metrics.knownDistance.assessed || 0) + '/' + (metrics.knownDistance.eligible || 0) + ' possible pairs assessed · '
        + metrics.knownDistance.unit + '. ' + (metrics.distance.reason || 'Complete pair coverage.')
        + ' Bins include their lower bound; the final bin also includes its upper bound.',
      empty: metrics.knownDistance.reason || 'No comparable distances.', configure: 'distance' },
    { id: 'missingness', title: 'Missingness by field', unit: 'missing / eligible records', kind: 'percent',
      rows: (metrics.missingness.value || []).map(rate => ({ label: rate.field, value: rate.eligible ? rate.missing : null,
        total: rate.eligible, detail: rate.missing + '/' + rate.eligible + ' missing', affectedIds: rate.affectedIds })),
      note: 'Each field uses its configured eligible record types and missing tokens. Zero and false are valid by default.',
      empty: metrics.missingness.reason || 'Choose fields to assess.', configure: 'missingness', action: 'select' },
    { id: 'growth', title: 'First-dated entities by window', unit: metrics.growthDated?.unit || config.unit, kind: 'bar',
      rows: metrics.growthDated?.breakdown || [], note: 'First known exact dates across all loaded observations. '
        + (metrics.growthDated?.assessed ?? 0) + '/' + (metrics.growthDated?.eligible ?? 0) + ' ' + config.unit + ' dated. '
        + (metrics.growthDated?.parameters?.unmappedRecords ? metrics.growthDated.parameters.unmappedRecords + ' included records unmapped. ' : '')
        + (metrics.growthDated?.parameters?.changePercent === null ? 'Percent change is unavailable when the previous window has zero entities.'
          : metrics.growthDated?.parameters?.changePercent !== undefined ? 'Change from previous window: '
            + Number(metrics.growthDated.parameters.changePercent.toFixed(2)) + '%.' : ''),
      empty: metrics.growthDated?.reason || 'Choose the date field, reference date and lookback window.',
      configure: 'shared', action: 'select-records' },
    { id: 'surveillance', title: 'Newly observed records', unit: 'original records', kind: 'bar',
      rows: metrics.growthObserved?.breakdown || [], note: 'Compared using exact original record IDs. ' + (metrics.growthObserved?.reason || ''),
      empty: metrics.growthObserved?.reason || 'Choose a surveillance baseline.', configure: 'shared', action: 'select-records' },
    { id: 'quality', title: 'Data quality checks', unit: 'assessment-specific findings', kind: 'table',
      rows: (metrics.qc?.breakdown || []).map(row => ({ ...row,
        detail: (row.status === 'not-assessed' ? 'Not assessed. ' : row.status === 'unavailable' ? 'Unavailable. ' : '')
          + (row.unit ? 'Unit: ' + row.unit + '. ' : '')
          + (row.eligible !== undefined ? (row.assessed ?? 0) + '/' + row.eligible + ' eligible inputs assessed. ' : '') + row.detail })),
      note: (metrics.qc?.definition || '') + ' ' + (metrics.qc?.reason || ''),
      empty: metrics.qc?.reason || 'Configure the inputs to assess.', configure: 'quality', action: 'select-records' },
  ];
}

/** Build small multiples from original observations, with common bins and category order. */
export function buildHullComparisonPlots(context: HullAnalysisContext,
  inputs: { group: AnalyticalHullGroup; summary: HullSummary; distances: readonly number[] }[],
  nodes: ReadonlyMap<string, any>, plotId: string, dateInterval: HullDateInterval = 'auto', comparison: HullComparisonOptions = {}): HullResultPlot[] {
  if (plotId === 'metadata') return buildHullMetadataPlots(context, inputs.map(input => input.group), nodes, comparison);
  let dateMin = Infinity, dateMax = -Infinity, distanceMin = Infinity, distanceMax = -Infinity, count = 0;
  inputs.forEach(({ group, distances }) => {
    if (plotId === 'dates') group.includedIds.forEach(id => {
      const date = exactHullDate(nodes.get(id)?.[context.config.dateField]);
      if (date) { const time = new Date(date).getTime(); dateMin = Math.min(dateMin, time); dateMax = Math.max(dateMax, time); }
    });
    if (plotId === 'distances') distances.forEach(value => {
      distanceMin = Math.min(distanceMin, value); distanceMax = Math.max(distanceMax, value); count++;
    });
  });
  const options: HullResultPlotOptions = { dateInterval,
    dateDomain: Number.isFinite(dateMin) ? { min: dateMin, max: dateMax } : undefined,
    distanceDomain: count ? { min: distanceMin, max: distanceMax, count } : undefined };
  const plots = inputs.map(({ group, summary, distances }) => ({
    ...buildHullResultPlots(context, group, nodes, summary, distances, options).find(plot => plot.id === plotId)!, action: undefined,
  }));
  if (plotId === 'locations') {
    // A literal "Missing location" category is different from the missing-value bucket.
    const key = (row: HullResultRow) => JSON.stringify([row.label, row.detail === 'No usable location value']);
    const categories = new Map<string, HullResultRow>();
    plots.forEach(plot => plot.rows.forEach(row => categories.set(key(row), row)));
    const ordered = [...categories.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label) || a[0].localeCompare(b[0]));
    plots.forEach(plot => {
      if (!plot.rows.length) return; // Missing configuration is unavailable, never a row of assessed zeros.
      const rows = new Map(plot.rows.map(row => [key(row), row]));
      plot.rows = ordered.map(([id, row]) => rows.get(id) || { label: row.label, detail: row.detail, value: 0 });
    });
  }
  return plots.map((plot, index) => {
    const { group, summary, distances } = inputs[index];
    const denominator = plotId === 'dates' ? plot.rows.reduce((sum, row) => sum + (row.value || 0), 0)
      : plotId === 'distances' ? distances.length : plotId === 'growth' ? summary.metrics.growthDated?.assessed || 0 : group.includedIds.length;
    const label = plotId === 'dates' ? 'included original records with exact dates' : plotId === 'distances' ? 'observed comparable pairs'
      : plotId === 'growth' ? 'included dated entities in the configured counting unit (including dates outside both windows)'
      : plotId === 'missingness' ? 'eligible original records for each field' : 'all included original records in this group';
    return hullPlotWithValueMode(plot, comparison.valueMode, denominator, label);
  });
}
