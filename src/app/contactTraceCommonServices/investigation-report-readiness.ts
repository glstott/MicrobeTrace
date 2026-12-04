import type { InvestigationFigure, InvestigationReportDetails } from './investigation-state';
export interface ReportReadinessIssue { figureId: string; filename: string; kind?: 'caption' | 'review'; message: string }
export interface ReportReadiness { ready: boolean; issues: ReportReadinessIssue[] }
type ReportFigure = Pick<InvestigationFigure, 'id' | 'filename' | 'view' | 'caption'> & Partial<Pick<InvestigationFigure, 'title' | 'sha256' | 'accessibilityReview' | 'captionLanguage'>>;
const normalize = (value: string = '') => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
export function hasReportCaption(figure: ReportFigure): boolean {
  const caption = normalize(figure.caption);
  return !!caption && ![figure.filename, figure.filename.replace(/\.[^.]+$/, ''), figure.view,
    `${figure.view} export`, `${figure.view}: ${figure.filename}`].some(value => normalize(value) === caption);
}
export function isFigureReviewed(figure: Pick<ReportFigure, 'caption' | 'title' | 'sha256' | 'accessibilityReview' | 'captionLanguage'>): boolean {
  const review = figure.accessibilityReview;
  return !!review && !!figure.sha256 && review.imageSha256 === figure.sha256
    && review.title === (figure.title || '') && review.caption === (figure.caption || '')
    && (review.captionLanguage || 'en') === (figure.captionLanguage || 'en')
    && Number.isFinite(Date.parse(review.reviewedAt));
}
/** Compute readiness; the recorded author review does not certify descriptive adequacy or contrast. */
export function investigationReportReadiness(figures: ReadonlyArray<ReportFigure> = []): ReportReadiness {
  const issues = figures.flatMap<ReportReadinessIssue>(figure => !hasReportCaption(figure)
    ? [{ figureId: figure.id, filename: figure.filename, kind: 'caption' as const,
      message: 'Describe the figure’s purpose, important labels, selections, relationships and legend meanings. A filename or view name alone is insufficient.' }]
    : !isFigureReviewed(figure) ? [{ figureId: figure.id, filename: figure.filename, kind: 'review' as const,
      message: 'Review the original image and its description: check readable labels, text contrast and meanings without color. Replace images with faint labels before confirming review.' }] : []);
  return { ready: !issues.length, issues };
}
export function reportFigureState(figures: ReadonlyArray<ReportFigure> = []): string {
  return JSON.stringify(figures.map(figure => [figure.id, figure.sha256, figure.title || '', figure.caption || '', figure.captionLanguage || 'en', figure.accessibilityReview || null]).sort((a,b) => String(a[0]).localeCompare(String(b[0]))));
}
export function validReportOverride(figures: ReadonlyArray<ReportFigure>, override: InvestigationReportDetails['accessibilityOverride']): boolean {
  return !!override && typeof override.reason === 'string' && !!override.reason.trim()
    && typeof override.acknowledgedAt === 'string' && Number.isFinite(Date.parse(override.acknowledgedAt)) && override.figureState === reportFigureState(figures);
}
export class InvestigationReportNotReadyError extends Error {
  constructor(public readonly issues: ReportReadinessIssue[]) {
    super(`${issues.length} image${issues.length === 1 ? ' needs' : 's need'} a caption or image review before exporting a report. You can still save a standalone session.`);
    this.name = 'InvestigationReportNotReadyError';
  }
}
export function requireInvestigationReportCaptions(figures: Parameters<typeof investigationReportReadiness>[0], override?: InvestigationReportDetails['accessibilityOverride']): void {
  const readiness = investigationReportReadiness(figures);
  if (!readiness.ready && !validReportOverride(figures, override)) throw new InvestigationReportNotReadyError(readiness.issues);
}
