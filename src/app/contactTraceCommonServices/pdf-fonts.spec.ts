import { PdfFonts, PdfUnsupportedTextError } from './pdf-fonts';
import { AggregatePdfService } from './aggregate-pdf.service';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

describe('PDF font coverage', () => {
  it('keeps exact text and order while choosing a fallback for missing glyphs', () => {
    const latin = (character: string) => character.codePointAt(0)! < 128;
    const fonts = new PdfFonts([{ name: 'Report', supports: latin }, { name: 'ReportBold', supports: latin },
      { name: 'Symbols', supports: character => character === '✓' }, { name: 'CJK', supports: character => '病例患者'.includes(character) }]);
    const text = 'case-病例-01 and case-患者-01 ✓';
    const runs = fonts.split({ text, bold: true });
    expect(runs.map(run => run.text).join('')).toBe(text);
    expect(runs.some(run => run.font === 'CJK')).toBeTrue();
    expect(runs[runs.length - 1].font).toBe('Symbols');
    expect(runs[0].font).toBe('ReportBold');
  });
  it('embeds the actual fallback fonts and Unicode maps for distinct identifiers and a check mark', async () => {
    const tables = [{ title: 'Case identifiers', headers: ['ID', 'Count'], rows: [['case-病例-01', '1'], ['case-患者-01', '1'], ['Status ✓', '2']] }];
    const before = JSON.stringify(tables), blob = await new AggregatePdfService().create(tables);
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    const names: string[] = []; let maps = '';
    for (const page of pdf.getPages()) {
      page.node.Resources()!.lookup(PDFName.of('Font'), PDFDict).entries().forEach(([, reference]) => {
        const font = pdf.context.lookup(reference, PDFDict); names.push(font.get(PDFName.of('BaseFont'))!.toString());
        const stream = pdf.context.lookup(font.get(PDFName.of('ToUnicode'))) as PDFRawStream;
        maps += new TextDecoder().decode(decodePDFRawStream(stream).decode()).toLowerCase();
      });
    }
    expect(names.some(name => name.includes('NotoSansCJK'))).toBeTrue();
    expect(names.some(name => name.includes('NotoSansSymbols2'))).toBeTrue();
    for (const value of ['75c5', '4f8b', '60a3', '8005', '2713']) expect(maps).withContext(value).toContain(value);
    expect(JSON.stringify(tables)).toBe(before);
  }, 20000);
  it('refuses an unsupported character rather than silently downloading altered text', async () => {
    const unsupported = String.fromCodePoint(0x10ffff);
    await expectAsync(new AggregatePdfService().create([{ title: 'Unrepresentable input', headers: ['ID'], rows: [[unsupported]] }]))
      .toBeRejectedWithError(PdfUnsupportedTextError, /U\+10FFFF/);
  });
});
