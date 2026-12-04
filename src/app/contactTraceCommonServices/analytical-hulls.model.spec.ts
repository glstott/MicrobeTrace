import {
  buildAnalyticalHullGroups, computeHullSummary, defaultHullConfig, exactHullDate,
  HullAnalysisContext, hullCohortsFromCsv, hullDistanceInputRevision, hullDistanceUnit, hullEntityCount, hullMetricText, hullNodeId,
  normalizeHullCategory, normalizeHullState, previewHullConfiguration, validateHullCohorts,
} from './analytical-hulls.model';
import { projectExplicitNetworkGroups } from './network-grouping.model';

describe('analytical hull scientific contracts', () => {
  const fixture = () => {
    const nodes = [
      { id: 'A', group: 'G', caseId: 'C1', date: '2026-01-01', location: 'X', exposure: false },
      { id: 'B', group: 'G', caseId: 'C1', date: '2026-01-10', location: ['X', 'Y'], exposure: 0 },
      { id: 'C', group: 'G', caseId: 'C2', date: null, location: null, exposure: '' },
      { id: 'D', group: 'G', caseId: 'C2', date: '2026-01', location: 'Y', exposure: null },
    ];
    const pairs = [['A', 'B'], ['A', 'C'], ['A', 'D'], ['B', 'C'], ['B', 'D'], ['C', 'D']];
    const links = pairs.map(([source, target], i) => ({
      id: 'd' + i, source, target, distance: [0, 1, 2, 3, 4, 8][i], distanceMetric: 'snps', hasDistance: true, visible: true,
    }));
    const config = { ...defaultHullConfig(), dateField: 'date', locationField: 'location',
      distanceMetric: 'SNPs', missingFields: [{ field: 'exposure', kinds: [], missingTokens: [] }] };
    const context: HullAnalysisContext = { nodes, includedIds: new Set(nodes.map(hullNodeId)), links, config,
      revision: 'fixture', scope: { threshold: 8 } };
    const group = buildAnalyticalHullGroups(context, 'group', [], 'dataset')[0];
    const byId = new Map(nodes.map(n => [n.id, n]));
    return { context, group, byId, nodes, links };
  };
  it('matches hand-calculated medians, record counts, locations and missingness', () => {
    const f = fixture(), summary = computeHullSummary(f.context, f.group, f.byId, f.links);
    expect(summary.metrics.size.value).toBe(4);
    expect(summary.metrics.distance.value).toBe(2.5);
    expect(summary.metrics.distance.assessed).toBe(6);
    expect(summary.metrics.locations.value).toEqual({ counts: { X: 2, Y: 2 }, unknown: 1 });
    expect(summary.metrics.missingness.value[0]).toEqual({
      field: 'exposure', missing: 2, eligible: 4, rate: .5, affectedIds: ['C', 'D'],
    });
    expect(summary.metrics.dates.assessed).toBe(2);
    expect(summary.metrics.dates.value).toContain('2026-01-10');
    expect(summary.metrics.qc.status).toBe('not-assessed');
    expect(summary.metrics.growthDated.value).toBeUndefined();
    expect(summary.metrics.growthObserved.status).toBe('not-assessed');
  });
  it('previews draft mapping, dates, locations and pair coverage without changing the applied inputs', () => {
    const f = fixture(), config = { ...f.context.config, unit: 'cases' as const, idFields: { cases: 'caseId' } };
    const preview = previewHullConfiguration({ ...f.context, config }, f.byId, f.links);
    expect(preview.mapped).toBe(4); expect(preview.entities).toBe(2);
    expect(preview.dates).toEqual({ exact: 2, missing: 1, uninterpreted: 1, assumedUtc: 0 });
    expect(preview.locations).toEqual({ usable: 3, unknown: 1 });
    expect(preview.distance.assessed).toBe(6); expect(preview.errors).toEqual([]);
    expect(f.context.config.unit).toBe('records');
    config.idFields.cases = 'exposure';
    const partial = previewHullConfiguration({ ...f.context, config }, f.byId, f.links);
    expect(partial.mapped).toBe(2); expect(partial.entities).toBe(2); // false and zero are valid identities.
  });
  it('flags incompatible draft choices and keeps custom metric names separate from units', () => {
    const f = fixture(), config = { ...f.context.config, unit: 'cases' as const, dateField: 'missing-field',
      distanceMetric: 'study-metric', distanceUnits: '', lookbackDays: 0 };
    const preview = previewHullConfiguration({ ...f.context, config }, f.byId, f.links);
    expect(preview.errors.join(' ')).toContain('Choose an ID field');
    expect(preview.errors.join(' ')).toContain('not loaded');
    expect(preview.errors.join(' ')).toContain('units for the custom');
    expect(preview.errors.join(' ')).toContain('whole number');
    const valid = { ...f.context.config, distanceMetric: 'study-metric', distanceUnits: 'study differences' };
    const links = f.links.map(link => ({ ...link, distanceMetric: 'study-metric' }));
    expect(previewHullConfiguration({ ...f.context, config: valid }, f.byId, links).distance.unit).toBe('study differences');
    expect(previewHullConfiguration({ ...f.context, config: valid }, f.byId, links).distance.assessed).toBe(6);
    expect(previewHullConfiguration({ ...f.context, config: { ...valid, distanceMetric: 'wrong-name' } }, f.byId, links).distance.assessed).toBe(0);
  });
  it('previews only included originals and reports broken hierarchy coverage', () => {
    const f = fixture();
    const context = { ...f.context, includedIds: new Set(['A', 'B']), config: { ...f.context.config,
      unit: 'cases' as const, mapping: 'hierarchy' as const, kindField: 'kind', parentField: 'parent' } };
    Object.assign(f.nodes[0], { kind: 'sequence', parent: 'B' });
    Object.assign(f.nodes[1], { kind: 'case', parent: 'A' });
    const preview = previewHullConfiguration(context, f.byId, f.links);
    expect(preview.total).toBe(2); expect(preview.mapped).toBe(0);
    expect(preview.warnings.join(' ')).toContain('Cycle');
    expect(preview.distance.eligible).toBe(1);
  });
  it('matches recognized aliases in both directions and across both source annotation fields', () => {
    [['SNP', 'snps'], ['SNPs', 'snp'], ['allelic', 'ALLELES'], ['alleles', 'allelic'], ['TN93', 'tn93']]
      .forEach(([selected, annotated]) => {
        const f = fixture(); f.context.config.distanceMetric = selected;
        const links = f.links.map(link => ({ ...link, distanceMetric: annotated, _investigationDistanceMetric: selected }));
        const result = computeHullSummary(f.context, f.group, f.byId, links).metrics.distance;
        expect(result.status).toBe('available'); expect(result.value).toBe(2.5);
        expect(result.metricVerification).toEqual({ annotatedPairs: 6, configuredPairs: 0 });
      });
  });
  it('uses the selected metric for unannotated inputs without a declaration', () => {
    const f = fixture(), links = f.links.map(({ distanceMetric, ...link }) => link);
    const result = computeHullSummary(f.context, f.group, f.byId, links);
    expect(result.metrics.distance.status).toBe('available'); expect(result.metrics.distance.assessed).toBe(6);
    expect(result.metrics.distance.value).toBe(2.5); expect(result.metrics.knownDistance.value).toBe(2.5);
    expect(result.metrics.distance.metricVerification).toEqual({ annotatedPairs: 0, configuredPairs: 6 });
    expect(previewHullConfiguration(f.context, f.byId, links).warnings).toEqual([]);
    const saved = normalizeHullState({ version: 1, config: { ...f.context.config,
      unannotatedDistanceDeclaration: { field: 'old-field', metric: 'old-metric', unit: 'old-unit', inputRevision: 'old-inputs' } } });
    expect(saved.config).not.toEqual(jasmine.objectContaining({ unannotatedDistanceDeclaration: jasmine.anything() }));
    expect(saved.recovery).toBeUndefined();
    expect(computeHullSummary({ ...f.context, config: saved.config }, f.group, f.byId, links).metrics.distance.value).toBe(2.5);
  });
  it('keeps source annotations authoritative when annotated and unannotated inputs are mixed', () => {
    const f = fixture(), links = f.links.map((link, i) => ({ ...link, distanceMetric: i < 3 ? 'snps' : undefined }));
    let result = computeHullSummary(f.context, f.group, f.byId, links).metrics.distance;
    expect(result.value).toBe(2.5);
    expect(result.metricVerification).toEqual({ annotatedPairs: 3, configuredPairs: 3 });
    links[0].distanceMetric = 'TN93';
    result = computeHullSummary(f.context, f.group, f.byId, links).metrics.distance;
    expect(result.status).toBe('unavailable'); expect(result.assessed).toBe(5);
    const conflicting = links.map(link => ({ ...link, _investigationDistanceMetric: 'allelic' }));
    expect(computeHullSummary(f.context, f.group, f.byId, conflicting).metrics.distance.assessed).toBe(0);
  });
  it('recalculates unannotated distances when the selected field, metric, units or inputs change', () => {
    const f = fixture(), links = f.links.map(({ distanceMetric, ...link }) => ({ ...link, alternative: link.distance }));
    const config = { ...f.context.config, distanceMetric: 'study-metric', distanceUnits: 'study differences' };
    [{ ...config, distanceField: 'alternative' }, { ...config, distanceMetric: 'different-metric' },
      { ...config, distanceUnits: 'different units' }].forEach(changed => {
      const preview = previewHullConfiguration({ ...f.context, config: changed }, f.byId, links);
      expect(preview.distance.assessed).toBe(6); expect(preview.distance.value).toBe(2.5);
      expect(preview.distance.unit).toBe(changed.distanceUnits);
    });
    const changedLinks = links.map((link, i) => i ? link : { ...link, distance: 99 });
    expect(previewHullConfiguration({ ...f.context, config }, f.byId, changedLinks).distance.value).toBe(3.5);
    expect(previewHullConfiguration({ ...f.context, config: { ...config, distanceMetric: '' } }, f.byId, links).distance.assessed).toBe(0);
    const context = { ...f.context, config, distanceInputRevision: hullDistanceInputRevision(links, 'distance') };
    expect(computeHullSummary(context, f.group, f.byId, links.slice(0, 3)).metrics.distance.assessed).toBe(3);
  });
  it('does not apply the canonical distance annotation to a different numeric field', () => {
    const f = fixture(), links = f.links.map(link => ({ ...link, other: link.distance + 100 }));
    f.context.config.distanceField = 'other';
    f.context.config.distanceMetric = 'study-metric'; f.context.config.distanceUnits = 'custom differences';
    const result = computeHullSummary(f.context, f.group, f.byId, links).metrics.distance;
    expect(result.value).toBe(102.5); expect(result.metricVerification.configuredPairs).toBe(6);
    expect(result.unit).toBe('custom differences');
  });
  it('recognizes the CSV importer null sentinel without treating zero or false as missing', () => {
    const f = fixture(); f.nodes[2].date = 'null'; f.nodes[2].exposure = 'null' as any;
    const preview = previewHullConfiguration(f.context, f.byId, f.links);
    expect(preview.dates).toEqual({ exact: 2, missing: 1, uninterpreted: 1, assumedUtc: 0 });
    const summary = computeHullSummary(f.context, f.group, f.byId, f.links);
    expect(summary.metrics.missingness.value[0].affectedIds).toEqual(['C', 'D']);
    expect(summary.metrics.missingness.value[0].missing).toBe(2);
  });
  it('keeps partial distances separate and preserves a confirmed zero', () => {
    const f = fixture(), result = computeHullSummary(f.context, f.group, f.byId, f.links.slice(0, -1));
    expect(result.metrics.distance.status).toBe('unavailable');
    expect(result.metrics.distance.value).toBeUndefined();
    expect(result.metrics.knownDistance.value).toBe(2);
    expect(result.metrics.knownDistance.assessed).toBe(5);
    expect(result.metrics.knownDistance.eligible).toBe(6);
  });
  it('deduplicates pair direction and excludes conflicting values and contact placeholders', () => {
    const f = fixture();
    const duplicate = { ...f.links[0], source: 'B', target: 'A' };
    const contact = { ...f.links[0], distance: 500, hasDistance: false };
    expect(computeHullSummary(f.context, f.group, f.byId, [...f.links, duplicate, contact]).metrics.distance.value).toBe(2.5);
    duplicate.distance = 10;
    const s = computeHullSummary(f.context, f.group, f.byId, [...f.links, duplicate]);
    expect(s.metrics.distance.status).toBe('unavailable');
    expect(s.issues.join()).toContain('conflicting');
  });
  it('uses explicit per-field applicability and gives no percentage for zero eligible records', () => {
    const f = fixture();
    f.context.config.kindField = 'kind';
    f.context.config.missingFields[0].kinds = ['sequence'];
    const missingness = computeHullSummary(f.context, f.group, f.byId, []).metrics.missingness;
    const rate = missingness.value[0];
    expect(rate.eligible).toBe(0); expect(rate.rate).toBeNull();
    expect(missingness.status).toBe('unavailable');
  });
  it('previews selected missing fields, custom tokens and applicability against included originals', () => {
    const f = fixture(), config = JSON.parse(JSON.stringify(f.context.config));
    config.kindField = 'kind'; config.missingFields[0].kinds = ['case']; config.missingFields[0].missingTokens = ['Unknown'];
    Object.assign(f.nodes[0], { kind: 'case', exposure: 'Unknown' });
    Object.assign(f.nodes[1], { kind: 'case', exposure: false });
    Object.assign(f.nodes[2], { kind: 'sequence', exposure: null });
    Object.assign(f.nodes[3], { kind: 'case', exposure: '' });
    const preview = previewHullConfiguration({ ...f.context, config, includedIds: new Set(['A', 'B', 'C']) }, f.byId, f.links);
    expect(preview.missingness.value).toEqual([{ field: 'exposure', missing: 1, eligible: 2, rate: .5, affectedIds: ['A'] }]);
    expect(f.context.config.missingFields[0].kinds).toEqual([]);
    expect(previewHullConfiguration({ ...f.context, config: { ...config, missingFields: [] } }, f.byId, f.links).missingness.value).toBeUndefined();
  });
  it('counts unique IDs in the configured unit and explains missing mappings', () => {
    const f = fixture(); f.context.config.unit = 'cases';
    expect(hullEntityCount(f.group.includedIds, f.byId, f.context.config).count).toBeNull();
    f.context.config.idFields.cases = 'caseId';
    expect(hullEntityCount(f.group.includedIds, f.byId, f.context.config).count).toBe(2);
    f.nodes[0].caseId = '';
    expect(hullEntityCount(f.group.includedIds, f.byId, f.context.config).unresolved).toBe(1);
  });
  it('counts represented ancestors without bringing them into group membership; rejects cycles', () => {
    const config = { ...defaultHullConfig(), unit: 'cases' as const, mapping: 'hierarchy' as const,
      kindField: 'kind', parentField: 'parent' };
    const nodes = new Map<string, any>([
      ['case', { id: 'case', kind: 'case' }], ['sample', { id: 'sample', kind: 'specimen', parent: 'case' }],
      ['s1', { id: 's1', kind: 'sequence', parent: 'sample' }], ['s2', { id: 's2', kind: 'sequence', parent: 'sample' }],
    ]);
    expect(hullEntityCount(['s1', 's2'], nodes, config).count).toBe(1);
    nodes.get('case').parent = 's1';
    expect(hullEntityCount(['s1'], nodes, config).unresolved).toBe(1);
    expect(hullEntityCount(['s1'], nodes, config).issues.join()).toContain('Cycle');
  });
  it('preserves production missing/category conventions', () => {
    expect(normalizeHullCategory(['A', 'B'])).toBe('A');
    expect(normalizeHullCategory('null')).toBeNull();
    expect(normalizeHullCategory('undefined')).toBe('undefined');
    expect(normalizeHullCategory('None')).toBe('None');
    expect(normalizeHullCategory(false)).toBe('false');
    expect(normalizeHullCategory(0)).toBe('0');
  });
  it('never coerces uncertain/invalid dates into exact dates', () => {
    expect(exactHullDate('2026')).toBeNull();
    expect(exactHullDate('2026-02')).toBeNull();
    expect(exactHullDate('2026-02-30')).toBeNull();
    expect(exactHullDate('2026-02-28')).toBe('2026-02-28T00:00:00.000Z');
    expect(exactHullDate('2026-02-30T12:00:00+05:30')).toBeNull();
    expect(exactHullDate('2026-01-01T12:00:00 EST')).toBeNull();
    expect(exactHullDate('2026-01-01T12:00:00Zjunk')).toBeNull();
    expect(exactHullDate(new Date(NaN))).toBeNull();
  });
  it('uses UTC automatically for timezone-free timestamps, including daylight-saving boundaries', () => {
    expect(exactHullDate('2026-01-01T23:30')).toBe('2026-01-01T23:30:00.000Z');
    expect(exactHullDate('2026-01-01T23:30:00.125')).toBe('2026-01-01T23:30:00.125Z');
    expect(exactHullDate('2026-03-08T02:30:00')).toBe('2026-03-08T02:30:00.000Z');
    expect(exactHullDate('2026-11-01T01:30:00')).toBe('2026-11-01T01:30:00.000Z');
  });
  it('recognizes complete collection-date formats without consulting the machine locale', () => {
    ['7/12/2021', '07/12/2021', ' 7/12/2021 ', '2021/7/12', '2021-7-12', 'July 12, 2021', '12 Jul 2021', '12-Jul-2021']
      .forEach(value => expect(exactHullDate(value)).withContext(value).toBe('2021-07-12T00:00:00.000Z'));
    expect(exactHullDate('2/29/2000')).toBe('2000-02-29T00:00:00.000Z');
    ['7/2021', '2021/7', 'Jul 2021', '7/12/21', '2/30/2026', '2/29/1900', '4/31/2026', '13/1/2026',
      'Jul 32, 2021', '2026-01-01T24:00', '7/12/2021 25:00', '7/12/2021 13:00 PM']
      .forEach(value => expect(exactHullDate(value)).withContext(value).toBeNull());
  });
  it('normalizes imported timestamps with the same automatic UTC and offset policy', () => {
    expect(exactHullDate('7/12/2021 3:05 PM')).toBe('2021-07-12T15:05:00.000Z');
    expect(exactHullDate('2021/7/12 00:30+0200')).toBe('2021-07-11T22:30:00.000Z');
    expect(exactHullDate('July 12, 2021 12:00 AM')).toBe('2021-07-12T00:00:00.000Z');
    expect(exactHullDate('2021-07-12 23:30:00-05:00')).toBe('2021-07-13T04:30:00.000Z');
    expect(exactHullDate(JSON.stringify(new Date('2026-01-01T23:00:00-02:00')))).toBe('2026-01-02T01:00:00.000Z');
    expect(exactHullDate('"2026-02-30T00:00:00.000Z"')).toBeNull();
    expect(exactHullDate('"2026-01"')).toBeNull();
  });
  it('uses common calendar dates in previews, summaries and the recorded interpretation policy', () => {
    const f = fixture(); ['7/12/2021', '7/13/2021', 'Jul 14, 2021', '2021-07'].forEach((value, i) => f.nodes[i].date = value);
    const result = computeHullSummary(f.context, f.group, f.byId, f.links).metrics.dates;
    expect(result.value).toBe('2021-07-12 — 2021-07-14'); expect(result.assessed).toBe(3);
    expect(result.dateInterpretation).toEqual({ policy: 'calendar-utc-v2', dateOnlyRecords: 3, assumedUtcRecords: 0, monthFirstRecords: 2 });
    expect(result.reason).toContain('2 slash-formatted dates use month/day/year');
    expect(previewHullConfiguration(f.context, f.byId, f.links).dates).toEqual({ exact: 3, missing: 0, uninterpreted: 1, assumedUtc: 0 });
  });
  it('honors explicit offsets and retains valid calendar dates', () => {
    expect(exactHullDate('2026-01-01T00:15:00+05:30')).toBe('2025-12-31T18:45:00.000Z');
    expect(exactHullDate('2026-01-01T23:30:00-0500')).toBe('2026-01-02T04:30:00.000Z');
    expect(exactHullDate('2026-01-01T23:30:00Z')).toBe('2026-01-01T23:30:00.000Z');
    expect(exactHullDate('2026-03-08')).toBe('2026-03-08T00:00:00.000Z');
    expect(exactHullDate('2000-02-29')).toBe('2000-02-29T00:00:00.000Z');
    expect(exactHullDate('1900-02-29')).toBeNull();
    const f = fixture(), metric = computeHullSummary(f.context, f.group, f.byId, f.links).metrics.dates;
    expect(metric.value).toBe('2026-01-01 — 2026-01-10');
    expect(metric.dateInterpretation).toEqual({ policy: 'calendar-utc-v2', dateOnlyRecords: 2, assumedUtcRecords: 0 });
  });
  it('explains automatic UTC assumptions in previews and serializable date summaries', () => {
    const f = fixture();
    ['2026-01-01T23:30:00', '2026-01-01T23:45:00+02:00', '2026-01-01', '2026-01']
      .forEach((value, index) => f.nodes[index].date = value);
    const metric = computeHullSummary(f.context, f.group, f.byId, f.links).metrics.dates;
    expect(metric.value).toBe('2026-01-01 — 2026-01-01T23:30:00.000Z');
    expect(metric.assessed).toBe(3); expect(metric.status).toBe('partial');
    expect(metric.reason).toContain('1 timestamp without a timezone was interpreted as UTC automatically');
    expect(metric.definition).toContain('supplied timestamp offsets are honored');
    expect(JSON.parse(JSON.stringify(metric)).dateInterpretation)
      .toEqual({ policy: 'calendar-utc-v2', dateOnlyRecords: 1, assumedUtcRecords: 1 });
    expect(previewHullConfiguration(f.context, f.byId, f.links).dates)
      .toEqual({ exact: 3, missing: 0, uninterpreted: 1, assumedUtc: 1 });
    f.nodes.forEach(node => node.date = '2026-01-01T12:00:00');
    const all = computeHullSummary(f.context, f.group, f.byId, f.links).metrics.dates;
    expect(all.assessed).toBe(4); expect(all.eligible).toBe(4); expect(all.status).toBe('partial');
    expect(all.dateInterpretation.assumedUtcRecords).toBe(4);
  });
  it('isolates identical labels under different fields and retains unresolved cohort IDs', () => {
    const f = fixture();
    const a = buildAnalyticalHullGroups(f.context, 'group', [{ id: 'G', name: 'G', nodeIds: ['A', 'missing'] }], 'dataset');
    expect(a[0].id).not.toBe(a[1].id);
    expect(a.find(g => g.source === 'cohort')!.unresolvedIds).toEqual(['missing']);
    expect(buildAnalyticalHullGroups(f.context, 'caseId', [], 'dataset')[0].id).not.toBe(f.group.id);
  });
  it('uses current analytical components and retires a split cluster identity', () => {
    const f = fixture(), first = buildAnalyticalHullGroups(f.context, 'cluster', [], 'dataset');
    f.context.links = [{ ...f.links[0], visible: true }];
    const split = buildAnalyticalHullGroups(f.context, 'cluster', [], 'dataset');
    expect(first.length).toBe(1); expect(split.length).toBe(3);
    expect(split.some(g => g.id === first[0].id)).toBeFalse();
  });
  it('imports fixed explicit sets transactionally and preserves distinct IDs with the same name', () => {
    const cohorts = hullCohortsFromCsv([
      { cohort_id: 'one', cohort_name: 'Same', member_id: 'A' },
      { cohort_id: 'one', cohort_name: 'Same', member_id: 'A' },
      { cohort_id: 'two', cohort_name: 'Same', member_id: 'B' },
    ]);
    expect(cohorts.length).toBe(2); expect(cohorts[0].nodeIds).toEqual(['A']);
    expect(() => validateHullCohorts([cohorts[0], cohorts[0]])).toThrowError(/Duplicate/);
    expect(() => hullCohortsFromCsv([{ cohort_id: 'bad', cohort_name: 'G', member_id: '' }])).toThrow();
  });
  it('round-trips comparison labels as display context and recovers invalid labels separately', () => {
    const original = { ...normalizeHullState(null), compared: ['old', 'legacy', 'damaged'],
      comparisonLabels: { old: 'Cluster 1', orphan: 'Do not retain', damaged: false } };
    const state = normalizeHullState(original);
    expect(state.compared).toEqual(['old', 'legacy', 'damaged']);
    expect({ ...state.comparisonLabels }).toEqual({ old: 'Cluster 1' });
    expect(state.recovery[0].issues.join(' ')).toContain('comparisonLabels');
    expect(state.recovery[0].originalState).toEqual(JSON.parse(JSON.stringify(original)));
    expect(normalizeHullState(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(Object.keys(normalizeHullState({ version: 1, compared: ['legacy'] }).comparisonLabels)).toEqual([]);
  });
  it('round-trips supported state and preserves unsupported versions without applying them', () => {
    const state = normalizeHullState(null);
    state.config.referenceDate = '2026-01-30';
    state.config.missingFields.push({ field: 'exposure', kinds: [], missingTokens: ['Unknown'] });
    expect(normalizeHullState(JSON.parse(JSON.stringify(state)))).toEqual(state);
    const unsupported = { version: 99, config: { unit: 'cases' }, futureData: { nested: ['retain', 0, false] } };
    const recovered = normalizeHullState(unsupported);
    expect(recovered.config.unit).toBe('records');
    expect(recovered.recovery[0].kind).toBe('unsupported-version');
    expect(recovered.recovery[0].originalState).toEqual(unsupported);
    expect(normalizeHullState(JSON.parse(JSON.stringify(recovered)))).toEqual(recovered);
  });
  it('keeps valid settings, cohorts, references and positions when one saved cohort is damaged', () => {
    const original = { ...normalizeHullState(null), config: { ...defaultHullConfig(), unit: 'cases', lookbackDays: 14 },
      cohorts: [{ id: 'valid', name: 'Valid', nodeIds: ['A', 'unresolved'] }, { id: 'bad', name: 'Broken', nodeIds: null }],
      compared: ['valid-reference', 'bad-reference'], collapsed: ['valid-reference'], locked: ['valid-reference'],
      positions: { A: { x: 0, y: 4 } }, showCohorts: false };
    const recovered = normalizeHullState(original);
    expect(recovered.config.unit).toBe('cases'); expect(recovered.config.lookbackDays).toBe(14);
    expect(recovered.datasetId).toBe(original.datasetId); expect(recovered.showCohorts).toBeFalse();
    expect(recovered.cohorts).toEqual([original.cohorts[0]]);
    expect(recovered.compared).toEqual(original.compared); expect(recovered.collapsed).toEqual(original.collapsed);
    expect(recovered.locked).toEqual(original.locked); expect(recovered.positions.A).toEqual({ x: 0, y: 4 });
    expect(recovered.recovery[0].issues.join(' ')).toContain('cohorts[1]');
    expect(recovered.recovery[0].originalState).toEqual(JSON.parse(JSON.stringify(original)));
    original.cohorts[1].name = 'Changed after recovery';
    expect((recovered.recovery[0].originalState as any).cohorts[1].name).toBe('Broken');
  });
  it('quarantines all ambiguous duplicate cohort IDs while keeping other cohorts usable', () => {
    const original = { ...normalizeHullState(null), cohorts: [
      { id: 'duplicate', name: 'First', nodeIds: ['A'] }, { id: 'valid', name: 'Valid', nodeIds: ['C'] },
      { id: 'duplicate', name: 'Second', nodeIds: ['B'] },
    ] };
    const recovered = normalizeHullState(original);
    expect(recovered.cohorts.map(cohort => cohort.id)).toEqual(['valid']);
    expect(recovered.recovery[0].issues.length).toBe(2);
    expect((recovered.recovery[0].originalState as any).cohorts).toEqual(original.cohorts);
    expect(() => validateHullCohorts(original.cohorts)).toThrowError(/Duplicate/);
  });
  it('recovers malformed nested settings individually without discarding valid configuration', () => {
    const original = { ...normalizeHullState(null), config: { ...defaultHullConfig(), unit: 'cases', dateField: 'date',
      idFields: { cases: 'caseId', specimens: false }, kindValues: { cases: false }, lookbackDays: [14],
      distanceKinds: ['sequence', 3], missingFields: [{ field: 'exposure', kinds: ['case', false], missingTokens: ['Unknown'] }, null] },
      positions: { A: { x: 1, y: 2 }, B: { x: 'invalid', y: 3 } }, collapsed: ['keep', false] };
    const recovered = normalizeHullState(original);
    expect(recovered.config.unit).toBe('cases'); expect(recovered.config.dateField).toBe('date');
    expect(recovered.config.idFields).toEqual({ cases: 'caseId' }); expect(recovered.config.kindValues.cases).toBe('case');
    expect(recovered.config.lookbackDays).toBe(30); expect(recovered.config.distanceKinds).toEqual(['sequence']);
    expect(recovered.config.missingFields).toEqual([{ field: 'exposure', kinds: ['case'], missingTokens: ['Unknown'] }]);
    expect(recovered.positions.A).toEqual({ x: 1, y: 2 }); expect(recovered.positions.B).toBeUndefined();
    expect(recovered.collapsed).toEqual(['keep']);
    expect(recovered.recovery[0].originalState).toEqual(JSON.parse(JSON.stringify(original)));
    const f = fixture();
    expect(() => previewHullConfiguration({ ...f.context, config: recovered.config }, f.byId, f.links)).not.toThrow();
  });
  it('preserves malformed roots and recovery history, and leaves fresh defaults free of recovery notices', () => {
    [false, 0, 'damaged', [], { version: 1, config: null, cohorts: false, recovery: [{ unreadable: 'retain me' }] }]
      .forEach(original => {
        const recovered = normalizeHullState(original);
        expect(recovered.recovery[0].originalState).toEqual(original);
        expect(normalizeHullState(JSON.parse(JSON.stringify(recovered)))).toEqual(recovered);
      });
    expect(normalizeHullState(null).recovery).toBeUndefined();
    expect(normalizeHullState(undefined).recovery).toBeUndefined();
  });
  it('does not let a malformed growth window reset otherwise valid saved data', () => {
    [null, false, true, [], {}, { valueOf: 0, toString: 0 }].forEach(lookbackDays => {
      const original = { ...normalizeHullState(null), config: { ...defaultHullConfig(), unit: 'cases', lookbackDays },
        cohorts: [{ id: 'keep', name: 'Keep', nodeIds: ['A'] }] };
      const recovered = normalizeHullState(original);
      expect(recovered.config.unit).toBe('cases'); expect(recovered.config.lookbackDays).toBe(30);
      expect(recovered.cohorts).toEqual(original.cohorts);
      expect((recovered.recovery[0].originalState as any).config.lookbackDays).toEqual(lookbackDays);
    });
  });
  it('does not duplicate or recursively nest preserved originals across saves and later recoveries', () => {
    const first = normalizeHullState({ version: 1, cohorts: [null] });
    const reloaded = normalizeHullState(JSON.parse(JSON.stringify(first)));
    expect(reloaded).toEqual(first);
    const second = normalizeHullState({ ...reloaded, cohorts: [false] });
    expect(second.recovery.length).toBe(2);
    expect((second.recovery[1].originalState as any).recovery).toBeUndefined();
    expect(second.recovery[0]).toEqual(first.recovery[0]);
    expect(normalizeHullState(JSON.parse(JSON.stringify(second)))).toEqual(second);
  });
  it('preserves unrecognized version-one data without applying unknown properties', () => {
    const original = { ...normalizeHullState(null), futureNotes: { text: 'retain exactly' } };
    const recovered = normalizeHullState(original);
    expect((recovered as any).futureNotes).toBeUndefined();
    expect((recovered.recovery[0].originalState as any).futureNotes).toEqual(original.futureNotes);
  });
  it('preserves exact source identities without merging whitespace-distinct records or cases', () => {
    const cohort = hullCohortsFromCsv([{ cohort_id: 'cohort', cohort_name: 'Name', member_id: ' A ' }])[0];
    expect(cohort.nodeIds).toEqual([' A ']);
    const config = { ...defaultHullConfig(), unit: 'cases' as const, idFields: { cases: 'caseId' } };
    const nodes = new Map([['A', { caseId: 'case' }], ['B', { caseId: ' case ' }]]);
    expect(hullEntityCount(['A', 'B'], nodes, config).count).toBe(2);
    expect(hullDistanceUnit('tn93')).toBe('TN93 substitutions/site');
    expect(hullDistanceUnit('snps')).toBe('SNP differences');
  });
  it('compares per-field rates and location counts without dumping affected original IDs into the cells', () => {
    const f = fixture(), summary = computeHullSummary(f.context, f.group, f.byId, f.links);
    expect(hullMetricText(summary.metrics.missingness)).toBe('exposure: 2/4 (50%)');
    expect(hullMetricText(summary.metrics.locations)).toContain('Unknown: 1');
    expect(hullMetricText(summary.metrics.missingness)).not.toContain('affectedIds');
  });
  it('shows an unavailable entity count when none of the records have a verified mapping', () => {
    const f = fixture();
    f.context.config.unit = 'cases'; f.context.config.idFields.cases = 'missingCaseId';
    const metric = computeHullSummary(f.context, f.group, f.byId, f.links).metrics.size;
    expect(metric.status).toBe('unavailable');
    expect(metric.value).toBeUndefined();
    expect(metric.assessed).toBe(0);
    expect(metric.reason).toContain('verified');
  });
  it('does not convert boolean or array distance placeholders into numerical distances', () => {
    [false, true, [0]].forEach(raw => {
      const f = fixture();
      const links = f.links.map((link, i) => i === 0 ? { ...link, distance: raw } : link);
      const summary = computeHullSummary(f.context, f.group, f.byId, links);
      expect(summary.metrics.distance.status).toBe('unavailable');
      expect(summary.metrics.distance.assessed).toBe(5);
      expect(summary.metrics.knownDistance.value).toBe(3);
    });
  });
  it('does not produce non-finite metrics on an empty population', () => {
    const f = fixture(); f.group.includedIds = [];
    const s = computeHullSummary(f.context, f.group, f.byId, []);
    expect(s.metrics.size.value).toBe(0);
    expect(s.metrics.distance.value).toBeUndefined();
    expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/);
  });
  it('retains internal/external provenance and layers when projecting disjoint explicit groups', () => {
    const r = projectExplicitNetworkGroups(['A', 'B', 'C'], [
      { id: 'internal', source: 'A', target: 'B' },
      { id: 'contact', source: 'A', target: 'C', values: { origin: ['contact'] } },
      { id: 'genetic', source: 'B', target: 'C', values: { origin: ['genetic'] } },
    ], [{ id: 'aggregate', memberIds: ['A', 'B'] }]);
    expect(r.internalRelationshipIdsByAggregateGroupId.get('aggregate')).toEqual(['internal']);
    expect(r.links.length).toBe(2);
    expect(r.links.flatMap(l => l.memberRelationshipIds).sort()).toEqual(['contact', 'genetic']);
    expect(() => projectExplicitNetworkGroups(['A'], [], [
      { id: 'one', memberIds: ['A'] }, { id: 'two', memberIds: ['A'] },
    ])).toThrowError(/overlap/);
  });
});
