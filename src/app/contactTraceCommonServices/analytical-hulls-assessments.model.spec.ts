import { createHullAssessments } from './analytical-hulls-assessments.model';
import { AnalyticalHullGroup, computeHullSummary, defaultHullConfig, HullAnalysisContext, HullConfig, normalizeHullState, parseHullBaselineImport } from './analytical-hulls.model';

describe('Built-in Analytical Hulls assessments', () => {
  const assess = (nodes: any[], overrides: Partial<HullConfig> = {}, included = nodes.map(n => n.id), links: any[] = [], extra: Partial<HullAnalysisContext> = {}) => {
    const config = { ...defaultHullConfig(), ...overrides };
    const context: HullAnalysisContext = { ...extra, nodes, links, config, includedIds: new Set(included), revision: 'fixture', scope: {} };
    const byId = new Map(nodes.map(n => [n.id, n]));
    const group: AnalyticalHullGroup = { id: 'G', label: 'G', source: 'metadata', field: 'group',
      loadedIds: nodes.map(n => n.id), includedIds: included, unresolvedIds: [], color: '' };
    const summary = computeHullSummary(context, group, byId, links);
    Object.assign(summary.metrics, createHullAssessments(context, byId)(group, summary));
    return summary.metrics;
  };
  it('counts first-dated entities once and retains earlier observations outside current filters', () => {
    const nodes = [
      { id: 'A-old', person: 'A', date: '2026-01-01' },
      { id: 'A-recent', person: 'A', date: '2026-03-01' },
      { id: 'B', person: 'B', date: '2026-02-28' },
      { id: 'B-copy', person: 'B', date: '2026-03-01' },
      { id: 'C', person: 'C', date: '2026-02-26' },
      { id: 'future', person: 'future', date: '2026-03-03' },
    ];
    const metric = assess(nodes, { unit: 'cases', idFields: { cases: 'person' }, dateField: 'date',
      referenceDate: '2026-03-01', lookbackDays: 3 }, ['A-recent', 'B', 'B-copy', 'C', 'future']).growthDated;
    expect(metric.value).toBe(1);
    expect(metric.breakdown.map(row => row.value)).toEqual([1, 1]);
    expect(metric.affectedIds).toEqual(['B', 'B-copy']);
    expect(metric.parameters.currentStart).toBe('2026-02-27T00:00:00.000Z');
    expect(metric.parameters.changePercent).toBe(0);
    expect(metric.parameters.policy).toBe('first-known-loaded-date-v1');
  });
  it('uses complete UTC calendar days, includes the final day and excludes the next boundary', () => {
    const metric = assess([
      { id: 'before', date: '2026-03-07T23:59:59Z' },
      { id: 'start', date: '2026-03-08T00:00:00Z' },
      { id: 'offset', date: '2026-03-07T23:00:00-02:00' },
      { id: 'end', date: '2026-03-09T23:59:59Z' },
      { id: 'after', date: '2026-03-10T00:00:00Z' },
    ], { dateField: 'date', referenceDate: '2026-03-09', lookbackDays: 2 }).growthDated;
    expect(metric.value).toBe(3); expect(metric.parameters.previous).toBe(1);
    expect(metric.parameters.endExclusive).toBe('2026-03-10T00:00:00.000Z');
    expect(metric.status).toBe('available');
  });
  it('reports missing dates, mapping gaps and assumed UTC without inventing percentage growth', () => {
    const metric = assess([
      { id: 'A', person: 'A', date: '2026-01-31T23:59:00' },
      { id: 'B', person: 'B', date: '2026-01' },
      { id: 'C', person: 'C', date: null },
      { id: 'D', person: null, date: '2026-01-31' },
    ], { unit: 'cases', idFields: { cases: 'person' }, dateField: 'date', referenceDate: '2026-01-31', lookbackDays: 1 }).growthDated;
    expect(metric.value).toBe(1); expect(metric.parameters.changePercent).toBeNull();
    expect(metric.status).toBe('partial'); expect(metric.eligible).toBe(3); expect(metric.assessed).toBe(1);
    expect(metric.reason).toContain('1 included records unmapped'); expect(metric.reason).toContain('1 timestamps use assumed UTC');
    expect(assess([{ id: 'A' }]).growthDated.value).toBeUndefined();
  });
  it('uses the same typed ancestor mapping as entity counts without adding ancestors to selection', () => {
    const metric = assess([
      { id: 'case', type: 'case', date: '2026-01-01' },
      { id: 'specimen', type: 'specimen', parent: 'case', date: '2026-01-02' },
      { id: 'seq', type: 'sequence', parent: 'specimen', date: '2026-01-03' },
    ], { unit: 'cases', mapping: 'hierarchy', kindField: 'type', parentField: 'parent', dateField: 'date',
      referenceDate: '2026-01-01', lookbackDays: 1 }, ['seq']).growthDated;
    expect(metric.value).toBe(1); expect(metric.affectedIds).toEqual(['seq']);
  });
  it('distinguishes no configured QC from assessed checks with zero findings', () => {
    expect(assess([{ id: 'A' }]).qc.status).toBe('not-assessed');
    const qc = assess([{ id: 'A', date: '2026-01-01', value: false }, { id: 'B', date: '2026-01-02', value: 0 }],
      { dateField: 'date', missingFields: [{ field: 'value', kinds: [], missingTokens: [] }] }).qc;
    expect(qc.value).toBe(0); expect(qc.status).toBe('partial');
    expect(qc.breakdown.find(row => row.label === 'Missing value').value).toBe(0);
    expect(qc.breakdown.find(row => row.label === 'Sequence checks').status).toBe('not-assessed');
    expect(assess([], { dateField: 'date' }).qc.status).toBe('unavailable');
  });
  it('exposes date precision, unknown location and missingness findings with original affected IDs', () => {
    const qc = assess([
      { id: 'A', date: '2026-01-01', location: ['X'], value: 0 },
      { id: 'B', date: '2026-01', location: null, value: false },
      { id: 'C', date: '', location: [], value: 'unknown' },
    ], { dateField: 'date', locationField: 'location', missingFields: [{ field: 'value', kinds: [], missingTokens: ['unknown'] }] }).qc;
    expect(qc.value).toBe(4);
    expect(qc.breakdown.find(row => row.label === 'Missing dates').affectedIds).toEqual(['C']);
    expect(qc.breakdown.find(row => row.label === 'Uninterpreted dates').affectedIds).toEqual(['B']);
    expect(qc.breakdown.find(row => row.label === 'Missing locations').affectedIds).toEqual(['B', 'C']);
    expect(qc.affectedIds.sort()).toEqual(['B', 'C']);
  });
  it('assesses explicit sequence limits and eligibility without flagging valid zero thresholds as missing', () => {
    const config = defaultHullConfig();
    const qc = assess([
      { id: 'A', type: 'sequence', seq: 'ACGT' },
      { id: 'B', type: 'sequence', seq: 'ACGN' },
      { id: 'C', type: 'sequence', seq: 'ACG?' },
      { id: 'D', type: 'sequence', seq: 'AC!T' },
      { id: 'E', type: 'sequence', seq: null },
      { id: 'place', type: 'place', seq: null },
    ], { kindField: 'type', quality: { ...config.quality, sequenceField: 'seq', sequenceKinds: ['sequence'],
      minimumSequenceLength: 4, maximumAmbiguityPercent: 25 } }).qc;
    expect(qc.breakdown.find(row => row.label === 'Missing sequences').affectedIds).toEqual(['E']);
    expect(qc.breakdown.find(row => row.label === 'Unsupported sequence symbols').affectedIds).toEqual(['D']);
    expect(qc.breakdown.find(row => row.label === 'Sequences below minimum length').affectedIds).toEqual(['C']);
    expect(qc.breakdown.find(row => row.label === 'Sequences above ambiguity limit').value).toBe(0);
    expect(qc.affectedIds).not.toContain('place');
  });
  it('reports excluded conflicting and invalid distance inputs while preserving valid zero pairs', () => {
    const metrics = assess([{ id: 'A' }, { id: 'B' }, { id: 'C' }], { distanceMetric: 'SNP' }, undefined, [
      { source: 'A', target: 'B', distance: 0, hasDistance: true },
      { source: 'A', target: 'C', distance: 1, hasDistance: true },
      { source: 'C', target: 'A', distance: 2, hasDistance: true },
      { source: 'B', target: 'C', distance: -1, hasDistance: true },
    ]);
    expect(metrics.knownDistance.value).toBe(0);
    expect(metrics.qc.breakdown.find(row => row.label === 'Unassessed distance pairs').value).toBe(2);
    expect(metrics.qc.breakdown.find(row => row.label === 'Conflicting or invalid distance inputs').value).toBe(2);
    expect(metrics.qc.affectedIds.sort()).toEqual(['A', 'B', 'C']);
  });
  it('normalizes legacy QC defaults and preserves damaged cutoffs for recovery', () => {
    const state = normalizeHullState({ version: 1, config: { quality: { sequenceField: 'seq', minimumSequenceLength: -1, maximumAmbiguityPercent: 101 } } });
    expect(state.config.quality.minimumSequenceLength).toBe(0);
    expect(state.config.quality.maximumAmbiguityPercent).toBeNull();
    expect(state.recovery[0].originalState).toBeTruthy();
    expect(normalizeHullState(null).config.quality.maximumAmbiguityPercent).toBeNull();
  });
  it('compares stable original IDs, independently of dates, counting units and group changes', () => {
    const baseline = { id: 'monday', name: 'Monday', capturedAt: '2026-01-05T12:00:00Z', datasetId: 'investigation', recordIds: ['A', 'B', 'C'] };
    const nodes = [{ id: 'A', person: 'known', date: '2026-01-09' }, { id: 'D', person: 'known', date: '2020-01-01' },
      { id: 'E', person: 'new', date: '2026-01-09' }];
    const result = assess(nodes, { unit: 'cases', idFields: { cases: 'person' }, dateField: 'date', baselineId: 'monday' },
      ['A', 'D'], [], { baseline, datasetId: 'investigation' }).growthObserved;
    expect(result.value).toBe(1); expect(result.unit).toBe('original records'); expect(result.status).toBe('available');
    expect(result.breakdown.map(row => row.value)).toEqual([1, 1]); expect(result.affectedIds).toEqual(['D']);
    const foreign = assess(nodes, { baselineId: 'monday' }, undefined, [], { baseline, datasetId: 'another' }).growthObserved;
    expect(foreign.value).toBe(2); expect(foreign.status).toBe('partial'); expect(foreign.reason).toContain('assumes original IDs');
  });
  it('distinguishes no baseline from a genuine zero newly observed count', () => {
    expect(assess([{ id: 'A' }], { baselineId: 'missing' }).growthObserved.value).toBeUndefined();
    const metric = assess([{ id: 'A' }], { baselineId: 'base' }, undefined, [], { datasetId: 'same', baseline: {
      id: 'base', name: 'Before', capturedAt: '2026-01-01T00:00:00Z', datasetId: 'same', recordIds: ['A'] } }).growthObserved;
    expect(metric.value).toBe(0); expect(metric.status).toBe('available');
  });
  it('round trips baseline IDs exactly and rejects invalid or ambiguous snapshot definitions', () => {
    const baseline = { id: 'before', name: 'Before', capturedAt: '2026-01-01T00:00:00Z', recordIds: ['A', ' a ', 'A', 'line\nbreak', 0] };
    const imported = parseHullBaselineImport({ format: 'microbetrace-analytical-baseline', version: 1, baseline });
    expect(imported.recordIds).toEqual(['A', ' a ', 'line\nbreak', '0']);
    const state = normalizeHullState({ version: 1, baselines: [imported] });
    expect(normalizeHullState(JSON.parse(JSON.stringify(state))).baselines).toEqual([imported]);
    expect(() => parseHullBaselineImport({ format: 'microbetrace-analytical-baseline', version: 2, baseline })).toThrow();
    expect(() => parseHullBaselineImport({ format: 'microbetrace-analytical-baseline', version: 1,
      baseline: { ...baseline, capturedAt: '2026-01-01T00:00:00' } })).toThrow();
    const damaged = normalizeHullState({ version: 1, baselines: [imported, imported] });
    expect(damaged.baselines).toEqual([]); expect(damaged.recovery.length).toBe(1);
  });
  it('does not assess a configured field that has disappeared from the loaded schema', () => {
    const qc = assess([{ id: 'A' }], { dateField: 'old-date', locationField: 'old-location',
      missingFields: [{ field: 'old-field', kinds: [], missingTokens: [] }], quality: {
        ...defaultHullConfig().quality, sequenceField: 'old-seq' } }).qc;
    expect(qc.status).toBe('not-assessed'); expect(qc.value).toBeUndefined();
    expect(qc.breakdown.every(row => row.status === 'not-assessed')).toBeTrue();
  });
});
