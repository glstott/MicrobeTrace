import { figureTextTables } from './investigation-figure-description';
import { InvestigationFigure, InvestigationFigureEvidence, investigationFigureSummary } from './investigation-state';

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Accessible companion to an unchanged original; uses only this figure's historical inputs. */
export function investigationImageRecord(figure: InvestigationFigure, evidence?: InvestigationFigureEvidence): { html: string; text: string } {
  const tables = figureTextTables(investigationFigureSummary(figure), evidence);
  const title = figure.title?.trim() || figure.view;
  const text = [title, figure.caption, `Original filename: ${figure.filename}`, `Image SHA-256: ${figure.sha256}`,
    `Exported: ${figure.exportedAt}`, `Captured input checksum: ${figure.context.inputChecksum}`,
    ...tables.flatMap(table => [table.title, table.description || '', table.headers.join('\t'), ...table.rows.map(row => row.join('\t'))])].join('\n\n');
  return { text, html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} — image and description</title><style>
body{font:16px/1.6 system-ui;color:#203345;background:#fff;max-width:1100px;margin:auto;padding:24px;overflow-wrap:anywhere}h1,h2{color:#173d55}a{color:#145976}img{max-width:100%;height:auto}figure{margin:0}figcaption{white-space:pre-wrap;margin:16px 0}.scroll{overflow:auto}table{border-collapse:collapse;min-width:400px;width:100%;font-size:14px}caption{text-align:left;font-weight:600;padding:10px 0}td,th{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #ccd5df}thead th{background:#edf3f6}a:focus-visible,[tabindex]:focus-visible{outline:3px solid #145976;outline-offset:3px}</style></head><body><main><h1>${escape(title)}</h1>
<p>This package preserves the original image and its description. Share them together. It is not a reopenable investigation or a compliance certification; use an investigation bundle for the complete analysis.</p>
<figure><img src="${figure.dataUrl}" alt="Exported ${escape(figure.view)}. Read the full caption and historical data below." aria-describedby="image-caption"><figcaption id="image-caption" lang="${escape(figure.captionLanguage || 'en')}">${escape(figure.caption)}</figcaption></figure>
<h2>Readable historical data and key</h2><p>Shared-filter membership may differ from the image's camera or pane-specific population. Source memberships list all contributors, not whether each passed its analytical rules.</p>
${tables.map((table,index) => `<div class="scroll" role="region" tabindex="0" aria-labelledby="key-${index}"><table><caption id="key-${index}">${escape(table.title)}</caption><thead><tr>${table.headers.map(header => `<th scope="col">${escape(header)}</th>`).join('')}</tr></thead><tbody>${table.rows.map(row => `<tr>${row.map((cell,c) => (table.rowHeaderColumns || (table.headers.length > 1 ? [0] : [])).includes(c) ? `<th scope="row">${escape(cell)}</th>` : `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${table.description ? `<p>${escape(table.description)}</p>` : ''}`).join('')}
<h2>Image record</h2><p>Original filename: ${escape(figure.filename)}<br>Image SHA-256: ${escape(figure.sha256)}<br>Exported: ${escape(figure.exportedAt)}<br>Captured input SHA-256: ${escape(figure.context.inputChecksum)}</p></main></body></html>` };
}
