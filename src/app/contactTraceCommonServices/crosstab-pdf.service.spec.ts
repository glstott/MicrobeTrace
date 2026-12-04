import { crosstabPdfModel, CrosstabPdfService } from './crosstab-pdf.service';
import { reportModelDocument } from './investigation-report-model';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';

describe('Crosstab PDF', () => {
  it('preserves all wide columns, their order, row labels, zeros and displayed proportions without mutation', () => {
    const input = { title: 'Ward vs Region', headers: ['Ward', ...Array.from({ length: 13 }, (_, i) => `Category ${i}`), 'Total'],
      rows: [['North', ...Array.from({ length: 13 }, (_, i) => i ? '0.333' : '0.000'), '1.000'], ['Total', ...Array(13).fill('0'), '0']] };
    const before = JSON.stringify(input), model = crosstabPdfModel(input);
    expect(JSON.stringify(input)).toBe(before);
    input.rows[0][1] = 'Changed after capture';
    const document = reportModelDocument(model), tables = Array.from(document.querySelectorAll('table'));
    expect(tables.length).toBe(3);
    expect(tables.flatMap(table => Array.from(table.querySelectorAll('thead th')).slice(1).map(cell => cell.textContent)))
      .toEqual(input.headers.slice(1));
    expect(tables[0].querySelector('tbody td')!.textContent).toBe('0.000');
    tables.forEach(table => {
      expect(table.querySelector('tbody th')!.textContent).toBe('North');
      expect(table.querySelector('tbody tr:last-child th')!.textContent).toBe('Total');
    });
  });
  it('creates an English tagged PDF with heading, table, header and total-row structure', async () => {
    const blob = await new CrosstabPdfService().create({ title: 'Ward vs Region', headers: ['Ward', 'North', 'Total'], rows: [['Ward 1', '0', '0'], ['Total', '3', '3']] });
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getTitle()).toBe('Cluster Crosstab Snapshot');
    expect(pdf.catalog.lookup(PDFName.of('Lang'), PDFString).decodeText()).toBe('en');
    const tags: string[] = [], scopes: string[] = [];
    const visit = (value: any) => {
      value = pdf.context.lookup(value);
      if (value instanceof PDFArray) value.asArray().forEach(visit);
      else if (value instanceof PDFDict) {
        if (value.has(PDFName.of('S'))) tags.push(value.get(PDFName.of('S'))!.toString());
        if (value.get(PDFName.of('S'))?.toString() === '/TH') scopes.push(value.lookup(PDFName.of('A'), PDFDict).get(PDFName.of('Scope'))!.toString());
        if (value.has(PDFName.of('K'))) visit(value.get(PDFName.of('K')));
      }
    };
    visit(pdf.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict).get(PDFName.of('K')));
    expect(tags.filter(tag => tag === '/Table').length).toBe(1);
    expect(tags.filter(tag => tag === '/TR').length).toBe(3);
    expect(scopes.filter(scope => scope === '/Column').length).toBe(3);
    expect(scopes.filter(scope => scope === '/Row').length).toBe(2);
  });
});
