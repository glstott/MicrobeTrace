import { reportModelDocument, ReportDocumentModel } from './investigation-report-model';
import { INVESTIGATION_REPORT_COLORS as colors } from './investigation-report-theme';
import { PdfFonts, preparePdfFonts } from './pdf-fonts';

interface Run { text: string; bold?: boolean; color?: string; background?: string; link?: string; linkKey?: string; font?: string; language?: string }
type Line = Run[];
const LEFT = 48, TOP = 45, WIDTH = 499, BOTTOM = 784;

export interface TaggedPdfOptions {
  subject?: string;
  keywords?: string;
  watermark?: string;
  footerText?: string;
  pageNumberStyle?: 'fraction' | 'sentence';
  tableFontSize?: number;
}

class TaggedReportRenderer {
  private y = TOP;
  private root: any;
  private currentPage = 0;
  private destinations = new Map<string, number>();
  private index: Array<{ page: number; x: number; y: number; target: string; element: any }> = [];
  private indexContainers: any[] = [];
  private outlines: any[] = [];
  private banner = false;
  private linkIds = new WeakMap<Element, string>();
  private linkTags = new WeakMap<object, Map<string, any>>();
  private nextLinkId = 0;
  constructor(private doc: any, private model: ReportDocumentModel, private options: TaggedPdfOptions, private fonts: PdfFonts) {
    this.root = doc.struct('Document', { lang: model.language }); doc.addStructure(this.root);
  }
  private structure(type: string, parent: any, options: Record<string, any> = {}): any {
    const element = this.doc.struct(type, options); parent.add(element); return element;
  }
  private artifact(draw: () => void, type = 'Layout'): void {
    this.doc.markContent('Artifact', { type }); draw(); this.doc.endMarkedContent();
  }
  private ensure(height: number): void { if (this.y + height > BOTTOM) this.newPage(); }
  private newPage(): void { this.doc.addPage(); this.currentPage++; this.y = TOP; }
  private destination(id: string): void {
    if (!id || this.destinations.has(id)) return;
    this.doc.addNamedDestination(id, 'XYZ', LEFT, this.y, null); this.destinations.set(id, this.currentPage + 1);
  }
  private font(size: number, bold = false, name?: string): void { this.doc.font(name || (bold ? 'ReportBold' : 'Report')).fontSize(size); }
  private inline(node: Node, inherited: Partial<Run> = {}, preserve = false): Run[] {
    if (node.nodeType === Node.TEXT_NODE) return [{ text: preserve ? (node.textContent || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ') : (node.textContent || '').replace(/\s+/g, ' '), ...inherited }];
    if (!(node instanceof Element)) return [];
    if (node.tagName === 'BR') return [{ text: '\n', ...inherited }];
    const next = { ...inherited };
    if (node.getAttribute('lang')) next.language = node.getAttribute('lang');
    if (['STRONG', 'B', 'TH'].includes(node.tagName)) next.bold = true;
    if (node.tagName === 'A') {
      if (!this.linkIds.has(node)) this.linkIds.set(node, String(++this.nextLinkId));
      next.link = node.getAttribute('href') || ''; next.linkKey = this.linkIds.get(node); next.color = colors.link;
    }
    if (node.classList.contains('muted')) next.color = colors.muted;
    if (node.classList.contains('badge')) { const badge = node.classList.contains('completed') ? colors.completed : node.classList.contains('stale') ? colors.stale : colors.neutral; next.color = badge.text; next.background = badge.background; }
    const children = Array.from(node.childNodes).flatMap((child, index) => [...(node.classList.contains('stat') && index ? [{text:' '}] : []), ...this.inline(child, next, preserve)]);
    return node.tagName === 'P' && node.parentElement?.tagName === 'FIGCAPTION' ? [{ text: '\n' }, ...children] : children;
  }
  /** Wrap without inserting characters into identifiers, checksums or sequences. */
  private lines(runs: Run[], width: number, size: number): Line[] {
    const lines: Line[] = [[]]; let used = 0;
    const add = (text: string, run: Run) => {
      if (!text) return;
      const line = lines[lines.length - 1], previous = line[line.length - 1];
      if (previous && ['bold','color','background','link','linkKey','font','language'].every(key => previous[key] === run[key])) previous.text += text;
      else line.push({ ...run, text });
      this.font(size, run.bold, run.font); used += this.doc.widthOfString(text);
    };
    const newline = () => { lines.push([]); used = 0; };
    runs.flatMap(run => this.fonts.split(run)).forEach(run => {
      const tokens = run.text.match(/\n|[^\S\n]+|[^\s]+/gu) || [];
      tokens.forEach(token => {
        if (token === '\n') { newline(); return; }
        this.font(size, run.bold, run.font); const measured = this.doc.widthOfString(token);
        if (used && used + measured > width) newline();
        if (measured <= width) { add(token, run); return; }
        let part = '';
        for (const character of Array.from(token)) {
          this.font(size, run.bold, run.font);
          if (part && this.doc.widthOfString(part + character) > width) { add(part, run); newline(); part = ''; }
          part += character;
        }
        add(part, run);
      });
    });
    return lines;
  }
  private drawLine(line: Line, parent: any, x: number, y: number, size: number, color: string = colors.text): void {
    line.flatMap(run => run.font ? [run] : this.fonts.split(run)).forEach(run => {
      this.font(size, run.bold, run.font); const width = this.doc.widthOfString(run.text);
      if (run.background) this.artifact(() => this.doc.save().fillColor(run.background).rect(x, y - 1, width, size + 4).fill().restore());
      let span: any;
      if (run.link) {
        let links = this.linkTags.get(parent);
        if (!links) this.linkTags.set(parent, links = new Map());
        const key = (run.linkKey || run.link) + ':' + (run.language || '');
        span = links.get(key);
        if (!span) { span = this.structure('Link', parent, run.language ? { lang: run.language } : {}); links.set(key, span); }
      } else span = this.structure('Span', parent, run.language ? { lang: run.language } : {});
      span.add(this.doc.markStructureContent(run.link ? 'Link' : 'Span'));
      this.doc.fillColor(this.banner ? color : run.color || color).text(run.text, x, y, { lineBreak: false });
      this.doc.endMarkedContent();
      if (run.link && width) {
        const options = { structParent: span, Contents: new String(run.text) };
        if (run.link.startsWith('#')) this.doc.goTo(x, y, width, size + 3, run.link.slice(1), options);
        else this.doc.link(x, y, width, size + 3, run.link, options);
        this.artifact(() => this.doc.save().strokeColor(colors.link).lineWidth(0.5).moveTo(x, y + size + 2).lineTo(x + width, y + size + 2).stroke().restore());
      }
      if (!run.link) span.end(); x += width;
    });
  }
  private paragraph(element: Element, parent: any, type = 'P', size = 9, color: string = colors.text): void {
    const preserve = ['note-text', 'figure-caption', 'report-summary-text'].some(name => element.classList.contains(name)) || type === 'Caption';
    const lines = this.lines(this.inline(element, {}, preserve), WIDTH, size);
    const runs = this.inline(element, {}, preserve), literal = runs.map(run => run.text).join('');
    const languages = new Set(runs.filter(run => run.text.trim()).map(run => run.language || this.model.language));
    // An aggregate ActualText must not suppress differently pronounced child passages.
    const structure = this.structure(type, parent, {
      ...(element.getAttribute('lang') ? { lang: element.getAttribute('lang') } : {}),
      ...(/\S{24,}/u.test(literal) && languages.size <= 1 ? { actual: literal } : {}),
    });
    const fill = element.classList.contains('stale-explanation') ? colors.warningBackground : element.closest('.note') ? colors.noteBackground : null;
    lines.forEach(line => { this.ensure(size + 5); if (fill) this.artifact(() => this.doc.save().fillColor(fill).rect(LEFT - 4, this.y - 2, WIDTH + 8, size + 4).fill().restore()); this.drawLine(line, structure, LEFT, this.y, size, this.banner ? colors.headerText : color); this.y += size + 4; });
    structure.end(); this.y += 8;
  }
  private heading(element: Element, parent: any): void {
    const level = Number(element.tagName.slice(1)), size = level === 1 ? 25 : level === 2 ? 17 : level === 3 ? 12 : 10;
    const lines = this.lines(this.inline(element, { bold: true }), WIDTH, size);
    let following = 30;
    if (element.nextElementSibling?.tagName === 'A' && element.nextElementSibling.querySelector('img')) following = 100;
    const image = element.nextElementSibling?.tagName === 'IMG' ? element.nextElementSibling : null;
    if (image) {
      const width = Number(image.getAttribute('width')), height = Number(image.getAttribute('height'));
      if (width > 0 && height > 0) following = Math.min(WIDTH / width, 460 / height, 1) * height + 20;
    }
    this.ensure(Math.min(BOTTOM - TOP, lines.length * (size + 4) + following)); this.y += level === 1 ? 8 : 12;
    this.destination(element.id);
    const heading = this.structure(`H${level}`, parent);
    const outlineParent = level > 1 ? this.outlines[level - 2] || this.doc.outline : this.doc.outline;
    this.outlines[level - 1] = outlineParent.addItem(element.textContent || '', { expanded: level < 3 }); this.outlines.length = level;
    lines.forEach(line => { this.ensure(size + 5); this.drawLine(line, heading, LEFT, this.y, size, this.banner ? colors.white : colors.heading); this.y += size + 4; });
    heading.end(); this.y += 8;
  }
  private table(element: Element, parent: any): void {
    const table = this.structure('Table', parent), caption = element.querySelector(':scope > caption');
    const rows = Array.from(element.querySelectorAll('tr'));
    const count = rows[0]?.children.length || 1, cellWidth = WIDTH / count;
    const size = this.options.tableFontSize ?? (count > 5 ? 7 : 8), lineHeight = size + 4;
    const header = Array.from(rows[0]?.children || []);
    const headerLines = header.map(cell => this.lines(this.inline(cell, { bold: true }), cellWidth - 10, size));
    const headerHeight = Math.max(1, ...headerLines.map(lines => lines.length)) * lineHeight + 10;
    if (headerHeight + lineHeight + 10 > BOTTOM - TOP) throw new Error('A table heading is too large for a PDF page. Shorten the column labels or use the HTML report.');
    // Keep the logical header with at least the start of the first data row.
    const firstRowHeight = rows[1] ? Math.max(1, ...Array.from(rows[1].children).map(cell =>
      this.lines(this.inline(cell), cellWidth - 10, size).length)) * lineHeight + 10 : 0;
    const captionHeight = caption ? this.lines(this.inline(caption), WIDTH, 9).length * 13 + 8 : 0;
    this.ensure(Math.min(BOTTOM - TOP, captionHeight + headerHeight + Math.min(90, firstRowHeight)));
    if (caption) this.paragraph(caption, table, 'Caption', 9, colors.subheading);
    const repeatHeader = () => {
      this.artifact(() => {
        this.doc.save().fillColor(colors.tableHeader).rect(LEFT, this.y, WIDTH, headerHeight).fill().restore();
        headerLines.forEach((lines, column) => lines.forEach((line, index) => {
          let x = LEFT + column * cellWidth + 5;
          line.forEach(run => { this.font(size, true, run.font); this.doc.fillColor(colors.tableHeaderText).text(run.text, x, this.y + 5 + index * lineHeight, { lineBreak: false }); x += this.doc.widthOfString(run.text); });
        }));
      }); this.y += headerHeight;
    };
    rows.forEach((row, rowIndex) => {
      const cells = Array.from(row.children), lines = cells.map(cell => this.lines(this.inline(cell), cellWidth - 10, size));
      const lineCount = Math.max(1, ...lines.map(value => value.length));
      if (this.y + Math.min(lineCount * lineHeight + 10, 90) > BOTTOM) { this.newPage(); if (rowIndex) repeatHeader(); }
      const rowStruct = this.structure('TR', table);
      const cellStructs = cells.map(cell => {
        const literal = this.inline(cell).map(run => run.text).join('');
        return this.structure(cell.tagName === 'TH' ? 'TH' : 'TD', rowStruct, {
          ...(cell.tagName === 'TH' ? { scope: cell.getAttribute('scope') === 'row' ? 'Row' : 'Column' } : {}),
          ...(/\S{24,}/u.test(literal) ? { actual: literal } : {}),
        });
      });
      let offset = 0;
      while (offset < lineCount) {
        let available = Math.floor((BOTTOM - this.y - 10) / lineHeight);
        if (available < 1) { this.newPage(); if (rowIndex) repeatHeader(); available = Math.floor((BOTTOM - this.y - 10) / lineHeight); }
        const length = Math.min(lineCount - offset, available), height = length * lineHeight + 10;
        this.artifact(() => {
          if (!rowIndex) this.doc.save().fillColor(colors.tableHeader).rect(LEFT, this.y, WIDTH, height).fill().restore();
          this.doc.save().strokeColor(colors.border).lineWidth(0.4).moveTo(LEFT, this.y + height).lineTo(LEFT + WIDTH, this.y + height).stroke().restore();
        });
        lines.forEach((cellLines, column) => cellLines.slice(offset, offset + length).forEach((line, index) => this.drawLine(line, cellStructs[column], LEFT + column * cellWidth + 5, this.y + 5 + index * lineHeight, size, !rowIndex ? colors.tableHeaderText : colors.text)));
        this.y += height; offset += length;
        if (offset < lineCount) { this.newPage(); if (rowIndex) repeatHeader(); }
      }
      cellStructs.forEach(cell => cell.end()); rowStruct.end();
      // Repeat visually at a page boundary, while keeping a single logical table/header row.
      if (rowIndex < rows.length - 1 && this.y + lineHeight + 10 > BOTTOM) { this.newPage(); repeatHeader(); }
    });
    table.end(); this.y += 12;
  }
  private async render(element: Element, parent: any): Promise<void> {
    const tag = element.tagName;
    if (['STYLE', 'SCRIPT'].includes(tag)) return;
    if (element.id && !/^H[1-6]$/.test(tag)) { this.ensure(50); this.destination(element.id); }
    if (/^H[1-6]$/.test(tag)) { this.heading(element, parent); return; }
    if (['P', 'FIGCAPTION', 'SUMMARY'].includes(tag)) { this.paragraph(element, parent, tag === 'FIGCAPTION' ? 'Caption' : 'P'); return; }
    if (tag === 'TABLE') { this.table(element, parent); return; }
    if (tag === 'NAV') {
      this.ensure(300); this.destination('report-sections');
      const navigation = this.structure('Sect', parent);
      const title = element.ownerDocument.createElement('h2'); title.textContent = 'Sections'; this.heading(title, navigation);
      const toc = this.structure('TOC', navigation);
      for (const link of Array.from(element.querySelectorAll('a'))) {
        this.ensure(20); const row = this.structure('TOCI', toc);
        this.drawLine([{ text: link.textContent || '', link: link.getAttribute('href')! }], row, LEFT, this.y, 10, colors.link);
        this.index.push({ page: this.currentPage, x: LEFT + WIDTH - 25, y: this.y, target: link.getAttribute('href')!.slice(1), element: row }); this.y += 19;
      }
      this.indexContainers.push(toc, navigation);
      // Index rows are ended after their page references have been filled.
      this.newPage(); return;
    }
    if (tag === 'IMG') {
      let source = element.getAttribute('src') || '';
      if (source.startsWith('data:image/svg+xml')) source = await rasterizeSvg(source);
      if (!/^data:image\/(png|jpeg);base64,/.test(source)) throw new Error('A report image could not be prepared for PDF. Save a standalone session to retain your investigation.');
      const image = this.doc.openImage(source), scale = Math.min(WIDTH / image.width, 460 / image.height, 1);
      const width = image.width * scale, height = image.height * scale; this.ensure(height + 20);
      const alternative = element.getAttribute('alt') || element.closest('figure')?.querySelector('.figure-caption')?.textContent;
      const figure = this.structure('Figure', parent, { alt: alternative, bbox: [LEFT + (WIDTH - width) / 2, this.y, LEFT + (WIDTH + width) / 2, this.y + height] });
      figure.add(this.doc.markStructureContent('Figure')); this.doc.image(source, LEFT + (WIDTH - width) / 2, this.y, { width, height }); this.doc.endMarkedContent(); figure.end(); this.y += height + 12; return;
    }
    if (tag === 'A') { this.paragraph(element, parent); return; }
    if (element.classList.contains('stats')) {
      this.ensure(75); const stats = this.structure('Sect', parent);
      Array.from(element.children).forEach((stat, index) => {
        const x = LEFT + index * (WIDTH / 4), width = WIDTH / 4 - 8;
        this.artifact(() => this.doc.save().fillColor(colors.tableHeader).roundedRect(x, this.y, width, 62, 4).fill().restore());
        const paragraph = this.structure('P', stats);
        this.drawLine([{text:stat.querySelector('strong')?.textContent || '',bold:true}],paragraph,x+9,this.y+7,21,colors.statistic);
        this.lines([{text:stat.querySelector('span')?.textContent || ''}],width-18,8).forEach((line,lineIndex) => this.drawLine(line,paragraph,x+9,this.y+35+lineIndex*10,8,colors.statisticLabel));
        paragraph.end();
      }); stats.end(); this.y += 78; return;
    }
    if (element.classList.contains('stat')) { this.paragraph(element, parent); return; }
    if (!element.children.length && element.textContent?.trim()) { this.paragraph(element, parent); return; }
    const container = this.structure(tag === 'FIGURE' ? 'Div' : tag === 'UL' || tag === 'OL' ? 'L' : tag === 'LI' ? 'LI' : 'Sect', parent);
    if (tag === 'HEADER') {
      // Paint only the background as an artifact; the banner's text remains tagged.
      const height = Array.from(element.children).reduce((total, child) => { const size = child.tagName === 'H1' ? 25 : 9; return total + this.lines(this.inline(child, {bold:child.tagName === 'H1'}), WIDTH, size).length * (size + 4) + (child.tagName === 'H1' ? 16 : 8); }, 0);
      this.ensure(height + 12); this.artifact(() => this.doc.save().fillColor(colors.heading).rect(LEFT - 12, this.y - 8, WIDTH + 24, height + 12).fill().restore()); this.banner = true;
    }
    for (const child of Array.from(element.children)) await this.render(child, container);
    if (tag === 'HEADER') { this.banner = false; this.y += 15; }
    // The index container must stay open until page references are filled.
    if (tag !== 'MAIN') container.end();
  }
  async create(): Promise<void> {
    const document = reportModelDocument(this.model);
    if (this.options.watermark) {
      const image = this.doc.openImage(this.options.watermark);
      const scale = Math.min(130 / image.width, 115 / image.height, 1);
      const width = image.width * scale, height = image.height * scale;
      this.artifact(() => this.doc.image(this.options.watermark, LEFT, this.y, { width, height }));
      this.y += height + 10;
    }
    await this.render(document.querySelector('main')!, this.root);
    this.index.forEach(item => {
      this.doc.switchToPage(item.page);
      this.drawLine([{ text: String(this.destinations.get(item.target) || ''), link: '#' + item.target }], item.element, item.x, item.y, 9, colors.link); item.element.end();
    });
    this.indexContainers.forEach(container => container.end());
    const count = this.doc.bufferedPageRange().count;
    for (let page = 0; page < count; page++) {
      this.doc.switchToPage(page);
      this.artifact(() => {
        this.font(7); this.doc.fillColor(colors.muted);
        if (this.options.footerText) this.doc.text(this.options.footerText, LEFT, 807, { lineBreak: false });
        const pageNumber = this.options.pageNumberStyle === 'sentence' ? `Page ${page + 1} of ${count}` : `${page + 1} / ${count}`;
        this.doc.text(pageNumber, LEFT + WIDTH - this.doc.widthOfString(pageNumber), 807, { lineBreak: false });
      }, 'Pagination');
    }
    this.root.end();
  }
}

async function rasterizeSvg(source: string): Promise<string> {
  const image = new Image(); image.src = source; await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('A report image has no visible dimensions.');
  const scale = Math.min(2, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d'); if (!context) throw new Error('The browser could not prepare a report image for PDF.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height); return canvas.toDataURL('image/png');
}

/** Shared lazy-loaded PDFKit renderer; callers supply captured semantic content. */
export async function createTaggedPdf(model: ReportDocumentModel, options: TaggedPdfOptions = {}): Promise<Blob> {
  const [{ default: PDFDocument }, { default: fonts }] = await Promise.all([import('pdfkit'), import('pdfmake/build/vfs_fonts.js')]);
  const doc = new PDFDocument({ autoFirstPage: true, bufferPages: true, size: 'A4', margin: TOP, font: null,
    pdfVersion: '1.7', tagged: true, lang: 'en', displayTitle: true,
    info: { Title: model.title, Author: 'MicrobeTrace', ...(options.subject ? { Subject: options.subject } : {}), ...(options.keywords ? { Keywords: options.keywords } : {}) } });
  // PDFKit 0.20.2's profile switch builds CIDSet from directly used glyphs, omitting
  // components embedded for accented glyphs. CIDSet is optional in PDF/UA-1. Use
  // the public XMP API so embedded fonts keep their complete glyphs/ToUnicode maps
  // without publishing an inaccurate optional CIDSet. Verify with veraPDF ua1.
  doc.appendXML('<rdf:Description xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" rdf:about=""><pdfuaid:part>1</pdfuaid:part></rdf:Description>');
  let selectedFonts: PdfFonts;
  try { selectedFonts = await preparePdfFonts(doc, model, fonts); }
  catch (error) { if (typeof doc.destroy === 'function') doc.destroy(); throw error; }
  const result = new Promise<Blob>((resolve, reject) => {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    doc.on('data', (chunk: Uint8Array) => chunks.push(new Uint8Array(chunk)));
    doc.on('error', reject); doc.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
  });
  try { await new TaggedReportRenderer(doc, model, options, selectedFonts).create(); doc.end(); }
  catch (error) { if (typeof doc.destroy === 'function') doc.destroy(); throw error; }
  return result;
}
