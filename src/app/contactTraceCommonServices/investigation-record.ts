import type { InvestigationManifest, InvestigationFigure } from './investigation-state';
import type { InvestigationReportResults } from './investigation-report-content';
import { buildInvestigationReportModel, investigationReportHtml } from './investigation-report-model';
export type { InvestigationReportResults } from './investigation-report-content';
export function readableInvestigationRecord(manifest: InvestigationManifest, images: InvestigationFigure[] = [], results?: InvestigationReportResults): string {
  return investigationReportHtml(buildInvestigationReportModel(manifest, images, results));
}
