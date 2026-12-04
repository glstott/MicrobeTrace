import { Injectable } from '@angular/core';
import { createTaggedPdf } from './tagged-pdf-renderer';
import { PdfTableData, tablePdfModel } from './table-pdf-model';

export interface CrosstabPdfInput { title: string; headers: readonly string[]; rows: ReadonlyArray<readonly string[]> }

/** Wide crosstabs retain every column in ordered panels, each with its row labels. */
export function crosstabPdfModel(input: CrosstabPdfInput) {
  const tables: PdfTableData[] = [], width = 6;
  for (let start = 1; start < input.headers.length; start += width) {
    const indices = [0, ...Array.from({ length: Math.min(width, input.headers.length - start) }, (_, offset) => start + offset)];
    tables.push({
      title: input.title + (input.headers.length > width + 1 ? ` — Columns ${start}–${indices[indices.length - 1]} of ${input.headers.length - 1}` : ''),
      headers: indices.map(index => input.headers[index]), rows: input.rows.map(row => indices.map(index => row[index] ?? '')),
    });
  }
  if (input.headers.length === 1) tables.push({ title: input.title, headers: [...input.headers], rows: input.rows.map(row => [row[0] ?? '']) });
  return tablePdfModel('Cluster Crosstab Snapshot', tables);
}

@Injectable({ providedIn: 'root' })
export class CrosstabPdfService {
  create(input: CrosstabPdfInput, watermark?: string): Promise<Blob> {
    return createTaggedPdf(crosstabPdfModel(input), {
      watermark, subject: 'Displayed crosstab values and totals', pageNumberStyle: 'sentence',
      tableFontSize: input.headers.length > 5 ? 9 : 12,
    });
  }
}
