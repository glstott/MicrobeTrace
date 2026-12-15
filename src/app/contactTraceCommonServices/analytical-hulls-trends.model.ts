import { AnalyticalHullGroup, HullAnalysisContext, hullEntityMapping, hullMissing, parseExactHullDate } from './analytical-hulls.model';
import { HullResultPlot, HullResultRow } from './analytical-hulls-results.model';
import { HullResultValueMode, hullPlotWithValueMode } from './analytical-hulls-comparison.model';

export interface HullTrendOptions { period: 'week' | 'month'; alignment: 'calendar' | 'relative'; periods: number; }
export const DEFAULT_HULL_TREND_OPTIONS: HullTrendOptions = { period: 'week', alignment: 'calendar', periods: 12 };
export function normalizeHullTrendOptions(value: Partial<HullTrendOptions> = {}): HullTrendOptions {
  return { period: value.period === 'month' ? 'month' : 'week', alignment: value.alignment === 'relative' ? 'relative' : 'calendar',
    periods: Number.isInteger(value.periods) && value.periods! >= 2 && value.periods! <= 60 ? value.periods! : 12 };
}
export interface HullTrendSeries { id: string; label: string; plot: HullResultPlot; eligible: number; dated: number; future: number; unmapped: number; }
const DAY = 86400000;
const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const midnight = (time: number) => { const d = new Date(time); d.setUTCHours(0, 0, 0, 0); return d.getTime(); };
function monthOffset(time: number, offset: number): number {
  const anchor = new Date(time), result = new Date(time);
  result.setUTCDate(1); result.setUTCMonth(result.getUTCMonth() + offset);
  const last = new Date(result.getTime()); last.setUTCMonth(last.getUTCMonth() + 1); last.setUTCDate(0);
  result.setUTCDate(Math.min(anchor.getUTCDate(), last.getUTCDate())); return result.getTime();
}

/** First dates always use all loaded observations, even when filters hide earlier observations. */
export function buildHullGrowthTrends(context: HullAnalysisContext, groups: readonly (AnalyticalHullGroup | undefined)[],
  nodes: ReadonlyMap<string, any>, raw: HullTrendOptions, mode: HullResultValueMode): HullTrendSeries[] {
  const options = normalizeHullTrendOptions(raw), config = context.config;
  const mapping = hullEntityMapping([...nodes.keys()], nodes, config);
  const first = new Map<string, number>(); let invalid = 0, missing = 0, assumed = 0;
  const fieldLoaded = !!config.dateField && (context.nodeFields?.includes(config.dateField) || [...nodes.values()].some(n => Object.prototype.hasOwnProperty.call(n, config.dateField)));
  mapping.identities.forEach((entity, id) => {
    const value = nodes.get(id)?.[config.dateField], parsed = parseExactHullDate(value);
    if (!parsed) { if (hullMissing(value)) missing++; else invalid++; return; }
    if (parsed.assumedUtc) assumed++;
    first.set(entity, Math.min(first.get(entity) ?? Infinity, parsed.time));
  });
  const reference = parseExactHullDate(config.referenceDate), cutoff = reference ? midnight(reference.time) + DAY : NaN;
  let calendarStart = reference ? midnight(reference.time) : NaN;
  if (options.period === 'week') calendarStart -= ((new Date(calendarStart).getUTCDay() + 6) % 7) * DAY;
  else if (reference) { const d = new Date(calendarStart); d.setUTCDate(1); calendarStart = d.getTime(); }
  const offset = (start: number, n: number) => options.period === 'week' ? start + n * 7 * DAY : monthOffset(start, n);
  return groups.map((group, groupIndex) => {
    const members = [...new Set(group?.includedIds || [])].filter(id => nodes.has(id));
    const entities = new Set(members.map(id => mapping.identities.get(id)).filter((id): id is string => id !== undefined));
    const dated = [...entities].filter(id => first.has(id)), observed = dated.filter(id => first.get(id)! < cutoff);
    const future = dated.length - observed.length, unmapped = members.filter(id => !mapping.identities.has(id)).length;
    const reason = !group ? 'Unresolved comparison group. Choose a replacement in Groups.'
      : !fieldLoaded ? 'Choose a loaded date field in Configuration.' : !reference ? 'Choose an explicit growth reference date in Configuration.'
      : !entities.size ? 'No included records have a verified counting-unit identity.'
      : !observed.length ? 'No included entities have an exact first observation on or before the reference date.' : '';
    const anchor = observed.length ? midnight(observed.reduce((min, id) => Math.min(min, first.get(id)!), Infinity)) : NaN;
    const start = options.alignment === 'calendar' ? offset(calendarStart, 1 - options.periods) : anchor;
    let cumulative = 0, previous: number | null = null;
    const rows: HullResultRow[] = reason ? [] : Array.from({ length: options.periods }, (_, index) => {
      const lower = offset(start, index), upper = offset(start, index + 1), end = Math.min(upper, cutoff);
      const assessed = lower < cutoff;
      const matching = new Set(observed.filter(id => first.get(id)! >= lower && first.get(id)! < end));
      const value = assessed ? matching.size : null;
      if (value !== null) cumulative += value;
      const change = value !== null && previous !== null ? value - previous : null;
      const changePercent = change !== null && previous! > 0 ? 100 * change / previous! : null;
      const affectedIds = members.filter(id => matching.has(mapping.identities.get(id)!));
      const label = options.alignment === 'calendar' ? day(lower) : (options.period === 'week' ? 'Week ' : 'Month ') + (index + 1);
      const detail = !assessed ? 'This period is after the reference date; it is not an observed zero.'
        : day(lower) + '–' + day(end - 1) + (upper > cutoff ? ' (partial period)' : '') + '. Cumulative in displayed periods: ' + cumulative
          + '. Change from preceding displayed period: ' + (change === null ? 'unavailable' : change)
          + (changePercent === null ? '; percent change unavailable (no prior nonzero count).' : ' (' + Number(changePercent.toFixed(2)) + '%).');
      previous = value;
      return { id: String(index), label, value, total: observed.length, affectedIds, detail,
        exportValues: { period_start: new Date(lower).toISOString(), period_end_exclusive: new Date(end > lower ? end : upper).toISOString(),
          period_assessed: assessed ? 'yes' : 'no', partial_period: assessed && upper > cutoff ? 'yes' : 'no',
          cumulative_in_displayed_periods: assessed ? cumulative : null, change_from_previous: change, change_percent: changePercent } };
    });
    const plot: HullResultPlot = hullPlotWithValueMode({ id: 'growth-trend', title: 'First-observation growth · ' + (group?.label || 'Unresolved group'),
      kind: 'bar', unit: config.unit, rows, categoryLabel: options.period === 'week' ? 'Week' : 'Month', action: 'select-records', empty: reason,
      note: 'First known exact dates across all loaded observations; each included ' + config.unit + ' identity counts once. '
        + observed.length + '/' + entities.size + ' entities dated on or before ' + (config.referenceDate || 'the reference date') + '; '
        + future + ' dated later; ' + unmapped + ' included originals unmapped. '
        + (entities.size - dated.length) + ' entities have no exact date. Loaded mapping observations: ' + missing + ' missing, ' + invalid
        + ' uninterpreted dates, ' + assumed + ' timestamps using assumed UTC. '
        + (options.alignment === 'calendar' ? 'UTC calendar weeks start Monday; calendar months start on day 1. ' : 'Periods start at each group’s first known observation; monthly anniversaries clamp to the last day when needed. ')
        + 'The reference date is inclusive. Future periods are unavailable; the current period may be partial. Earlier observations loaded later can move first dates earlier.' },
      mode, observed.length, 'all included entities with exact first dates on or before the reference date, including dates outside the displayed periods');
    return { id: group?.id || 'unresolved-' + groupIndex, label: group?.label || 'Unresolved group', plot, eligible: entities.size, dated: observed.length, future, unmapped };
  });
}
