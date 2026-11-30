import { HullMetric, HullStatus, HullSummary } from './analytical-hulls.model';

export const HULL_OVERVIEW_COLUMNS = [
  { key: 'size', label: 'Included size', note: '' },
  { key: 'growthDated', label: 'Dated growth', note: 'Current window' },
  { key: 'growthObserved', label: 'Newly observed', note: 'Since saved baseline' },
  { key: 'qc', label: 'QC findings', note: 'Checks with findings' },
] as const;
export type HullOverviewKey = typeof HULL_OVERVIEW_COLUMNS[number]['key'];
export type HullOverviewSort = 'name' | HullOverviewKey;
export type HullOverviewMetric = Pick<HullMetric, 'unit' | 'definition' | 'reason' | 'assessed' | 'eligible' | 'populationUnit'> & {
  value: number | null;
  status: HullStatus;
  comparison?: string;
};
export type HullOverviewMetrics = Record<HullOverviewKey, HullOverviewMetric>;

/** Retain scalar results rather than full memberships, QC breakdowns, or pair data. */
export function hullOverviewMetrics(summary: HullSummary): HullOverviewMetrics {
  return Object.fromEntries(HULL_OVERVIEW_COLUMNS.map(({ key }) => {
    const metric = summary.metrics[key];
    const value = metric && ['available', 'partial'].includes(metric.status)
      && typeof metric.value === 'number' && Number.isFinite(metric.value) ? metric.value : null;
    const notNumeric = metric && ['available', 'partial'].includes(metric.status) && value === null;
    const previous = metric?.parameters?.previous, change = metric?.parameters?.change;
    return [key, { value, status: notNumeric ? 'unavailable' : metric?.status || 'unavailable', unit: metric?.unit || '', definition: metric?.definition || '',
      reason: notNumeric ? 'No comparable numeric result was provided. ' + (metric.reason || '') : metric?.reason,
      assessed: metric?.assessed, eligible: metric?.eligible, populationUnit: metric?.populationUnit,
      comparison: key === 'growthDated' && value !== null && Number.isFinite(previous) && Number.isFinite(change)
        ? 'Previous ' + previous + ' · Change ' + (change > 0 ? '+' : '') + change : undefined }];
  })) as HullOverviewMetrics;
}

export function sortHullOverview(ids: readonly string[], sort: HullOverviewSort, direction: 'asc' | 'desc',
  label: (id: string) => string, metrics: ReadonlyMap<string, HullOverviewMetrics>): string[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const byName = (a: string, b: string) => collator.compare(label(a), label(b))
    || a.localeCompare(b);
  return [...ids].sort((a, b) => {
    if (sort === 'name') return (direction === 'asc' ? 1 : -1) * byName(a, b);
    const left = metrics.get(a)?.[sort].value ?? null, right = metrics.get(b)?.[sort].value ?? null;
    // An unknown result is never an assessed zero, including in ascending order.
    if (left === null || right === null) return left === right ? byName(a, b) : left === null ? 1 : -1;
    return (direction === 'asc' ? left - right : right - left) || byName(a, b);
  });
}
