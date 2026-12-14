import { AnnotationAdapter, VisualizationAnnotation, annotationContext } from './annotation.model';
import { annotateSvgNode, annotationSvgLayer, cytoscapeAnnotationGeometry, paintAnnotations, prepareAnnotationCapture, registerAnnotationSurface } from './annotation-export';

describe('annotation export geometry and composition', () => {
  let host: HTMLDivElement, unregister: () => void, note: VisualizationAnnotation, adapter: AnnotationAdapter;
  beforeEach(() => {
    host = document.createElement('div'); host.style.cssText = 'width:200px;height:100px'; document.body.appendChild(host);
    note = { id: 'a', surface: 'test', context: annotationContext({ kind: 'test' }), text: '<script> & notes', fontSize: 16, color: '#000000', width: 180, anchor: { kind: 'fixed', x: .25, y: .25 } };
    adapter = { view: {}, surfaceKey: 'test', surface: () => host, context: () => ({ kind: 'test' }), items: () => [], project: () => null, unproject: () => null };
    unregister = registerAnnotationSurface({ adapter, records: () => [note], point: () => null });
  });
  afterEach(() => { unregister(); host.remove(); });
  it('places fixed notes within the final plot rectangle without scaling the font', () => {
    const layer = annotationSvgLayer({ adapter, records: () => [note], point: () => null }, { width: 800, height: 500, plot: { x: 20, y: 40, width: 400, height: 200 } });
    const text = layer.querySelector('text')!;
    expect(text.getAttribute('x')).toBe('120'); expect(text.getAttribute('y')).toBe('106');
    expect(text.getAttribute('font-size')).toBe('16');
    expect(layer.querySelector('script')).toBeNull(); expect(text.textContent).toContain('<script>');
  });
  it('clones source SVG and never mutates the live chart', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', '200'); svg.setAttribute('height', '100');
    const output = annotateSvgNode(svg, adapter.view);
    expect(output.querySelectorAll('[data-annotation-export]').length).toBe(1);
    expect(svg.children.length).toBe(0);
  });
  it('omits notes from other plot contexts', () => {
    note.context = 'different';
    expect(annotationSvgLayer({ adapter, records: () => [note], point: () => null }, { width: 200, height: 100 }).querySelector('text')).toBeNull();
  });
  it('projects existing full-graph bounds independently of the current camera', () => {
    const cy = { elements: () => ({ boundingBox: () => ({ x1: 100, y1: 200, w: 300, h: 150 }) }), pan: () => ({ x: 10, y: 20 }), zoom: () => 2 };
    const g = cytoscapeAnnotationGeometry(cy, 620, 320, 10);
    expect(g.fromViewport!({ x: 210, y: 420 })).toEqual({ x: 10, y: 10 });
    expect(g.fromViewport!({ x: 810, y: 720 })).toEqual({ x: 610, y: 310 });
  });
  it('draws a high-resolution layer once without inheriting the renderer transform', async () => {
    note.text = 'X';
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 200;
    const ctx = canvas.getContext('2d')!; ctx.scale(2, 2);
    await paintAnnotations(canvas, adapter.view, { width: 200, height: 100 });
    expect(ctx.getTransform().a).toBe(2);
    const pixels = ctx.getImageData(100, 50, 40, 40).data;
    expect(Array.from(pixels).some((v, i) => i % 4 === 3 && v > 0)).toBeTrue();
  });
  it('does not change the live DOM when preparing a detached capture', () => {
    host.setAttribute('data-annotation-surface', 'test-surface');
    const doc = document.implementation.createHTMLDocument('capture');
    doc.body.innerHTML = '<div data-annotation-surface="test-surface"></div><app-visualization-annotations></app-visualization-annotations>';
    prepareAnnotationCapture(doc);
    expect(doc.querySelectorAll('[data-annotation-export]').length).toBe(1);
    expect(doc.querySelector('app-visualization-annotations')).toBeNull();
    expect(host.children.length).toBe(0);
  });
});
