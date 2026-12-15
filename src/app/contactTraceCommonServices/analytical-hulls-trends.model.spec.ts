import { buildHullGrowthTrends, normalizeHullTrendOptions } from './analytical-hulls-trends.model';
import { AnalyticalHullGroup, defaultHullConfig, HullAnalysisContext } from './analytical-hulls.model';

describe('Multi-period first-observation growth', () => {
  let context: HullAnalysisContext, nodes: Map<string, any>, group: AnalyticalHullGroup;
  beforeEach(() => {
    const records = [{ id: 'early', case: 'one', date: '2026-01-01' }, { id: 'A', case: 'one', date: '2026-01-19' },
      { id: 'B', case: 'two', date: '2026-01-20' }, { id: 'C', case: 'three', date: '2026-01-27' },
      { id: 'D', case: 'four', date: '2026-03-01' }, { id: 'bad', date: '2026-01' }];
    nodes = new Map(records.map(n => [n.id, n]));
    context = { revision: 'test', nodes: records, links: [], includedIds: new Set(['A', 'B', 'C', 'D', 'bad']), scope: {},
      config: { ...defaultHullConfig(), unit: 'cases', idFields: { cases: 'case' }, dateField: 'date', referenceDate: '2026-01-28' } };
    group = { id: 'G', label: 'G', source: 'cohort', field: '', color: 'blue', loadedIds: [...nodes.keys()], includedIds: [...context.includedIds], unresolvedIds: [] };
  });
  it('uses hidden earlier observations, Monday boundaries, empty periods and an inclusive reference date', () => {
    const series = buildHullGrowthTrends(context, [group], nodes, { period: 'week', alignment: 'calendar', periods: 5 }, 'percentages')[0];
    expect(series.plot.rows.map(r => r.label)).toEqual(['2025-12-29', '2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
    expect(series.plot.rows.map(r => r.value)).toEqual([1, 0, 0, 1, 1]);
    expect(series.plot.rows[0].affectedIds).toEqual(['A']);
    expect(series.plot.rows[4].affectedIds).toEqual(['C']);
    expect(series.plot.rows.every(r => r.total === 3)).toBeTrue();
    expect(series.future).toBe(1); expect(series.unmapped).toBe(1);
    expect(series.plot.rows[4].detail).toContain('partial period');
    expect(series.plot.rows[3].exportValues!.change_percent).toBeNull();
  });
  it('aligns independently from each group first observation and keeps future periods unavailable', () => {
    const other = { ...group, id: 'H', label: 'H', includedIds: ['B', 'C'] };
    const [a, b] = buildHullGrowthTrends(context, [group, other], nodes, { period: 'week', alignment: 'relative', periods: 5 }, 'counts');
    expect(a.plot.rows.map(r => r.value)).toEqual([1, 0, 1, 1, null]);
    expect(b.plot.rows.map(r => r.value)).toEqual([1, 1, null, null, null]);
    expect(b.plot.rows[0].label).toBe('Week 1'); expect(b.plot.rows[2].detail).toContain('not an observed zero');
  });
  it('clamps monthly anniversaries from January 31 without accumulating drift', () => {
    context.config.unit = 'records'; context.config.referenceDate = '2026-04-30';
    nodes.set('A', { id: 'A', date: '2026-01-31' }); nodes.set('B', { id: 'B', date: '2026-02-28' }); nodes.set('C', { id: 'C', date: '2026-03-31' });
    group.includedIds = ['A', 'B', 'C'];
    const rows = buildHullGrowthTrends(context, [group], nodes, { period: 'month', alignment: 'relative', periods: 4 }, 'counts')[0].plot.rows;
    expect(rows.map(r => String(r.exportValues!.period_start).slice(0, 10))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(rows.map(r => r.value)).toEqual([1, 1, 1, 0]);
  });
  it('uses UTC timestamp offsets and handles missing configuration and unresolved groups explicitly', () => {
    context.config.unit = 'records'; context.config.referenceDate = '2026-01-28'; group.includedIds = ['A'];
    nodes.set('A', { id: 'A', date: '2026-01-29T01:00:00+02:00' });
    expect(buildHullGrowthTrends(context, [group], nodes, { period: 'week', alignment: 'calendar', periods: 2 }, 'counts')[0].plot.rows[1].value).toBe(1);
    context.config.referenceDate = '';
    expect(buildHullGrowthTrends(context, [group, undefined], nodes, { period: 'month', alignment: 'calendar', periods: 2 }, 'counts').every(s => !s.plot.rows.length)).toBeTrue();
    expect(normalizeHullTrendOptions({ periods: 100000 })).toEqual({ period: 'week', alignment: 'calendar', periods: 12 });
  });
});
