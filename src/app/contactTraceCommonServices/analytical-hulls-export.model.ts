import * as Papa from 'papaparse';
import type { AnalyticalHullGroup, HullMetric, HullSummary } from './analytical-hulls.model';
import { hullResultNumber } from './analytical-hulls-results.model';
import type { HullResultPlot, HullResultRow } from './analytical-hulls-results.model';
import { hullPlotDisplayValue, hullPlotIsPercentage, hullPlotPercentage, hullPlotPercentageLabel } from './analytical-hulls-comparison.model';

export type HullExportFormat = 'json' | 'csv' | 'members' | 'results' | 'table';
export type HullExportScope = 'inspected' | 'comparison' | 'all' | 'results' | 'table';
export interface HullDisplayedResults {
  [key: string]: any;
  groupTable: { [key: string]: any; rows: HullResultRow[] };
  plots: HullResultPlot[];
  summary?: HullSummary;
}
export type HullResultsExportSource =
  | { kind: 'results'; report: HullDisplayedResults }
  | { kind: 'table'; plot: HullResultPlot; metadata: Record<string, unknown> };
export interface HullExportGroup extends Partial<AnalyticalHullGroup> {
  id: string;
  label: string;
  summary?: HullSummary;
  status?: 'unresolved';
  selectedMemberIds?: string[];
  internalRelationshipIds?: string[];
  externalRelationshipIds?: string[];
  pendingProviders?: boolean;
}
export interface HullExportMetadata extends Record<string, any> {
  revision: string;
  configuration: unknown;
  scope: unknown;
  capturedAt: string;
  exportScope: HullExportScope;
}
export type HullExportRequest =
  | { kind: 'start'; format: HullExportFormat; metadata: HullExportMetadata }
  | { kind: 'group'; group: HullExportGroup }
  | { kind: 'members'; rows: Record<string, unknown>[] }
  | { kind: 'results'; report: HullDisplayedResults }
  | { kind: 'table'; plot: HullResultPlot }
  | { kind: 'result-rows'; target: 'groups' | 'table' | number; rows: HullResultRow[] }
  | { kind: 'finish' };

const csv = (rows: Record<string, any>[]) => {
  const fields = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return Papa.unparse({ fields, data: rows.map(row => fields.map(field => row[field] ?? '')) }, { escapeFormulae: true });
};

/** Runs in the export worker so serialization and Blob preparation remain cancellable. */
export function prepareHullExport(format: HullExportFormat, metadata: HullExportMetadata,
  groups: HullExportGroup[], members: Record<string, unknown>[], exportedAt = new Date().toISOString()): Blob {
  if (format === 'json') return new Blob([JSON.stringify({ ...metadata, groups, exportedAt }, null, 2)], { type: 'application/json' });
  if (format === 'members') return new Blob([csv(members)], { type: 'text/csv;charset=utf-8' });
  const rows: Record<string, unknown>[] = [];
  const configuration = JSON.stringify(metadata.configuration), scope = JSON.stringify(metadata.scope);
  groups.forEach(group => {
    if (!group.summary) { rows.push({ group_id: group.id, group: group.label, status: 'unresolved', configuration, scope,
      revision: metadata.revision, captured_at: metadata.capturedAt, export_scope: metadata.exportScope }); return; }
    const common = { configuration, scope, revision: metadata.revision,
      loaded_member_ids: JSON.stringify(group.loadedIds), included_member_ids: JSON.stringify(group.includedIds),
      unresolved_member_ids: JSON.stringify(group.unresolvedIds), selected_member_ids: JSON.stringify(group.selectedMemberIds),
      internal_relationship_ids: JSON.stringify(group.internalRelationshipIds), external_relationship_ids: JSON.stringify(group.externalRelationshipIds),
      pending_shared_assessment: group.pendingProviders, captured_at: metadata.capturedAt, export_scope: metadata.exportScope };
    Object.entries(group.summary.metrics).forEach(([key, metric]: [string, HullMetric]) => rows.push({
      group_id: group.id, group: group.label, source: group.source, metric: key, status: metric.status,
      value: typeof metric.value === 'object' ? JSON.stringify(metric.value) : metric.value ?? '',
      unit: metric.unit, assessed: metric.assessed ?? '', eligible: metric.eligible ?? '', definition: metric.definition,
      population_unit: metric.populationUnit || '', provenance: JSON.stringify(metric.provenance || {}),
      metric_verification: JSON.stringify(metric.metricVerification || {}), date_interpretation: JSON.stringify(metric.dateInterpretation || {}),
      assessment_parameters: JSON.stringify(metric.parameters || {}), assessment_breakdown: JSON.stringify(metric.breakdown || []),
      limitation: metric.reason || '', issues: group.summary!.issues.join('; '), ...common,
    }));
  });
  return new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' });
}

export function prepareHullDisplayedResults(metadata: HullExportMetadata, report: HullDisplayedResults,
  exportedAt = new Date().toISOString()): Blob {
  return new Blob([JSON.stringify({ ...report, capturedAt: metadata.capturedAt, exportScope: metadata.exportScope, exportedAt }, null, 2)],
    { type: 'application/json' });
}

export function prepareHullResultTable(metadata: HullExportMetadata, plot: HullResultPlot): Blob {
  // The same context applies to every row. Serialize it once, in the worker.
  const context = JSON.stringify(metadata);
  const rows = plot.rows.map(row => ({ ...row.exportValues, label: row.label, count: plot.kind === 'box' ? '' : row.value, value: row.value, total: row.total ?? '',
    ...(plot.valueMode ? { percentage: hullPlotPercentage(row) ?? '', denominator_population: plot.denominatorLabel } : {}),
    result: hullPlotDisplayValue(plot, row) === null ? row.status === 'not-assessed' ? 'Not assessed' : 'Unavailable'
      : hullPlotIsPercentage(plot) ? hullPlotPercentageLabel(row) : hullResultNumber(hullPlotDisplayValue(plot, row)!),
    unit: row.unit || plot.unit, status: row.status || '', detail: row.detail, lower_bound: row.lower ?? '', upper_bound: row.upper ?? '',
    group_id: ['metadata', 'reference', 'growth-trend', 'snapshot-membership', 'snapshot-summary-changes'].includes(plot.id) || plot.id.startsWith('overlap-') ? metadata.groupId || '' : row.id || '',
    ...(plot.id === 'growth-trend' ? { period_id: row.id || '' } : {}),
    ...(plot.id === 'snapshot-summary-changes' ? { metric_id: row.id || '' } : {}),
    ...(['metadata', 'reference'].includes(plot.id) ? { category_id: row.id || '' } : {}),
    original_ids: JSON.stringify(row.affectedIds || []), notes: plot.note, context,
    ...(row.overview ? { pending_shared_assessment: !!row.pendingAssessments } : {}),
    ...Object.fromEntries(Object.entries(row.overview || {}).flatMap(([key, metric]) => Object.entries(metric)
      .map(([field, value]) => [key + '_' + field, value ?? '']))),
    captured_at: metadata.capturedAt, export_scope: metadata.exportScope }));
  return new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' });
}
