import { InvestigationPdfService, investigationPdfDefinition } from './investigation-pdf.service';
import { InvestigationSessionService } from './investigation-session.service';
import { createInvestigationWorkspace, investigationFigureSummary } from './investigation-state';
import { investigationSoftware } from './investigation-session.service';
import type { InvestigationFigure } from './investigation-state';
import { readableInvestigationRecord } from './investigation-record';
import { reportModelDocument } from './investigation-report-model';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFNumber } from 'pdf-lib';

describe('Reproducibility PDF report', () => {
  async function snapshot() {
    const investigation = createInvestigationWorkspace();
    investigation.annotations.push({ id: 'methods', text: 'First paragraph.\n\nSecond paragraph <script>alert(1)</script>.',
      target: { type: 'investigation' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
    return new InvestigationSessionService().capture({ tabs: [], session: {
      data: { nodes: [{ _id: 'A', visible: true, selected: true, x: 1, y: 2 }], links: [] },
      state: {}, style: { widgets: { 'link-threshold': 3 } }, network: {}, files: [], investigation,
    } });
  }
  function figure(mimeType: InvestigationFigure['mimeType']): InvestigationFigure {
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 200;
    const context = canvas.getContext('2d')!; context.fillStyle = '#005DAA'; context.fillRect(20, 20, 360, 160);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#005DAA"/><text x="20" y="100" fill="white">SVG figure</text></svg>';
    return { id: mimeType, mimeType, filename: 'figure.' + mimeType.split('/')[1], title: 'Published finding',
      caption: 'The retained image caption.\nSecond caption line.', view: '2D Network',
      accessibilityReview: { reviewedAt: '2026-11-13T12:00:00Z', imageSha256: 'a'.repeat(64), title: 'Published finding', caption: 'The retained image caption.\nSecond caption line.' },
      dataUrl: mimeType === 'image/svg+xml' ? 'data:image/svg+xml;base64,' + btoa(svg) : canvas.toDataURL(mimeType),
      width: 400, height: 200, sha256: 'a'.repeat(64), evidenceId: null, software: investigationSoftware(),
      exportedAt: '2026-01-01T00:00:00Z', context: { inputChecksum: 'b'.repeat(64), nodeIds: ['A'], edgeIds: [],
        visibleNodeIds: ['A'], visibleEdgeIds: [], selectedCohortIds: [], enabledLayerIds: [], calculationIds: [],
        settings: {}, filters: {}, viewStates: {}, options: {} } };
  }
  function attach(saved: any, figures: InvestigationFigure[]) {
    saved.investigation.figures = figures;
    saved.provenance.investigation.figures = figures.map(investigationFigureSummary);
  }

  async function documentFor(saved: any) { return reportModelDocument(await investigationPdfDefinition(saved)); }
  it('carries authored passage language into native HTML and actual PDF structure tags',async()=>{
    const saved=await snapshot();saved.provenance.investigation.report={summary:'Deux cas liés.',summaryLanguage:'fr'};
    saved.provenance.investigation.annotations[0].language='es';saved.provenance.investigation.annotations[0].text='Dos casos relacionados.';
    const html=await documentFor(saved);expect(html.querySelector('.report-summary-text')!.getAttribute('lang')).toBe('fr');expect(html.querySelector('.note-text')!.getAttribute('lang')).toBe('es');
    const pdf=await PDFDocument.load(await(await new InvestigationPdfService().create(saved)).arrayBuffer());const languages:string[]=[];
    const visit=(object:any)=>{object=pdf.context.lookup(object);if(object instanceof PDFArray)object.asArray().forEach(visit);else if(object instanceof PDFDict){const lang=object.get(PDFName.of('Lang'));if(lang instanceof PDFString)languages.push(lang.decodeText());if(object.has(PDFName.of('K')))visit(object.get(PDFName.of('K')));}};
    visit(pdf.catalog.lookup(PDFName.of('StructTreeRoot'),PDFDict).get(PDFName.of('K')));expect(languages).toContain('fr');expect(languages).toContain('es');
  });
  it('identifies an acknowledged accessibility warning in both outputs and lists its outstanding figure checks',async()=>{
    const saved=await snapshot(), image=figure('image/png');delete image.accessibilityReview;image.caption='';attach(saved,[image]);
    const {reportFigureState}=await import('./investigation-report-readiness');
    saved.provenance.investigation.report={accessibilityOverride:{reason:'Internal draft <script>only</script>',acknowledgedAt:'2026-11-13T12:00:00Z',figureState:reportFigureState(saved.provenance.investigation.figures)}};
    const doc=await documentFor(saved);expect(doc.title).toContain('Accessibility review incomplete');expect(doc.querySelector('#report-accessibility-warning')).not.toBeNull();expect(doc.body.textContent).toContain('Internal draft <script>only</script>');expect(doc.querySelector('script')).toBeNull();
  });
  it('shares semantic sections, plain text, image descriptions and all audit links without changing the snapshot', async () => {
    const saved = await snapshot(); attach(saved, [figure('image/png'), figure('image/jpeg'), figure('image/svg+xml')]);
    const report = { title: 'Ward 1: question <script>plain text</script>', summary: 'Question: localized spread?\n\nFindings: three links & uncertainty.' };
    saved.provenance.investigation.report = report;
    const before = JSON.stringify(saved), document = await documentFor(saved);
    expect(document.title).toBe(report.title);
    expect(document.querySelector('h1')!.textContent).toBe(report.title);
    expect(document.querySelector('.report-summary-text')!.textContent).toBe(report.summary);
    expect(document.querySelector('script')).toBeNull();
    for (const heading of ['Exported visualizations','Saved numerical findings','Threshold','Filters','Layout and selection',
      'Grouping','Cohorts','Relationship layers','Notes','Calculations','Input sources','Software and audit references','Audit appendix']) expect(document.body.textContent).toContain(heading);
    expect(document.body.textContent).toContain('First paragraph.\n\nSecond paragraph <script>alert(1)</script>.');
    expect(document.body.textContent).toContain(saved.snapshotId);
    expect(document.body.textContent).toContain(saved.provenance.stateChecksum);
    expect(Array.from(document.querySelectorAll('img')).map(image => image.src)).toEqual(saved.investigation.figures.map(image => image.dataUrl));
    for (const link of Array.from(document.querySelectorAll('a[href^="#"]'))) expect(document.querySelector(link.getAttribute('href')!)).withContext(link.textContent!).not.toBeNull();
    expect(document.querySelector('a[href="#pdf-audit-appendix"]')).not.toBeNull();
    expect(JSON.stringify(saved)).toBe(before);
  });
  it('names HTML tables and makes their scrolling regions focusable; relates images to full captions and separates downloads', async () => {
    const saved = await snapshot(); attach(saved, [figure('image/png')]);
    const document = new DOMParser().parseFromString(readableInvestigationRecord(saved.provenance, saved.investigation.figures, saved.investigation), 'text/html');
    for (const table of Array.from(document.querySelectorAll('table'))) {
      expect(table.querySelector('caption')?.textContent).toBeTruthy();
      expect(table.parentElement!.getAttribute('tabindex')).toBe('0');
      expect(table.parentElement!.getAttribute('aria-labelledby')).toBe(table.querySelector('caption')!.id);
    }
    const image = document.querySelector('img')!;
    expect(document.getElementById(image.getAttribute('aria-describedby')!)!.textContent).toContain('The retained image caption.');
    expect(image.parentElement!.tagName).not.toBe('A');
    expect(document.querySelector('a[download]')!.textContent).toContain('Download original image:');
    expect(document.documentElement.lang).toBe('en');
    const captionedFigure = document.querySelector('figure')!;
    expect(captionedFigure.firstElementChild!.tagName).toBe('FIGCAPTION');
    expect(captionedFigure.previousElementSibling!.tagName).toBe('H3');
  });
  it('distinguishes figure/appendix references and keeps the real PDF reading order monotonic across pages', async () => {
    const saved=await snapshot();attach(saved,[figure('image/png'),{...figure('image/jpeg'),id:'second'}]);
    const doc=await documentFor(saved);
    expect(Array.from(doc.querySelectorAll('#figures > h3')).map(h=>h.textContent)).toEqual(['Image 1: Published finding','Image 2: Published finding']);
    const html = new DOMParser().parseFromString(readableInvestigationRecord(saved.provenance, saved.investigation.figures, saved.investigation), 'text/html');
    const downloads = Array.from(html.querySelectorAll('#figures a[download]')).map(link => link.textContent);
    expect(new Set(downloads).size).toBe(2);
    expect(downloads[0]).toContain('1 —'); expect(downloads[1]).toContain('2 —');
    const headings=Array.from(doc.querySelectorAll('#pdf-audit-appendix > article > h3')).map(h=>h.textContent);
    expect(new Set(headings).size).toBe(headings.length);
    const returns=Array.from(doc.querySelectorAll('a')).filter(a=>a.textContent.startsWith('Return to reference'));
    expect(new Set(returns.map(a=>a.textContent)).size).toBe(returns.length);
    expect(doc.body.textContent).toContain('Original image in the investigation bundle:');
    const pdf=await PDFDocument.load(await (await new InvestigationPdfService().create(saved)).arrayBuffer());
    const pageByRef=new Map(pdf.getPages().map((page,index)=>[page.ref.toString(),index]));
    const order:number[]=[];
    const visit=(object:any,page?:any)=>{
      object=pdf.context.lookup(object);
      if(object instanceof PDFArray)object.asArray().forEach(child=>visit(child,page));
      else if(object instanceof PDFDict){
        page=object.get(PDFName.of('Pg'))||page;
        if(object.has(PDFName.of('MCID')))order.push(pageByRef.get(page.toString())!);
        else if(object.has(PDFName.of('K')))visit(object.get(PDFName.of('K')),page);
      } else if(object instanceof PDFNumber && page)order.push(pageByRef.get(page.toString())!);
    };
    visit(pdf.catalog.lookup(PDFName.of('StructTreeRoot'),PDFDict).get(PDFName.of('K')));
    expect(order.length).toBeGreaterThan(30);
    for(let index=1;index<order.length;index++)expect(order[index]).withContext(`content ${index}`).toBeGreaterThanOrEqual(order[index-1]);
  });
  it('produces a real PDF 1.7 structure tree, English metadata, embedded fonts, table scopes, linked annotations, destinations, and bookmarks', async () => {
    const saved = await snapshot(); attach(saved, [figure('image/png'), figure('image/jpeg'), figure('image/svg+xml')]);
    saved.provenance.investigation.report = { title: 'Café αβ: retained investigation' };
    const before = JSON.stringify(saved), blob = await new InvestigationPdfService().create(saved);
    const bytes = await blob.arrayBuffer(), pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe('Café αβ: retained investigation');
    expect(new TextDecoder().decode(bytes.slice(0,8))).toBe('%PDF-1.7');
    expect(pdf.catalog.lookup(PDFName.of('Lang'), PDFString).decodeText()).toBe('en');
    expect(pdf.catalog.lookup(PDFName.of('ViewerPreferences'), PDFDict).get(PDFName.of('DisplayDocTitle'))!.toString()).toBe('true');
    const tree = pdf.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict);
    expect(tree.get(PDFName.of('ParentTree'))).toBeTruthy();
    const structure: PDFDict[] = [];
    const visit = (object: any) => {
      object = pdf.context.lookup(object);
      if (object instanceof PDFArray) object.asArray().forEach(visit);
      else if (object instanceof PDFDict) { structure.push(object); if (object.get(PDFName.of('K'))) visit(object.get(PDFName.of('K'))); }
    }; visit(tree.get(PDFName.of('K')));
    const tags = structure.map(object => object.get(PDFName.of('S'))?.toString());
    for (const tag of ['/Document','/H1','/H2','/P','/TOC','/TOCI','/Table','/TR','/TH','/TD','/Figure','/Caption','/Link']) expect(tags).withContext(tag).toContain(tag);
    expect(structure.some(object => object.get(PDFName.of('S'))?.toString() === '/TH' && object.lookup(PDFName.of('A'), PDFDict).has(PDFName.of('Scope')))).toBeTrue();
    for (const figure of structure.filter(object => object.get(PDFName.of('S'))?.toString() === '/Figure')) expect(figure.lookup(PDFName.of('Alt'), PDFString).decodeText()).toContain('Read the caption and readable data');
    expect(pdf.catalog.get(PDFName.of('Outlines'))).toBeTruthy();
    expect(pdf.catalog.lookup(PDFName.of('Names'), PDFDict).get(PDFName.of('Dests'))).toBeTruthy();
    let annotations = 0;
    for (const page of pdf.getPages()) {
      expect(page.node.get(PDFName.of('Tabs'))?.toString()).toBe('/S');
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      for (const reference of annots?.asArray() || []) {
        const annotation = pdf.context.lookup(reference, PDFDict); annotations++;
        expect(annotation.has(PDFName.of('StructParent'))).toBeTrue();
        expect(annotation.has(PDFName.of('Contents'))).toBeTrue();
      }
      const fonts = page.node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
      fonts.entries().forEach(([, reference]) => {
        const font = pdf.context.lookup(reference, PDFDict);
        expect(font.has(PDFName.of('ToUnicode'))).toBeTrue();
        const descendant = pdf.context.lookup(font.lookup(PDFName.of('DescendantFonts'), PDFArray).get(0), PDFDict);
        expect(descendant.lookup(PDFName.of('FontDescriptor'), PDFDict).has(PDFName.of('FontFile2'))).toBeTrue();
      });
    }
    expect(annotations).toBeGreaterThan(20); expect(JSON.stringify(saved)).toBe(before);
  });
  it('retains long multiline notes and summaries across pages, without altering literal identifiers or results', async () => {
    const saved = await snapshot(), service = new InvestigationPdfService();
    const baseline = (await PDFDocument.load(await (await service.create(saved)).arrayBuffer())).getPageCount();
    const summary = Array.from({length:180},(_,i)=>`Finding ${i+1}: retained evidence, café, α, β, and uncertainty.`).join('\n\n');
    saved.provenance.investigation.report = { title:'Public-health investigation', summary };
    saved.provenance.investigation.annotations[0].text = Array.from({length:300},(_,i)=>`Methods line ${i+1}: retained evidence.`).join('\n');
    const before = JSON.stringify(saved), document = await documentFor(saved);
    expect(document.body.textContent).toContain('Methods line 300:'); expect(document.body.textContent).toContain(summary);
    expect((await PDFDocument.load(await (await service.create(saved)).arrayBuffer())).getPageCount()).toBeGreaterThan(baseline + 5);
    expect(JSON.stringify(saved)).toBe(before);
  });
  it('rejects missing captions and corrupt images without an untagged fallback', async () => {
    const saved = await snapshot(); attach(saved, [{...figure('image/png'),caption:'   '}]);
    await expectAsync(new InvestigationPdfService().create(saved)).toBeRejectedWithError(/caption/);
    attach(saved, [{...figure('image/png'),dataUrl:'data:image/png;base64,YmFk'}]);
    await expectAsync(new InvestigationPdfService().create(saved)).toBeRejected();
  });
});
