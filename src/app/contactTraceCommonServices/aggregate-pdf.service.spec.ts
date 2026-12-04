import { AggregatePdfService, aggregatePdfModel, AggregatePdfTable } from './aggregate-pdf.service';
import { reportModelDocument } from './investigation-report-model';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';

function structure(pdf: PDFDocument): PDFDict[] {
  const elements: PDFDict[] = [];
  const visit = (value: any) => {
    value = pdf.context.lookup(value);
    if (value instanceof PDFArray) value.asArray().forEach(visit);
    else if (value instanceof PDFDict) {
      elements.push(value);
      if (value.has(PDFName.of('K'))) visit(value.get(PDFName.of('K')));
    }
  };
  visit(pdf.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict).get(PDFName.of('K')));
  return elements;
}

describe('Aggregate PDF export', () => {
  const headers = ['Region', 'Number of Nodes', 'Percent of Total Nodes'];
  it('copies displayed tables in order as plain text without changing values or retaining live references', () => {
    const tables: AggregatePdfTable[] = [
      { title: 'Node: Region', headers, rows: [['Café <script>plain text</script>', '0', '0.00%']] },
      { title: 'Link: Source', headers: ['Source', 'Number of Links', 'Percent of Total Links'], rows: [['Contacts', '3', '100.00%']] },
    ];
    const before = JSON.stringify(tables), model = aggregatePdfModel(tables);
    expect(JSON.stringify(tables)).toBe(before);
    tables.reverse(); tables[1].title = 'Changed after capture'; (tables[1].rows[0] as string[])[1] = '999';
    const document = reportModelDocument(model);
    expect(Array.from(document.querySelectorAll('h2')).map(heading => heading.textContent)).toEqual(['Node: Region', 'Link: Source']);
    expect(document.querySelector('tbody tr')!.textContent).toBe('Café <script>plain text</script>00.00%');
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('tbody th')!.getAttribute('scope')).toBe('row');
    expect(document.querySelector('thead th')!.getAttribute('scope')).toBe('col');
  });
  it('writes a real tagged PDF with English language, title, embedded fonts, and row/column header associations', async () => {
    const canvas = document.createElement('canvas'); canvas.width = 20; canvas.height = 10;
    const tables = [{ title: 'Node: Region', headers, rows: [['Café αβ', '3', '100.00%']] }];
    const before = JSON.stringify(tables);
    const blob = await new AggregatePdfService().create(tables, canvas.toDataURL('image/png'));
    const bytes = await blob.arrayBuffer(), pdf = await PDFDocument.load(bytes), elements = structure(pdf);
    expect(new TextDecoder().decode(bytes.slice(0, 8))).toBe('%PDF-1.7');
    expect(pdf.getTitle()).toBe('Cluster Aggregation Snapshot');
    expect(pdf.catalog.lookup(PDFName.of('Lang'), PDFString).decodeText()).toBe('en');
    expect(pdf.catalog.lookup(PDFName.of('ViewerPreferences'), PDFDict).get(PDFName.of('DisplayDocTitle'))!.toString()).toBe('true');
    for (const tag of ['/Document', '/H1', '/H2', '/Table', '/Caption', '/TR', '/TH', '/TD']) {
      expect(elements.some(element => element.get(PDFName.of('S'))?.toString() === tag)).withContext(tag).toBeTrue();
    }
    expect(elements.filter(element => element.get(PDFName.of('S'))?.toString() === '/Figure').length).toBe(0); // decorative logo
    const scope = (element: PDFDict) => element.lookup(PDFName.of('A'), PDFDict).get(PDFName.of('Scope'))?.toString();
    const th = elements.filter(element => element.get(PDFName.of('S'))?.toString() === '/TH');
    expect(th.filter(element => scope(element) === '/Column').length).toBe(3);
    expect(th.filter(element => scope(element) === '/Row').length).toBe(1);
    expect(pdf.catalog.has(PDFName.of('Outlines'))).toBeTrue();
    for (const page of pdf.getPages()) {
      expect(page.node.get(PDFName.of('Tabs'))?.toString()).toBe('/S');
      page.node.Resources()!.lookup(PDFName.of('Font'), PDFDict).entries().forEach(([, reference]) => {
        const font = pdf.context.lookup(reference, PDFDict);
        expect(font.has(PDFName.of('ToUnicode'))).toBeTrue();
        const descendant = pdf.context.lookup(font.lookup(PDFName.of('DescendantFonts'), PDFArray).get(0), PDFDict);
        expect(descendant.lookup(PDFName.of('FontDescriptor'), PDFDict).has(PDFName.of('FontFile2'))).toBeTrue();
      });
    }
    expect(JSON.stringify(tables)).toBe(before);
  });
  it('keeps a multipage table logically continuous and preserves every row and long literal identifier', async () => {
    const id = 'case-' + '0123456789abcdef'.repeat(8);
    const rows = Array.from({ length: 160 }, (_, index) => [index === 159 ? id : `Category ${index}`, String(index), '0.63%']);
    const blob = await new AggregatePdfService().create([{ title: 'Node: Category', headers, rows }]);
    const pdf = await PDFDocument.load(await blob.arrayBuffer()), elements = structure(pdf);
    const tagged = (tag: string) => elements.filter(element => element.get(PDFName.of('S'))?.toString() === tag);
    expect(pdf.getPageCount()).toBeGreaterThan(2);
    expect(tagged('/Table').length).toBe(1);
    expect(tagged('/TR').length).toBe(161);
    expect(tagged('/TH').length).toBe(163); // repeated visual headers are artifacts
    expect(tagged('/TH').some(header => header.lookupMaybe(PDFName.of('ActualText'), PDFString)?.decodeText() === id)).toBeTrue();
  });
  it('explains empty tables and empty selections in the document content', () => {
    expect(reportModelDocument(aggregatePdfModel([])).body.textContent).toContain('No aggregation tables were selected.');
    expect(reportModelDocument(aggregatePdfModel([{ title: 'Node: Region', headers, rows: [] }])).body.textContent).toContain('No rows are available');
  });
});
