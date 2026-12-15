import { buildAnalyticalHullGroups, computeHullSummary, defaultHullConfig, HullAnalysisContext } from './analytical-hulls.model';
import { buildHullComparisonPlots } from './analytical-hulls-results.model';
import { buildHullMetadataPlots, hullMetadataKind, hullMetadataSignature, hullPlotDisplayValue, hullPlotPercentage } from './analytical-hulls-comparison.model';

describe('Analytical Groups metadata and percentage comparisons', () => {
  function setup(nodes: any[], included = nodes.map(node => node.id)) {
    const context: HullAnalysisContext = { nodes, links: [], includedIds: new Set(included), revision: 'original', scope: {},
      config: { ...defaultHullConfig(), dateField: 'date', locationField: 'site' }, nodeFields: ['id', 'group', 'field', 'date', 'site'] };
    const byId = new Map(nodes.map(node => [node.id, node]));
    const groups = buildAnalyticalHullGroups(context, 'group', [], 'test');
    return { context, byId, groups };
  }
  it('normalizes unequal group sizes while retaining exact counts, denominators and original IDs', () => {
    const { context, byId, groups } = setup([{ id: 'A', group: 'G', field: 'X' }, { id: 'B', group: 'G', field: 'Y' },
      ...Array.from({ length: 4 }, (_, i) => ({ id: 'H' + i, group: 'H', field: i ? 'Y' : 'X' }))]);
    const plots = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field', valueMode: 'percentages' });
    const rows = plots.map(plot => plot.rows.find(row => row.label === 'X')!);
    expect(rows.map(row => row.value)).toEqual([1, 1]); expect(rows.map(row => row.total)).toEqual([2, 4]);
    expect(rows.map(hullPlotPercentage)).toEqual([50, 25]); expect(rows[0].affectedIds).toEqual(['A']);
    expect(hullPlotDisplayValue(plots[0], rows[0])).toBe(50);
    const counts = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field', valueMode: 'counts' });
    expect(hullPlotDisplayValue(counts[0], counts[0].rows[0])).toBe(1);
  });
  it('deduplicates multivalued categories and separates literal missing labels, false, zero and missing values', () => {
    const { context, byId, groups } = setup([{ id: 'A', group: 'G', field: ['X', 'X', 'Y'] },
      { id: 'B', group: 'G', field: 'Missing value' }, { id: 'C', group: 'G', field: false },
      { id: 'D', group: 'G', field: 0 }, { id: 'E', group: 'G', field: 'null' }, { id: 'F', group: 'H', field: 'Z' }]);
    const plots = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field', metadataKind: 'categorical', valueMode: 'percentages' });
    expect(plots[0].rows.find(row => row.label === 'X')!.affectedIds).toEqual(['A']);
    expect(plots[0].rows.filter(row => row.label === 'Missing value').length).toBe(2);
    expect(plots[0].rows.find(row => row.id === 'missing')!.affectedIds).toEqual(['E']);
    expect(plots[0].rows.find(row => row.label === 'false')!.value).toBe(1);
    expect(plots[0].rows.find(row => row.label === '0')!.value).toBe(1);
    expect(plots[0].note).toContain('above 100%');
    expect(plots[0].rows.map(row => row.id)).toEqual(plots[1].rows.map(row => row.id));
    expect(plots[1].rows.find(row => row.label === 'X')!.value).toBe(0);
    expect(plots[1].rows.find(row => row.label === 'X')!.total).toBe(1);
  });
  it('uses the included population, keeps empty groups unavailable and does not assess a removed field as zeros', () => {
    const { context, byId, groups } = setup([{ id: 'A', group: 'G', field: 'X' }, { id: 'B', group: 'G', field: 'Y' }], ['A']);
    let plot = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field', valueMode: 'percentages' })[0];
    expect(plot.rows.length).toBe(1); expect(plot.rows[0].total).toBe(1);
    context.includedIds = new Set();
    plot = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field', valueMode: 'percentages' })[0];
    expect(plot.rows).toEqual([]); expect(plot.empty).toContain('No included');
    context.nodeFields = ['id'];
    plot = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field' })[0];
    expect(plot.rows).toEqual([]); expect(plot.empty).toContain('not loaded');
    expect(hullPlotPercentage({ label: '', value: 0, total: 0, detail: '' })).toBeNull();
  });
  it('calculates interpolated quartiles, zero, negative and constant values without converting units', () => {
    const { context, byId, groups } = setup([0, 2, 4, 6, '', true, 'bad', Infinity].map((field, i) => ({ id: 'G' + i, group: 'G', field }))
      .concat([{ id: 'H', group: 'H', field: -2 }] as any));
    const plots = buildHullMetadataPlots(context, groups, byId, { metadataField: 'field', metadataKind: 'numeric', valueMode: 'percentages' });
    expect(plots[0].kind).toBe('box'); expect(plots[0].valueMode).toBeUndefined();
    expect(plots[0].rows.map(row => row.value)).toEqual([0, 1.5, 3, 4.5, 6]);
    expect(plots[0].note).toContain('4/8 usable'); expect(plots[0].note).toContain('1 missing; 3 nonnumeric');
    expect(plots[1].rows.map(row => row.value)).toEqual([-2, -2, -2, -2, -2]);
    expect(plots[0].action).toBeUndefined();
  });
  it('uses one automatic interpretation across groups and respects an explicit override', () => {
    const { context, byId } = setup([{ id: 'A', group: 'G', field: '1.5' }, { id: 'B', group: 'H', field: 0 }, { id: 'C', group: 'H' }]);
    expect(hullMetadataKind(context, byId, 'field')).toBe('numeric');
    expect(hullMetadataKind(context, byId, 'field', 'categorical')).toBe('categorical');
    byId.get('B').field = false;
    expect(hullMetadataKind(context, byId, 'field')).toBe('categorical');
    expect(hullMetadataKind(context, byId, 'field', 'numeric')).toBe('numeric');
  });
  it('detects metadata-only edits and distinguishes nonfinite values from missing values', () => {
    const { context, byId } = setup([{ id: 'A', group: 'G', field: NaN }]);
    const before = hullMetadataSignature(context, byId, 'field');
    byId.get('A').field = null;
    expect(hullMetadataSignature(context, byId, 'field')).not.toBe(before);
    expect(context.revision).toBe('original');
  });
  it('normalizes dates, nonexclusive locations, missingness, pairs and dated entities with their own denominators', () => {
    const { context, byId, groups } = setup([{ id: 'A', group: 'G', date: '2026-01-01', site: ['X', 'Y'] },
      { id: 'B', group: 'G', site: 'X' }]);
    const summary = computeHullSummary(context, groups[0], byId, []);
    summary.metrics.growthDated = { status: 'available', unit: 'records', definition: '', assessed: 2, eligible: 2,
      breakdown: [{ label: 'Previous', value: 0, detail: '' }, { label: 'Current', value: 1, detail: '' }] };
    const inputs = [{ group: groups[0], summary, distances: [0, 2, 3] }];
    const options = { valueMode: 'percentages' as const };
    const dates = buildHullComparisonPlots(context, inputs, byId, 'dates', 'auto', options)[0];
    expect(dates.rows[0].total).toBe(1); expect(hullPlotPercentage(dates.rows[0])).toBe(100);
    const locations = buildHullComparisonPlots(context, inputs, byId, 'locations', 'auto', options)[0];
    expect(locations.rows.map(row => row.total)).toEqual([2, 2]); expect(locations.rows.map(hullPlotPercentage)).toEqual([100, 50]);
    const distances = buildHullComparisonPlots(context, inputs, byId, 'distances', 'auto', options)[0];
    expect(distances.rows.every(row => row.total === 3)).toBeTrue();
    const growth = buildHullComparisonPlots(context, inputs, byId, 'growth', 'auto', options)[0];
    expect(growth.rows[1].total).toBe(2); expect(hullPlotPercentage(growth.rows[1])).toBe(50);
  });
});
