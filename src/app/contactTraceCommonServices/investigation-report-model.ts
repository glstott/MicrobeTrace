import type { InvestigationManifest, InvestigationFigure } from './investigation-state';
import { investigationReportContent, InvestigationReportResults } from './investigation-report-content';
import { requireInvestigationReportCaptions } from './investigation-report-readiness';
export type ReportKind = 'section' | 'heading' | 'paragraph' | 'table' | 'row' | 'cell' | 'figure' | 'image' | 'caption' | 'link' | 'navigation' | 'disclosure' | 'status' | 'container';
export interface ReportText { kind: 'text'; text: string }
export interface ReportElement {
  kind: ReportKind; tag: string; attributes: Record<string, string>; children: ReportNode[];
  headingLevel?: number; headerScope?: 'row' | 'col'; status?: string; auditLabel?: string;
}
export type ReportNode = ReportText | ReportElement;
export interface ReportDocumentModel { language: 'en'; title: string; stylesheet: string; root: ReportElement }
export interface InvestigationReportModel extends ReportDocumentModel { snapshotId: string; stateChecksum: string }
function modelNode(node: Node): ReportNode {
  if (node.nodeType === Node.TEXT_NODE) return { kind: 'text', text: node.textContent || '' };
  const element = node as Element, tag = element.tagName.toLowerCase();
  const kinds: Record<string, ReportKind> = { section: 'section', p: 'paragraph', table: 'table', tr: 'row', th: 'cell', td: 'cell', figure: 'figure', img: 'image', figcaption: 'caption', a: 'link', nav: 'navigation', details: 'disclosure' };
  return { kind: /^h[1-6]$/.test(tag) ? 'heading' : element.classList.contains('badge') ? 'status' : kinds[tag] || 'container', tag,
    ...(/^h[1-6]$/.test(tag) ? { headingLevel: Number(tag[1]) } : {}),
    ...(tag === 'th' ? { headerScope: element.getAttribute('scope') as 'row' | 'col' } : {}),
    ...(element.classList.contains('badge') ? { status: element.textContent || '' } : {}),
    ...(tag === 'details' ? { auditLabel: element.querySelector(':scope > summary')?.textContent || '' } : {}),
    attributes: Object.fromEntries(Array.from(element.attributes).map(attribute => [attribute.name, attribute.value])),
    children: Array.from(element.childNodes).filter(child => child.nodeType === Node.TEXT_NODE || child.nodeType === Node.ELEMENT_NODE).map(modelNode) };
}
function domNode(node: ReportNode, document: Document): Node {
  if (node.kind === 'text') return document.createTextNode(node.text);
  const element = document.createElement(node.tag);
  Object.entries(node.attributes).forEach(([key, value]) => element.setAttribute(key, value));
  node.children.forEach(child => element.append(domNode(child, document))); return element;
}
export function reportModelDocument(model: ReportDocumentModel): Document {
  const document = new DOMParser().parseFromString('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>', 'text/html');
  const title = document.createElement('title'); title.textContent = model.title;
  const style = document.createElement('style'); style.textContent = model.stylesheet;
  document.head.append(title, style); document.body.append(domNode(model.root, document)); return document;
}
export function investigationReportHtml(model: InvestigationReportModel): string { return '<!doctype html>\n' + reportModelDocument(model).documentElement.outerHTML; }
/** Serializable semantic content shared by both renderers, built only from the captured snapshot. */
export function buildInvestigationReportModel(manifest: InvestigationManifest, images: InvestigationFigure[] = [], results?: InvestigationReportResults): InvestigationReportModel {
  requireInvestigationReportCaptions(manifest.investigation.figures || [], manifest.investigation.report?.accessibilityOverride);
  const document = new DOMParser().parseFromString(investigationReportContent(manifest, images, results), 'text/html');
  document.querySelector('nav')!.id = 'report-sections';
  document.querySelectorAll('table').forEach((table, index) => {
    const caption = document.createElement('caption'); caption.id = `report-table-${index}`;
    const heading = table.closest('figure,article,section')?.querySelector('h2,h3,h4')?.textContent || 'Saved investigation';
    const detail = table.closest('details')?.querySelector(':scope > summary')?.textContent;
    caption.textContent = table.getAttribute('data-report-title') || [heading, detail].filter(Boolean).join(' — '); table.prepend(caption);
    const wrapper = table.parentElement!; wrapper.setAttribute('tabindex', '0'); wrapper.setAttribute('role', 'region'); wrapper.setAttribute('aria-labelledby', caption.id);
  });
  document.querySelectorAll('figure').forEach((figure, index) => {
    const caption = figure.querySelector('figcaption'); if (!caption) return;
    caption.id = `report-figure-caption-${index}`; const image = figure.querySelector('img');
    if (image) {
      const summary = (manifest.investigation.figures || [])[index];
      image.setAttribute('alt', `Image ${index + 1}: ${summary?.view || 'Exported figure'}. Read the caption and readable data for the description and key.`);
      image.setAttribute('aria-describedby', caption.id);
      const anchor = image.closest('a');
      if (anchor) { anchor.replaceWith(image); const download = document.createElement('a'); download.href = anchor.href; download.setAttribute('download', summary?.filename || 'image');
        download.textContent = `Download original image: ${index + 1} — ${summary?.filename || 'image'}`; const paragraph = document.createElement('p'); paragraph.append(download); figure.append(paragraph); }
    }
    // Native figcaption must be the first or last child of its figure. Keep the
    // heading, full description and image in a useful reading order as well.
    const heading = figure.querySelector(':scope > h3');
    if (heading) figure.before(heading);
    figure.prepend(caption);
  });
  document.querySelectorAll('article article > h3').forEach(heading => { const replacement = document.createElement('h4'); replacement.append(...Array.from(heading.childNodes)); heading.replaceWith(replacement); });
  const stylesheet = document.querySelector('style')!.textContent + '\ncaption{text-align:left;font-weight:600;padding:8px 0;color:#173d55}tbody th[scope=row]{background:#fff;color:#203345}.table-scroll:focus-visible{outline:3px solid #145976;outline-offset:3px}h4{font-size:15px}';
  return { language: 'en', title: document.title, snapshotId: manifest.snapshotId, stateChecksum: manifest.stateChecksum, stylesheet, root: modelNode(document.querySelector('main')!) as ReportElement };
}
/** Expand the same audit content into a linked PDF appendix, without changing the original model. */
export function investigationPdfModel(model: InvestigationReportModel): InvestigationReportModel {
  const document = reportModelDocument(model), main = document.querySelector('main')!;
  const introduction = main.querySelector('header p');
  if (introduction) introduction.textContent = 'This PDF is for reading and sharing. Save an investigation bundle to retain the reopenable session, original images, supporting data, and machine-readable manifest.';
  const heading = main.querySelector('h1');
  if (heading?.textContent === 'Investigation record') heading.textContent = 'Reproducibility Report';
  main.querySelectorAll(':scope > p').forEach(paragraph => {
    paragraph.childNodes.forEach(node => { if (node.nodeType === Node.TEXT_NODE) node.textContent = node.textContent?.replace('This HTML', 'This PDF'); });
  });
  const appendix = document.createElement('section'); appendix.id = 'pdf-audit-appendix';
  const title = document.createElement('h2'); title.textContent = 'Audit appendix'; appendix.append(title);
  const details = Array.from(main.querySelectorAll('details')).filter(detail => !detail.parentElement?.closest('details') && !detail.closest('#integrity'));
  details.forEach((detail, index) => {
    const summary = detail.querySelector(':scope > summary')!, article = document.createElement('article'); article.id = `pdf-audit-${index}`;
    const ancestry: string[] = [];
    for (let owner = detail.parentElement; owner && owner !== main; owner = owner.parentElement) {
      if (owner.matches('section,figure,article')) {
        const name = owner.querySelector(':scope > h2,:scope > h3,:scope > h4')?.textContent;
        if (name) ancestry.unshift(name);
      }
    }
    const context = ancestry.join(' / ');
    const label = `Reference ${index + 1}: ${context ? context + ' / ' : ''}${summary.textContent}`;
    const heading = document.createElement('h3'); heading.textContent = label;
    const reference = document.createElement('p'), link = document.createElement('a'); reference.id = `pdf-audit-reference-${index}`;
    link.href = `#${article.id}`; link.textContent = `Audit appendix — ${label}`; reference.append(link); detail.replaceWith(reference);
    summary.remove(); const back = document.createElement('p'), backLink = document.createElement('a'); backLink.href = `#${reference.id}`;
    backLink.textContent = `Return to reference ${index + 1}${context ? ': ' + context : ''}`; back.append(backLink);
    article.append(heading, ...Array.from(detail.children), back); appendix.append(article);
  });
  if (details.length) { main.append(appendix); const link = document.createElement('a'); link.href = '#pdf-audit-appendix'; link.textContent = 'Audit appendix'; main.querySelector('nav')?.append(link); }
  main.querySelectorAll('a[download]').forEach(link => {
    const text = link.closest('figure') ? (link.textContent || '').replace('Download original image:', 'Original image in the investigation bundle:')
      : `Supporting record in the investigation bundle: ${link.getAttribute('href')}`;
    link.replaceWith(document.createTextNode(text));
  });
  // One end-of-document return is in reading order. Repeated interactive footer links
  // would otherwise all be appended after the entire body in the structure tree.
  const back = document.createElement('p'), backLink = document.createElement('a');
  backLink.href = '#report-sections'; backLink.textContent = 'Return to section index'; back.append(backLink); main.append(back);
  return { ...model, title: model.title === 'MicrobeTrace investigation record' ? 'MicrobeTrace Reproducibility Report' : model.title, root: modelNode(main) as ReportElement };
}
