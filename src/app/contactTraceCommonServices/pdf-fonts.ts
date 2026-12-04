import type { ReportDocumentModel, ReportNode } from './investigation-report-model';

interface FontFace { name: string; supports(character: string): boolean }
export interface PdfFontRun { text: string; bold?: boolean; font?: string; [key: string]: any }
export class PdfUnsupportedTextError extends Error {
  constructor(public readonly characters: string[], context: string) {
    const codes = characters.slice(0, 5).map(character => `U+${character.codePointAt(0)!.toString(16).toUpperCase()}`).join(', ');
    super(`The PDF fonts cannot display ${codes} in “${context.slice(0, 80)}”. No PDF was downloaded. Use the HTML report or save a standalone session to retain the exact text.`);
    this.name = 'PdfUnsupportedTextError';
  }
}

const assets = new Map<string, Promise<Uint8Array>>();
function fontBytes(filename: string): Promise<Uint8Array> {
  if (!assets.has(filename)) {
    const pending = fetch(new URL(`assets/fonts/pdf/${filename}`, document.baseURI)).then(async response => {
      if (!response.ok) throw new Error('A bundled PDF font could not be loaded. Try again, or save the HTML report or a standalone session.');
      return new Uint8Array(await response.arrayBuffer());
    }).catch(error => { assets.delete(filename); throw error; });
    assets.set(filename, pending);
  }
  return assets.get(filename)!;
}

export class PdfFonts {
  constructor(private faces: FontFace[]) {}
  split<T extends PdfFontRun>(run: T): Array<T & { font: string }> {
    const result: Array<T & { font: string }> = [];
    for (const character of Array.from(run.text)) {
      const previous = result[result.length - 1];
      const primary = run.bold ? this.faces[1] : this.faces[0];
      const face = /[\n\r\t]/.test(character) ? primary :
        (/\p{Mark}/u.test(character) && this.faces.find(face => face.name === previous?.font && face.supports(character))) ||
        (primary.supports(character) ? primary : this.faces.slice(2).find(face => face.supports(character)));
      if (!face) throw new PdfUnsupportedTextError([character], run.text);
      if (previous?.font === face.name) previous.text += character;
      else result.push({ ...run, text: character, font: face.name });
    }
    return result;
  }
}

/** PDFKit 0.20.2 exposes its already-parsed fontkit face here; do not parse each font twice. */
function register(doc: any, name: string, bytes: Uint8Array): FontFace {
  doc.registerFont(name, bytes); doc.font(name);
  const font = doc._font?.font;
  if (typeof font?.hasGlyphForCodePoint !== 'function') throw new Error('The PDF font coverage could not be checked. No PDF was generated.');
  return { name, supports: character => font.hasGlyphForCodePoint(character.codePointAt(0)) };
}

export async function preparePdfFonts(doc: any, model: ReportDocumentModel, bundled: Record<string, string>): Promise<PdfFonts> {
  const faces = [['Report', 'Roboto-Regular.ttf'], ['ReportBold', 'Roboto-Medium.ttf']].map(([name, file]) =>
    register(doc, name, Uint8Array.from(atob(bundled[file]), character => character.charCodeAt(0))));
  const texts: string[] = [];
  const visit = (node: ReportNode) => {
    if (node.kind === 'text') texts.push(node.text.replace(/\r\n?/g, '\n').replace(/\t/g, '    '));
    else node.children.forEach(visit);
  };
  visit(model.root);
  const characters = Array.from(new Set(texts.flatMap(text => Array.from(text)).filter(character => character !== '\n')));
  const missing = () => characters.filter(character => !faces[0].supports(character) || !faces[1].supports(character))
    .filter(character => !faces.slice(2).some(face => face.supports(character)));
  if (missing().length) faces.push(register(doc, 'ReportSymbols', await fontBytes('NotoSansSymbols2-Regular.ttf')));
  if (missing().some(character => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(character))) {
    faces.push(register(doc, 'ReportCjk', await fontBytes('NotoSansCJKsc-Regular.otf')));
  }
  const unsupported = missing();
  if (unsupported.length) throw new PdfUnsupportedTextError(unsupported, texts.find(text => unsupported.some(character => text.includes(character))) || 'report text');
  return new PdfFonts(faces);
}
