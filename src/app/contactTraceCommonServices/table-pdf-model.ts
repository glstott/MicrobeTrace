import type { ReportDocumentModel, ReportElement, ReportNode } from './investigation-report-model';

export interface PdfTableData {
  title: string;
  headers: readonly string[];
  rows: ReadonlyArray<readonly string[]>;
}

const text = (value: string): ReportNode => ({ kind: 'text', text: value });
const element = (tag: string, kind: ReportElement['kind'], children: ReportNode[], attributes: Record<string, string> = {}): ReportElement => ({
  tag, kind, children, attributes,
  ...(/^h[1-6]$/.test(tag) ? { headingLevel: Number(tag[1]) } : {}),
  ...(tag === 'th' ? { headerScope: attributes.scope as 'row' | 'col' } : {}),
});

/** Copy only the displayed table content; never query or recalculate live data. */
export function tablePdfModel(title: string, tables: readonly PdfTableData[]): ReportDocumentModel {
  return { language: 'en', title, stylesheet: '', root: element('main', 'container', [
    element('h1', 'heading', [text(title)]),
    ...(tables.length ? tables.map((table, index) => element('section', 'section', [
      element('h2', 'heading', [text(table.title)], { id: `aggregate-table-${index + 1}` }),
      element('table', 'table', [
        element('caption', 'caption', [text(`Counts and percentages — ${table.title}`)]),
        element('thead', 'container', [element('tr', 'row', table.headers.map(header => element('th', 'cell', [text(header)], { scope: 'col' })))]),
        element('tbody', 'container', table.rows.map(row => element('tr', 'row', row.map((value, column) =>
          element(column ? 'td' : 'th', 'cell', [text(value)], column ? {} : { scope: 'row' }))))),
      ]),
      ...(!table.rows.length ? [element('p', 'paragraph', [text('No rows are available for this aggregation.')])] : []),
    ])) : [element('p', 'paragraph', [text('No aggregation tables were selected.')])]),
  ]) };
}
