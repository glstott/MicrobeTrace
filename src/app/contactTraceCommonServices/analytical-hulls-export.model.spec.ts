import * as Papa from 'papaparse';
import { HullExportGroup, HullExportMetadata, prepareHullDisplayedResults, prepareHullExport, prepareHullResultTable } from './analytical-hulls-export.model';

describe('Analytical Hulls export serialization', () => {
  it('exports growth periods and snapshot metrics with group identities separate from row identities', async () => {
    for (const id of ['growth-trend', 'snapshot-membership', 'snapshot-summary-changes']) {
      const blob = prepareHullResultTable({ ...metadata, groupId: 'G', configuration: { dateField: 'date' } }, { id, title: 'History', kind: 'bar', unit: 'records', note: '', empty: '',
        rows: [{ id: 'period-or-metric', label: 'Row', value: 0, detail: '', exportValues: { before_value: '2', after_value: '2' } }] });
      const row = Papa.parse<any>(await blob.text(), { header: true }).data[0];
      expect(row.group_id).toBe('G'); expect(row.before_value).toBe('2'); expect(row.after_value).toBe('2');
      if (id === 'growth-trend') expect(row.period_id).toBe('period-or-metric');
      if (id === 'snapshot-summary-changes') expect(row.metric_id).toBe('period-or-metric');
    }
  });
  const metadata: HullExportMetadata = { version: 1, revision: 'r1', configuration: { unit: 'records' }, scope: { threshold: 2 },
    capturedAt: '2026-11-30T12:00:00Z', exportScope: 'comparison', baseline: { recordIds: ['A'] }, comparisons: ['old', 'G'] };
  const groups: HullExportGroup[] = [{ id: 'old', label: '=unsafe', status: 'unresolved' }, {
    id: 'G', label: 'Group', source: 'cohort', loadedIds: ['A', 'B'], includedIds: ['A'], unresolvedIds: ['missing'],
    selectedMemberIds: ['A'], internalRelationshipIds: ['ab'], externalRelationshipIds: ['bc'], pendingProviders: false,
    summary: { groupId: 'G', revision: 'r1', issues: ['Partial inputs'], metrics: {
      size: { value: 1, status: 'available', unit: 'records', definition: 'Included records', assessed: 1, eligible: 1 },
      growthObserved: { value: 0, status: 'available', unit: 'original records', definition: 'New since baseline', assessed: 1, eligible: 1 },
      qc: { status: 'not-assessed', unit: 'checks', definition: 'Quality checks', reason: 'Choose fields', assessed: 0, eligible: 3 },
    } },
  }];
  it('exports comparison counts, percentages, denominators and numeric statistics without losing original values', async () => {
    const blob = prepareHullResultTable({ ...metadata, groupId: 'G' }, { id: 'metadata', title: 'Category', kind: 'bar', unit: 'original records',
      valueMode: 'percentages', denominatorLabel: 'included originals', note: '', empty: '',
      rows: [{ id: 'category:X', label: 'X', value: 1, total: 4, affectedIds: ['A'], detail: '' }, { label: 'Empty', value: 0, total: 0, detail: '' }] });
    const rows = Papa.parse<any>(await blob.text(), { header: true }).data;
    expect(rows[0].count).toBe('1'); expect(rows[0].total).toBe('4'); expect(rows[0].percentage).toBe('25');
    expect(rows[0].result).toBe('25%'); expect(rows[0].original_ids).toBe('["A"]');
    expect(rows[0].group_id).toBe('G'); expect(rows[0].category_id).toBe('category:X');
    expect(rows[1].result).toBe('Unavailable'); expect(rows[1].percentage).toBe('');
    const numeric = prepareHullResultTable(metadata, { id: 'metadata', title: 'Amount', kind: 'box', unit: 'amount', note: '', empty: '',
      rows: [{ label: 'Median', value: -2.5, detail: '4/4 numeric observations' }] });
    const statistic = Papa.parse<any>(await numeric.text(), { header: true }).data[0];
    expect(statistic.count).toBe(''); expect(statistic.value).toBe('-2.5'); expect(statistic.result).toBe("'-2.5");
  });
  it('retains snapshot context, selection, full memberships and unresolved groups in JSON', async () => {
    const blob = prepareHullExport('json', metadata, groups, [], '2026-11-30T12:01:00Z');
    const report = JSON.parse(await blob.text());
    expect(report.capturedAt).toBe(metadata.capturedAt); expect(report.exportedAt).toBe('2026-11-30T12:01:00Z');
    expect(report.scope).toEqual({ threshold: 2 }); expect(report.configuration).toEqual({ unit: 'records' });
    expect(report.baseline.recordIds).toEqual(['A']); expect(report.groups[1].selectedMemberIds).toEqual(['A']);
    expect(report.groups[1].includedIds).toEqual(['A']); expect(report.groups[0].status).toBe('unresolved');
    expect(report.groups[1].summary.metrics.growthObserved.value).toBe(0);
  });
  it('preserves complete CSV columns after an unresolved first row, valid zero and unassessed coverage', async () => {
    const csv = await prepareHullExport('csv', metadata, groups, []).text();
    const parsed = Papa.parse<Record<string, string>>(csv, { header: true });
    expect(parsed.errors).toEqual([]); const rows = parsed.data;
    expect(rows[0].status).toBe('unresolved'); expect(rows[0].group).toBe("'=unsafe");
    expect(rows[0].revision).toBe('r1'); expect(rows[0].captured_at).toBe(metadata.capturedAt);
    expect(rows.find(row => row.metric === 'growthObserved')!.value).toBe('0');
    const qc = rows.find(row => row.metric === 'qc')!;
    expect(qc.value).toBe(''); expect(qc.status).toBe('not-assessed'); expect(qc.assessed).toBe('0'); expect(qc.eligible).toBe('3');
    expect(JSON.parse(qc.selected_member_ids)).toEqual(['A']); expect(JSON.parse(qc.scope)).toEqual(metadata.scope);
    expect(qc.internal_relationship_ids).toBe('["ab"]'); expect(qc.export_scope).toBe('comparison');
  });
  it('preserves member row flags and formula escaping without interpreting missing references as loaded', async () => {
    const blob = prepareHullExport('members', metadata, [], [{ group_id: 'old', group: 'Previous', status: 'unresolved group' },
      { group_id: 'G', member_id: '=A', selected: true, loaded: true, included: false, input_revision: 'r1' },
      { group_id: 'G', member_id: 'missing', selected: false, loaded: false, included: false, status: 'unresolved reference', input_revision: 'r1' }]);
    const rows = Papa.parse<Record<string, string>>(await blob.text(), { header: true }).data;
    expect(rows[1].selected).toBe('true'); expect(rows[1].included).toBe('false'); expect(rows[1].member_id).toBe("'=A");
    expect(rows[2].loaded).toBe('false'); expect(rows[2].status).toBe('unresolved reference');
  });
  it('retains the displayed page and sort context, complete plot tables, summary and baseline in Results JSON', async () => {
    const rows = Array.from({ length: 25 }, (_, index) => ({ label: 'Row ' + index, value: index, detail: '', affectedIds: ['N' + index] }));
    const report = JSON.parse(await prepareHullDisplayedResults({ ...metadata, exportScope: 'results' }, {
      ...metadata, baseline: metadata.baseline, summary: groups[1].summary,
      groupTable: { scope: 'comparison', search: 'Study', page: 2, totalGroups: 40, sortBy: 'growthDated', sortDirection: 'desc', rows: rows.slice(12, 24) },
      plots: [{ id: 'example', title: 'Example', kind: 'bar', unit: 'records', note: 'All rows', empty: '', rows }],
    }, '2026-11-30T12:01:00Z').text());
    expect(report.capturedAt).toBe(metadata.capturedAt); expect(report.exportedAt).toBe('2026-11-30T12:01:00Z');
    expect(report.exportScope).toBe('results'); expect(report.baseline.recordIds).toEqual(['A']);
    expect(report.groupTable.page).toBe(2); expect(report.groupTable.sortBy).toBe('growthDated');
    expect(report.groupTable.rows[0].label).toBe('Row 12'); expect(report.groupTable.rows.length).toBe(12);
    expect(report.plots[0].rows.length).toBe(25); expect(report.plots[0].rows[24].affectedIds).toEqual(['N24']);
    expect(report.summary.metrics.growthObserved.value).toBe(0);
  });
  it('exports every table row with unchanged numeric/status/ID columns, formula escaping and capture context', async () => {
    const rows = Array.from({ length: 25 }, (_, index) => ({ label: 'Row ' + index, value: index % 2, total: 2, detail: 'Details', affectedIds: ['N' + index] }));
    rows[24].label = '=unsafe';
    const result = Papa.parse<Record<string, string>>(await prepareHullResultTable({ ...metadata, exportScope: 'table' }, {
      id: 'missingness', title: 'Missingness', kind: 'percent', unit: 'records', note: 'Eligible fields', empty: '',
      rows: [{ label: 'Unavailable', value: null, status: 'not-assessed', detail: 'Choose inputs' }, ...rows,
        { label: 'Overview', value: 1, detail: '', overview: { size: { value: 1, assessed: 1, eligible: 2, status: 'partial' } } as any }],
    }).text(), { header: true });
    expect(result.errors).toEqual([]); expect(result.data.length).toBe(27);
    expect(result.data[0].result).toBe('Not assessed'); expect(result.data[0].count).toBe('');
    expect(result.data[1].result).toBe('0%'); expect(result.data[1].count).toBe('0'); expect(result.data[2].result).toBe('50%');
    expect(result.data[25].label).toBe("'=unsafe"); expect(result.data[25].original_ids).toBe('["N24"]');
    expect(result.data[26].size_assessed).toBe('1'); expect(result.data[26].size_eligible).toBe('2');
    expect(result.data[26].pending_shared_assessment).toBe('false');
    const context = JSON.parse(result.data[1].context);
    expect(context.baseline.recordIds).toEqual(['A']); expect(context.configuration).toEqual(metadata.configuration);
    expect(result.data[1].captured_at).toBe(context.capturedAt); expect(result.data[1].export_scope).toBe('table');
  });
});
