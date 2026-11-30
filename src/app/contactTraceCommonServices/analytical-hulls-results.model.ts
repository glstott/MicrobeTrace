import { AnalyticalHullGroup, exactHullDate, HullAnalysisContext, HullStatus, HullSummary, normalizeHullCategory } from './analytical-hulls.model';
import type { HullOverviewMetrics } from './analytical-hulls-overview.model';

export interface HullResultRow {
  label: string;
  value: number | null;
  detail: string;
  id?: string;
  total?: number;
  lower?: number;
  upper?: number;
  affectedIds?: string[];
  status?: HullStatus;
  unit?: string;
  overview?: HullOverviewMetrics;
  pendingAssessments?: boolean;
}
export interface HullResultPlot {
  id: string;
  title: string;
  unit: string;
  kind: 'bar' | 'histogram' | 'percent' | 'table';
  rows: HullResultRow[];
  note: string;
  empty: string;
  configure?: string;
  action?: 'inspect' | 'select' | 'select-records';
  xLabel?: string;
}
export const hullResultNumber = (value: number) => Number(value.toPrecision(10)).toLocaleString('en-US', { maximumSignificantDigits: 10 });

/** Bound date buckets, including empty intervals, using UTC calendar boundaries. */
export function hullDateHistogram(values: readonly number[]): { rows: HullResultRow[]; interval: string } {
  if (!values.length) return { rows: [], interval: 'day' };
  let min = Infinity, max = -Infinity;
  values.forEach(value => { min = Math.min(min, value); max = Math.max(max, value); });
  const first = new Date(min), last = new Date(max);
  const days = (max - min) / 86400000;
  const months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth();
  const interval = days < 59 ? 'day' : days < 406 ? 'week' : months < 59 ? 'month' : 'year';
  const step = interval === 'year' ? Math.max(1, Math.ceil((last.getUTCFullYear() - first.getUTCFullYear() + 1) / 60)) : 1;
  const start = new Date(min); start.setUTCHours(0, 0, 0, 0);
  if (interval === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  if (interval === 'month') start.setUTCDate(1);
  if (interval === 'year') { start.setUTCMonth(0, 1); start.setUTCFullYear(Math.floor(start.getUTCFullYear() / step) * step); }
  const rows: HullResultRow[] = [];
  for (let lower = start.getTime(); lower <= max;) {
    const next = new Date(lower);
    if (interval === 'month') next.setUTCMonth(next.getUTCMonth() + 1);
    else if (interval === 'year') next.setUTCFullYear(next.getUTCFullYear() + step);
    else next.setUTCDate(next.getUTCDate() + (interval === 'week' ? 7 : 1));
    const upper = next.getTime(), iso = new Date(lower).toISOString();
    const label = interval === 'month' ? iso.slice(0, 7) : interval === 'year'
      ? String(new Date(lower).getUTCFullYear()) + (step > 1 ? '–' + (next.getUTCFullYear() - 1) : '') : iso.slice(0, 10);
    rows.push({ label, value: 0, lower, upper, detail: iso.slice(0, 10) + ' to ' + new Date(upper - 1).toISOString().slice(0, 10) });
    lower = upper;
  }
  values.forEach(value => { const row = rows.find(row => value >= row.lower! && value < row.upper!); if (row) row.value!++; });
  return { rows, interval: step > 1 ? step + ' years' : interval };
}

/** Histogram observed, deduplicated comparable pairs; never invent unknown distances. */
export function hullDistanceHistogram(values: readonly number[]): HullResultRow[] {
  if (!values.length) return [];
  let min = Infinity, max = -Infinity;
  values.forEach(value => { min = Math.min(min, value); max = Math.max(max, value); });
  if (min === max) return [{ label: hullResultNumber(min), value: values.length, lower: min, upper: max, detail: 'Distance = ' + hullResultNumber(min) }];
  const count = (max - min) / Math.min(12, Math.ceil(Math.sqrt(values.length))) > 0
    ? Math.min(12, Math.ceil(Math.sqrt(values.length))) : 1;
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
  nodes: ReadonlyMap<string, any>, summary: HullSummary, distances: readonly number[]): HullResultPlot[] {
  const config = context.config, metrics = summary.metrics;
  const dated = group.includedIds.flatMap(id => {
    const value = exactHullDate(nodes.get(id)?.[config.dateField]);
    return value ? [{ id, time: new Date(value).getTime() }] : [];
  });
  const histogram = hullDateHistogram(dated.map(record => record.time));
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
    { id: 'distances', title: 'Genetic distance distribution', unit: 'comparable pairs', kind: 'histogram', rows: hullDistanceHistogram(distances), xLabel: metrics.knownDistance.unit,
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
