import { AnnotationAdapter, AnnotationPoint, VisualizationAnnotation, annotationContext, annotationLines } from './annotation.model';

export interface AnnotationExportGeometry {
  width: number; height: number;
  /** Project a native data coordinate into final logical output coordinates. */
  project?: (point: AnnotationPoint) => AnnotationPoint;
  /** Viewport-to-output transform, when the export does not cover the viewport. */
  fromViewport?: (point: AnnotationPoint) => AnnotationPoint;
  plot?: { x: number; y: number; width: number; height: number };
}
export interface AnnotationSurface {
  adapter: AnnotationAdapter;
  records(): VisualizationAnnotation[];
  point(record: VisualizationAnnotation): AnnotationPoint | null;
  exportPoint?(record: VisualizationAnnotation, geometry: AnnotationExportGeometry): AnnotationPoint | null;
}
const surfaces = new Set<AnnotationSurface>();
let nextSurface = 0;
let nextClip = 0;
const ns = 'http://www.w3.org/2000/svg';
export function registerAnnotationSurface(surface: AnnotationSurface): () => void {
  surfaces.add(surface);
  return () => surfaces.delete(surface);
}
export function markAnnotationSurface(element: Element): void {
  if (!element.hasAttribute('data-annotation-surface')) element.setAttribute('data-annotation-surface', 'surface-' + ++nextSurface);
}
function findSurface(view: object | Element): AnnotationSurface | undefined {
  return Array.from(surfaces).find(s => s.adapter.view === view || s.adapter.surface() === view);
}
function measure(fontSize: number): (s: string) => number {
  const context = document.createElement('canvas').getContext('2d');
  if (context) context.font = fontSize + 'px Arial, sans-serif';
  return s => context?.measureText(s).width ?? Array.from(s).length * fontSize * .6;
}
export function annotationSvgLayer(surface: AnnotationSurface, geometry: AnnotationExportGeometry): SVGGElement {
  const group = document.createElementNS(ns, 'g');
  group.setAttribute('data-annotation-export', '');
  const clipId = 'annotation-export-clip-' + ++nextClip;
  const defs = document.createElementNS(ns, 'defs'), clip = document.createElementNS(ns, 'clipPath'), clipRect = document.createElementNS(ns, 'rect');
  const area = geometry.plot ?? { x: 0, y: 0, width: geometry.width, height: geometry.height };
  clip.id = clipId; clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
  Object.entries(area).forEach(([key, value]) => clipRect.setAttribute(key, String(value)));
  clip.appendChild(clipRect); defs.appendChild(clip); group.appendChild(defs); group.setAttribute('clip-path', 'url(#' + clipId + ')');
  const element = surface.adapter.surface();
  const bounds = element?.getBoundingClientRect();
  const context = annotationContext(surface.adapter.context());
  for (const note of surface.records().filter(n => n.context === context)) {
    let point: AnnotationPoint | null;
    if (note.anchor.kind === 'fixed') point = { x: (geometry.plot?.x || 0) + note.anchor.x * (geometry.plot?.width ?? geometry.width), y: (geometry.plot?.y || 0) + note.anchor.y * (geometry.plot?.height ?? geometry.height) };
    else if (surface.exportPoint) point = surface.exportPoint(note, geometry);
    else {
      point = surface.point(note);
      if (point) point = geometry.fromViewport?.(point) ?? { x: point.x * geometry.width / (bounds?.width || geometry.width), y: point.y * geometry.height / (bounds?.height || geometry.height) };
    }
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', String(point.x)); text.setAttribute('y', String(point.y + note.fontSize));
    text.setAttribute('font-family', 'Arial, sans-serif'); text.setAttribute('font-size', String(note.fontSize)); text.setAttribute('fill', note.color);
    text.setAttribute('aria-label', note.text);
    annotationLines(note.text, note.width, measure(note.fontSize)).forEach((line, i) => {
      const span = document.createElementNS(ns, 'tspan');
      span.setAttribute('x', String(point!.x)); span.setAttribute('dy', i ? String(note.fontSize * 1.2) : '0');
      span.textContent = line; text.appendChild(span);
    });
    group.appendChild(text);
  }
  return group;
}
export function annotateSvgNode(svg: SVGSVGElement, view: object | Element, geometry?: AnnotationExportGeometry): SVGSVGElement {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const surface = findSurface(view);
  if (!surface) return clone;
  clone.querySelectorAll('[data-annotation-export]').forEach(n => n.remove());
  const box = svg.viewBox?.baseVal;
  const w = box?.width || parseFloat(svg.getAttribute('width') || '') || svg.getBoundingClientRect().width;
  const h = box?.height || parseFloat(svg.getAttribute('height') || '') || svg.getBoundingClientRect().height;
  clone.style.overflow = 'hidden';
  clone.appendChild(annotationSvgLayer(surface, geometry ?? { width: w, height: h }));
  return clone;
}
export function annotateSvgString(text: string, view: object | Element, geometry?: AnnotationExportGeometry): string {
  if (!findSurface(view)) return text;
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement as unknown as SVGSVGElement;
  if (svg.localName !== 'svg') return text;
  return new XMLSerializer().serializeToString(annotateSvgNode(svg, view, geometry));
}
export async function paintAnnotations(canvas: HTMLCanvasElement, view: object | Element, geometry?: AnnotationExportGeometry): Promise<void> {
  const surface = findSurface(view);
  if (!surface) return;
  const bounds = surface.adapter.surface()?.getBoundingClientRect();
  const g = geometry ?? { width: bounds?.width || canvas.width, height: bounds?.height || canvas.height };
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('xmlns', ns); svg.setAttribute('width', String(g.width)); svg.setAttribute('height', String(g.height));
  svg.appendChild(annotationSvgLayer(surface, g));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = reject; image.src = url; });
    const context = canvas.getContext('2d');
    if (context) {
      context.save(); context.setTransform(1, 0, 0, 1, 0, 0);
      context.drawImage(image, 0, 0, canvas.width, canvas.height); context.restore();
    }
  } finally { URL.revokeObjectURL(url); }
}
export async function annotateImage(dataUrl: string, view: object, geometry?: AnnotationExportGeometry, type = 'image/png'): Promise<string> {
  if (!findSurface(view)) return dataUrl;
  if (dataUrl.startsWith('data:image/svg+xml')) {
    const comma = dataUrl.indexOf(',');
    const text = dataUrl.slice(0, comma).includes(';base64') ? atob(dataUrl.slice(comma + 1)) : decodeURIComponent(dataUrl.slice(comma + 1));
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(annotateSvgString(text, view, geometry));
  }
  const image = new Image();
  await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = reject; image.src = dataUrl; });
  const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  await paintAnnotations(canvas, view, geometry);
  return canvas.toDataURL(type);
}
export function domAnnotationGeometry(view: object, container: Element): AnnotationExportGeometry | undefined {
  const bounds = findSurface(view)?.adapter.surface()?.getBoundingClientRect(), outer = container.getBoundingClientRect();
  if (!bounds) return undefined;
  const x = bounds.left - outer.left, y = bounds.top - outer.top;
  return { width: outer.width, height: outer.height, plot: { x, y, width: bounds.width, height: bounds.height }, fromViewport: p => ({ x: p.x + x, y: p.y + y }) };
}
export function cytoscapeAnnotationGeometry(cy: any, width: number, height: number, padding = 0): AnnotationExportGeometry {
  const bb = cy.elements(':visible').boundingBox(), pan = cy.pan(), zoom = cy.zoom();
  const sx = (width - padding * 2) / (bb.w || 1), sy = (height - padding * 2) / (bb.h || 1);
  return { width, height, fromViewport: p => ({ x: ((p.x - pan.x) / zoom - bb.x1) * sx + padding, y: ((p.y - pan.y) / zoom - bb.y1) * sy + padding }) };
}
export function annotateCytoscapeSvg(text: string, view: object, cy: any, padding = 0): string {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  return annotateSvgString(text, view, cytoscapeAnnotationGeometry(cy, parseFloat(root.getAttribute('width') || '1'), parseFloat(root.getAttribute('height') || '1'), padding));
}
/** Called only on html2canvas's detached clone: the live page never flashes export layers. */
export function prepareAnnotationCapture(doc: Document): void {
  doc.querySelectorAll('app-visualization-annotations').forEach(e => e.remove());
  for (const surface of surfaces) {
    const source = surface.adapter.surface();
    const key = source?.getAttribute('data-annotation-surface');
    if (!source || !key) continue;
    const target = doc.querySelector('[data-annotation-surface="' + key + '"]');
    if (!target) continue;
    const bounds = source.getBoundingClientRect();
    if (!bounds.width || !bounds.height) continue;
    if (target.namespaceURI === ns) {
      const box = (source as SVGSVGElement).viewBox?.baseVal;
      const group = annotationSvgLayer(surface, { width: bounds.width, height: bounds.height });
      if (box?.width) group.setAttribute('transform', `translate(${box.x} ${box.y}) scale(${box.width / bounds.width} ${box.height / bounds.height})`);
      target.appendChild(group);
      continue;
    }
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(bounds.width)); svg.setAttribute('height', String(bounds.height));
    svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;overflow:hidden;z-index:1000';
    svg.appendChild(annotationSvgLayer(surface, { width: bounds.width, height: bounds.height }));
    if (getComputedStyle(source).position === 'static') (target as HTMLElement).style.position = 'relative';
    target.appendChild(svg);
  }
}
