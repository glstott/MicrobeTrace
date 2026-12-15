import { buildHullComparisonPlots, buildHullResultPlots, hullDateHistogram, hullDistanceHistogram } from './analytical-hulls-results.model';
import { buildAnalyticalHullGroups, computeHullSummary, defaultHullConfig, HullAnalysisContext, hullComparableDistances } from './analytical-hulls.model';

describe('Analytical Hulls result plots', () => {
  it('plots every recognized collection-date value using the same population as the summary', () => {
    const nodes = [{ id: 'A', group: 'G', 'Collection Date': '7/12/2021' },
      { id: 'B', group: 'G', 'Collection Date': '2021/07/13' },
      { id: 'C', group: 'G', 'Collection Date': '14 July 2021' },
      { id: 'D', group: 'G', 'Collection Date': '2021-07' }];
    const context: HullAnalysisContext = { nodes, links: [], includedIds: new Set(nodes.map(node => node.id)),
      config: { ...defaultHullConfig(), dateField: 'Collection Date' }, revision: 'dates', scope: {} };
    const group = buildAnalyticalHullGroups(context, 'group', [], 'test')[0], byId = new Map(nodes.map(node => [node.id, node]));
    const summary = computeHullSummary(context, group, byId, []);
    const plot = buildHullResultPlots(context, group, byId, summary, [])[0];
    expect(plot.rows.map(row => row.label)).toEqual(['2021-07-12', '2021-07-13', '2021-07-14']);
    expect(plot.rows.reduce((sum, row) => sum + row.value!, 0)).toBe(summary.metrics.dates.assessed);
    expect(plot.note).toContain('3/4 records have exact dates');
  });
  it('includes empty UTC date intervals and assigns boundary timestamps once', () => {
    const values = ['2026-01-01T00:00:00Z', '2026-01-03T23:00:00Z'].map(value => new Date(value).getTime());
    const result = hullDateHistogram(values);
    expect(result.interval).toBe('day'); expect(result.rows.map(row => row.value)).toEqual([1, 0, 1]);
    expect(result.rows[0].label).toBe('2026-01-01'); expect(result.rows[2].label).toBe('2026-01-03');
  });
  it('bounds long date spans without dropping records and preserves early calendar years', () => {
    const values = ['0001-01-01', '5000-06-01', '9999-12-31'].map(value => new Date(value + 'T00:00:00Z').getTime());
    const result = hullDateHistogram(values);
    expect(result.rows.length).toBeLessThanOrEqual(61);
    expect(result.rows.reduce((sum, row) => sum + row.value!, 0)).toBe(3);
    expect(result.rows[0].lower).toBeLessThanOrEqual(values[0]);
    expect(hullDateHistogram([]).rows).toEqual([]);
  });
  it('supports explicit UTC date grouping with complete coverage and bounded fine-grained spans', () => {
    const dates = ['2026-01-01', '2026-02-19'].map(value => Date.parse(value));
    expect(hullDateHistogram(dates, 'day').rows.length).toBe(50);
    expect(hullDateHistogram(dates, 'week').rows.length).toBe(8);
    expect(hullDateHistogram(dates, 'month').rows.map(row => row.value)).toEqual([1, 1]);
    expect(hullDateHistogram(dates, 'year').rows.map(row => row.value)).toEqual([2]);
    const long = hullDateHistogram([Date.parse('1900-01-01'), Date.parse('2026-01-01')], 'day');
    expect(long.rows.length).toBeLessThanOrEqual(367);
    expect(long.rows.reduce((sum, row) => sum + row.value!, 0)).toBe(2);
    expect(long.interval).toContain('days');
  });
  it('compares disjoint populations using identical time and distance bins without inventing unavailable observations', () => {
    const nodes = [{ id: 'A', group: 'G', date: '2026-01-01', site: 'X' },
      { id: 'B', group: 'H', date: '2026-02-19', site: 'Y' }, { id: 'C', group: 'I' }];
    const context: HullAnalysisContext = { nodes, links: [], includedIds: new Set(['A', 'B', 'C']),
      config: { ...defaultHullConfig(), dateField: 'date', locationField: 'site', distanceMetric: 'SNP' }, revision: 'compare', scope: {} };
    const byId = new Map(nodes.map(node => [node.id, node]));
    const entries = buildAnalyticalHullGroups(context, 'group', [], 'test').map((group, index) => ({ group,
      summary: computeHullSummary(context, group, byId, []), distances: index === 0 ? [0, 1] : index === 1 ? [8, 10] : [] }));
    const dates = buildHullComparisonPlots(context, entries, byId, 'dates', 'day');
    expect(dates[0].rows.length).toBe(50); expect(dates[1].rows.length).toBe(50);
    expect(dates[0].rows.map(row => [row.lower, row.upper])).toEqual(dates[1].rows.map(row => [row.lower, row.upper]));
    expect(dates[0].rows[0].value).toBe(1); expect(dates[1].rows[49].value).toBe(1);
    expect(dates[2].rows).toEqual([]); expect(dates[0].action).toBeUndefined();
    const distance = buildHullComparisonPlots(context, entries, byId, 'distances');
    expect(distance[0].rows.map(row => [row.lower, row.upper])).toEqual(distance[1].rows.map(row => [row.lower, row.upper]));
    expect(distance[0].rows.map(row => row.value)).toEqual([2, 0]);
    expect(distance[1].rows.map(row => row.value)).toEqual([0, 2]); expect(distance[2].rows).toEqual([]);
    const locations = buildHullComparisonPlots(context, entries, byId, 'locations');
    expect(locations[0].rows.map(row => row.label)).toEqual(locations[1].rows.map(row => row.label));
    expect(locations[0].rows.find(row => row.label === 'Y')!.value).toBe(0);
    expect(locations[1].rows.find(row => row.label === 'Y')!.value).toBe(1);
  });
  it('keeps valid zeros, handles constant distances, and includes the final boundary once', () => {
    expect(hullDistanceHistogram([0, 0])[0]).toEqual({ label: '0', value: 2, lower: 0, upper: 0, detail: 'Distance = 0' });
    const result = hullDistanceHistogram([0, 1, 2, 3, 4, 8]);
    expect(result.map(row => row.value)).toEqual([3, 2, 1]);
    expect(result[0].lower).toBe(0); expect(result[2].upper).toBe(8);
    expect(hullDistanceHistogram([])).toEqual([]);
  });
  it('uses the exact same records, missingness and comparable pairs as the summary', () => {
    const nodes = [
      { id: 'A', group: 'G', date: '2026-01-01', location: ['X', 'Y'], value: false },
      { id: 'B', group: 'G', date: '2026-01-02T23:30:00-02:00', location: 'X', value: 0 },
      { id: 'C', group: 'G', date: '2026-01', location: null, value: '' },
      { id: 'D', group: 'G', date: '2026-01-04', location: 'Z', value: '' },
    ];
    const links = [{ source: 'A', target: 'B', distance: 0, hasDistance: true },
      { source: 'B', target: 'A', distance: 0, hasDistance: true },
      { source: 'A', target: 'C', distance: 3, hasDistance: false },
      { source: 'B', target: 'C', distance: 5, hasDistance: true, distanceMetric: 'TN93' }];
    const config = { ...defaultHullConfig(), dateField: 'date', locationField: 'location', distanceMetric: 'SNP',
      missingFields: [{ field: 'value', kinds: [], missingTokens: [] }] };
    const context: HullAnalysisContext = { nodes, links, config, includedIds: new Set(['A', 'B', 'C']), revision: 'test', scope: {} };
    const group = buildAnalyticalHullGroups(context, 'group', [], 'test')[0], byId = new Map(nodes.map(node => [node.id, node]));
    const summary = computeHullSummary(context, group, byId, links), pairs = hullComparableDistances(nodes.slice(0, 3), links, config);
    const plots = buildHullResultPlots(context, group, byId, summary, pairs.values);
    expect(plots[0].rows.map(row => row.value)).toEqual([1, 0, 1]);
    expect(plots[0].rows.map(row => row.affectedIds)).toEqual([['A'], [], ['B']]);
    expect(plots[0].action).toBe('select-records');
    expect(plots[1].rows.map(row => [row.label, row.value])).toEqual([['X', 2], ['Y', 1], ['Missing location', 1]]);
    expect(plots[1].rows.map(row => row.affectedIds)).toEqual([['A', 'B'], ['A'], ['C']]);
    expect(plots[1].action).toBe('select-records');
    expect(plots[2].action).toBeUndefined(); expect(plots[2].rows[0].affectedIds).toBeUndefined();
    expect(plots[2].rows[0].value).toBe(1); expect(plots[2].note).toContain('1/3 possible pairs');
    expect(plots[3].rows[0]).toEqual({ label: 'value', value: 1, total: 3, detail: '1/3 missing', affectedIds: ['C'] });
    expect(summary.metrics.knownDistance.assessed).toBe(pairs.values.length);
    config.missingFields[0].kinds = ['absent'];
    const noPopulation = computeHullSummary(context, group, byId, links);
    expect(buildHullResultPlots(context, group, byId, noPopulation, pairs.values)[3].rows[0].value).toBeNull();
  });
  it('maps nonexclusive location categories once per record and keeps missing values separate from a literal label', () => {
    const nodes = [{ id: 'A', group: 'G', site: ['X', 'X', 'Y'] }, { id: 'B', group: 'G', site: 'Missing location' },
      { id: 'C', group: 'G', site: [null, {}, 'null'] }, { id: 'D', group: 'G', site: ['X', false, 0] },
      { id: 'excluded', group: 'G', site: 'X' }];
    const context: HullAnalysisContext = { nodes, links: [], includedIds: new Set(['A', 'B', 'C', 'D']),
      config: { ...defaultHullConfig(), locationField: 'site' }, revision: 'locations', scope: {} };
    const byId = new Map(nodes.map(node => [node.id, node])), group = buildAnalyticalHullGroups(context, 'group', [], 'test')[0];
    const summary = computeHullSummary(context, group, byId, []);
    const plot = buildHullResultPlots(context, group, byId, summary, []).find(plot => plot.id === 'locations')!;
    expect(plot.rows.find(row => row.label === 'X')!.affectedIds).toEqual(['A', 'D']);
    expect(plot.rows.filter(row => row.label === 'Missing location').map(row => row.affectedIds)).toEqual([['B'], ['C']]);
    expect(plot.rows.find(row => row.label === 'false')!.affectedIds).toEqual(['D']);
    expect(plot.rows.find(row => row.label === '0')!.affectedIds).toEqual(['D']);
    plot.rows.forEach(row => expect(row.affectedIds!.length).toBe(row.value));
    summary.metrics.locations.value.counts.X = 7;
    expect(buildHullResultPlots(context, group, byId, summary, []).find(plot => plot.id === 'locations')!
      .rows.find(row => row.label === 'X')!.affectedIds).toBeUndefined();
  });
});
