import * as Papa from 'papaparse';
import { defaultHullConfig, AnalyticalHullGroup, HullAnalysisContext } from './analytical-hulls.model';
import { buildHullReference } from './analytical-hulls-reference.model';
import { prepareHullResultTable } from './analytical-hulls-export.model';

describe('Group versus reference populations', () => {
  const group = (id: string, includedIds: string[]): AnalyticalHullGroup => ({ id, label: id, source: 'cohort', field: '',
    loadedIds: includedIds, includedIds, unresolvedIds: [], color: '' });
  function setup(nodes: any[]) {
    const context: HullAnalysisContext = { nodes, links: [], revision: 'test', scope: { filter: 'current' },
      config: defaultHullConfig(), includedIds: new Set(nodes.map(node => node.id)), nodeFields: ['id', 'field'] };
    return { context, nodes: new Map(nodes.map(node => [node.id, node])) };
  }
  it('computes 40% versus 15% as +25 percentage points and retains exact source IDs', () => {
    const records = Array.from({ length: 25 }, (_, index) => ({ id: String(index), field: (index < 5 ? index < 2 : index < 8) ? 'X' : 'Y' }));
    const { context, nodes } = setup(records);
    const result = buildHullReference(context, nodes, group('T', ['0', '1', '2', '3', '4', '0']), 'remaining', 'field', 'categorical');
    const row = result.rows.find(row => row.label === 'X')!;
    expect(row.value).toBe(2); expect(row.total).toBe(5); expect(row.referenceValue).toBe(3); expect(row.referenceTotal).toBe(20);
    expect(row.difference).toBe(25); expect(row.affectedIds).toEqual(['0', '1']); expect(row.referenceIds).toEqual(['5', '6', '7']);
    expect(result.overlap).toBe(0);
  });
  it('uses the included scope for both populations and reports overlap for another group', () => {
    const { context, nodes } = setup([{ id: 'A', field: 'X' }, { id: 'B', field: 'Y' }, { id: 'C', field: 'X' }]);
    context.includedIds = new Set(['A', 'B']);
    const result = buildHullReference(context, nodes, group('T', ['A', 'B']), group('R', ['B', 'C', 'unknown']), 'field', 'categorical');
    expect(result.referenceIds).toEqual(['B']); expect(result.overlap).toBe(1);
    expect(result.rows.find(row => row.label === 'Y')!.difference).toBe(-50);
    expect(result.plot.note).toContain('1 records occur in both');
  });
  it('keeps missing categories separate from literal labels and deduplicates multivalued records', () => {
    const { context, nodes } = setup([{ id: 'A', field: ['Missing value', 'X', 'X'] }, { id: 'B', field: null }, { id: 'C', field: false }]);
    const result = buildHullReference(context, nodes, group('T', ['A']), 'remaining', 'field', 'categorical');
    expect(result.rows.find(row => row.id === 'category:Missing value')!.affectedIds).toEqual(['A']);
    expect(result.rows.find(row => row.id === 'missing')!.referenceIds).toEqual(['B']);
    expect(result.rows.find(row => row.label === 'X')!.value).toBe(1);
  });
  it('does not invent percentages or differences for an empty remaining population', () => {
    const { context, nodes } = setup([{ id: 'A', field: 'X' }]);
    const result = buildHullReference(context, nodes, group('T', ['A']), 'remaining', 'field', 'categorical');
    expect(result.available).toBeTrue(); expect(result.rows[0].referenceTotal).toBe(0); expect(result.rows[0].difference).toBeNull();
    expect(result.rows[0].exportValues!.reference_percentage).toBeNull();
  });
  it('compares numeric quartiles in original units and reports invalid coverage', () => {
    const { context, nodes } = setup([{ id: 'A', field: -10 }, { id: 'B', field: 0 }, { id: 'C', field: 10 },
      { id: 'D', field: 20 }, { id: 'E', field: 'invalid' }]);
    const result = buildHullReference(context, nodes, group('T', ['A', 'B']), 'remaining', 'field', 'numeric');
    const median = result.rows.find(row => row.label === 'Median')!;
    expect(median.value).toBe(-5); expect(median.referenceValue).toBe(15); expect(median.difference).toBe(-20);
    expect(result.plot.kind).toBe('box'); expect(result.plot.note).toContain('1 nonnumeric');
    expect(median.exportValues!.difference_unit).toBe('field');
  });
  it('keeps unresolved, identical and absent reference choices unavailable', () => {
    const { context, nodes } = setup([{ id: 'A', field: 1 }]), target = group('T', ['A']);
    expect(buildHullReference(context, nodes, undefined, 'remaining', 'field', 'auto').available).toBeFalse();
    expect(buildHullReference(context, nodes, target, undefined, 'field', 'auto').available).toBeFalse();
    expect(buildHullReference(context, nodes, target, target, 'field', 'auto').available).toBeFalse();
    expect(buildHullReference(context, nodes, target, 'remaining', 'unknown', 'auto').available).toBeFalse();
  });
  it('exports raw differences, denominators, reference membership and protected core columns', async () => {
    const { context, nodes } = setup([{ id: 'A', field: 'X' }, { id: 'B', field: 'Y' }]);
    const result = buildHullReference(context, nodes, group('T', ['A']), 'remaining', 'field', 'categorical');
    result.rows[0].exportValues!.count = 900;
    const blob = prepareHullResultTable({ revision: 'test', capturedAt: 'now', exportScope: 'table', configuration: {}, scope: {}, groupId: 'T' }, result.plot);
    const csv: any[] = Papa.parse(await blob.text(), { header: true }).data;
    expect(csv[0].count).toBe('1'); expect(csv[0].group_id).toBe('T'); expect(csv[0].difference).toBe('100');
    expect(csv[0].reference_population_size).toBe('1'); expect(csv[1].reference_original_ids).toBe('["B"]');
  });
});
