import { Injectable } from '@angular/core';
import { createTaggedPdf } from './tagged-pdf-renderer';
import { tablePdfModel, PdfTableData } from './table-pdf-model';
export type AggregatePdfTable = PdfTableData;
export const aggregatePdfModel = (tables: readonly AggregatePdfTable[]) => tablePdfModel('Cluster Aggregation Snapshot', tables);

@Injectable({ providedIn: 'root' })
export class AggregatePdfService {
  create(tables: readonly AggregatePdfTable[], watermark?: string): Promise<Blob> {
    return createTaggedPdf(aggregatePdfModel(tables), {
      subject: 'Displayed aggregate tables, counts, and percentages', watermark, pageNumberStyle: 'sentence', tableFontSize: 12,
    });
  }
}
