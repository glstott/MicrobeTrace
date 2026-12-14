export interface AnnotationPoint { x: number; y: number; }
export type AnnotationPosition = Record<string, string | number>;
export type AnnotationAnchor =
  | { kind: 'fixed'; x: number; y: number }
  | { kind: 'item'; key: string; offset: AnnotationPoint }
  | { kind: 'position'; value: AnnotationPosition };
export interface VisualizationAnnotation {
  id: string;
  surface: string;
  context: string;
  text: string;
  fontSize: number;
  color: string;
  width: number;
  anchor: AnnotationAnchor;
}
export interface AnnotationState {
  version: 1;
  records: VisualizationAnnotation[];
  viewSettings: Record<string, unknown>;
}
export interface AnnotationItem { key: string; label: string; point: AnnotationPoint; }
export interface AnnotationAdapter {
  view: object;
  surfaceKey: string;
  surface(): Element | null;
  context(): unknown;
  items(): AnnotationItem[];
  resolveItem?(key: string): AnnotationItem | null;
  project(value: AnnotationPosition): AnnotationPoint | null;
  unproject(point: AnnotationPoint): AnnotationPosition | null;
}
export const emptyAnnotationState = (): AnnotationState => ({ version: 1, records: [], viewSettings: {} });

/** Arrays retain semantic order; object insertion order and runtime identity do not matter. */
export function annotationContext(value: unknown): string {
  const canonical = (v: any): any => v instanceof Date ? v.toISOString()
    : Array.isArray(v) ? v.map(canonical)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, canonical(v[k])])) : v;
  return JSON.stringify(canonical(value));
}
export function annotationId(): string {
  return globalThis.crypto?.randomUUID?.() ?? 'note-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}
export function normalizeAnnotations(value: unknown): AnnotationState {
  const input = value as Partial<AnnotationState>;
  if (!input || input.version !== 1) return emptyAnnotationState();
  const ids = new Set<string>();
  const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const records = (Array.isArray(input.records) ? input.records : []).filter((r: any) => {
    if (!r || typeof r.id !== 'string' || ids.has(r.id) || typeof r.surface !== 'string' || typeof r.context !== 'string'
      || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 20000 || !finite(r.fontSize) || r.fontSize < 6 || r.fontSize > 144
      || !finite(r.width) || r.width < 24 || r.width > 4000 || !/^#[\da-f]{6}$/i.test(r.color)) return false;
    const a = r.anchor;
    const valid = a?.kind === 'fixed' ? finite(a.x) && finite(a.y)
      : a?.kind === 'item' ? typeof a.key === 'string' && finite(a.offset?.x) && finite(a.offset?.y)
      : a?.kind === 'position' && a.value && typeof a.value === 'object' && Object.values(a.value).every(v => typeof v === 'string' || finite(v));
    if (valid) ids.add(r.id);
    return valid;
  });
  return { version: 1, records: records.map(r => JSON.parse(JSON.stringify(r))),
    viewSettings: input.viewSettings && typeof input.viewSettings === 'object' && !Array.isArray(input.viewSettings)
      ? JSON.parse(JSON.stringify(input.viewSettings)) : {} };
}

/** One layout for SVG, canvas and editor hit areas; respects explicit newlines and long words. */
export function annotationLines(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (const token of paragraph.match(/\S+\s*|\s+/gu) || ['']) {
      if (line && measure(line + token) > width) { lines.push(line.trimEnd()); line = ''; }
      for (const char of token) {
        if (line && measure(line + char) > width) { lines.push(line.trimEnd()); line = ''; }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
