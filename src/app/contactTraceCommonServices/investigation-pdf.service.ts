import { Injectable } from '@angular/core';
import type { StashObjects } from '../helperClasses/interfaces';
import { buildInvestigationReportModel, investigationPdfModel, InvestigationReportModel } from './investigation-report-model';
import { createTaggedPdf } from './tagged-pdf-renderer';

export async function investigationPdfDefinition(snapshot: StashObjects): Promise<InvestigationReportModel> {
  if (!snapshot.provenance || !snapshot.investigation) throw new Error('The report snapshot is incomplete.');
  return investigationPdfModel(buildInvestigationReportModel(snapshot.provenance, snapshot.investigation.figures, snapshot.investigation));
}

@Injectable({ providedIn: 'root' })
export class InvestigationPdfService {
  async create(snapshot: StashObjects): Promise<Blob> {
    const model = await investigationPdfDefinition(snapshot);
    return createTaggedPdf(model, {
      subject: `Snapshot ${model.snapshotId}`, keywords: `SHA-256 ${model.stateChecksum}`,
      footerText: `Snapshot ${model.snapshotId}`,
    });
  }
}
