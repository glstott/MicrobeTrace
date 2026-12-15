import { DEFAULT_HULL_POLYGON_APPEARANCE } from '@app/contactTraceCommonServices/analytical-hulls-appearance.model';
import { CytoscapeHullOverlayAdapter } from './cytoscape-hull-overlay.adapter';
import { SigmaNetworkRendererAdapter } from './sigma-network-renderer.adapter';

describe('Analytical polygon rendering', () => {
  const appearance = { ...DEFAULT_HULL_POLYGON_APPEARANCE, fillOpacity: .4, borderOpacity: .8,
    borderWidth: 4, padding: 28, borderColor: '#000000' };
  const group = () => ({ id: 'group', label: 'Group', color: '#ff0000', opacity: .5, nodeIds: ['A'], appearance: { ...appearance } });
  const observe = (context: CanvasRenderingContext2D) => ({
    fills: spyOn(context, 'fill').and.callFake(() => { snapshots.push(['fill', context.globalAlpha, context.fillStyle]); }),
    strokes: spyOn(context, 'stroke').and.callFake(() => { snapshots.push(['stroke', context.globalAlpha, context.strokeStyle, context.lineWidth]); }),
  });
  let snapshots: any[][];
  beforeEach(() => snapshots = []);
  it('applies Sigma fill, border and padding and skips a zero-width border', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff0000') as any;
    const context = document.createElement('canvas').getContext('2d')!, spies = observe(context);
    adapter.renderer = { graphToViewport: point => point };
    adapter.groupLayer = document.createElement('canvas'); adapter.showGroupHulls = true; adapter.showGroupLabels = false;
    adapter.prepareOverlayCanvas = () => ({ context });
    const polygon = { ...group(), nodeIds: [], points: [{ x: 10, y: 10 }], center: { x: 10, y: 10 } };
    adapter.groupHulls = [polygon];
    expect(adapter.viewportHullPolygon(polygon)[0].x).toBe(44);
    adapter.drawGroupHulls();
    expect(snapshots).toEqual([['fill', .2, '#ff0000'], ['stroke', .4, '#000000', 4]]);
    polygon.appearance.borderWidth = 0; adapter.drawGroupHulls();
    expect(spies.strokes).toHaveBeenCalledTimes(1);
  });
  it('applies the same style to compatibility polygons and refreshes cached appearance without moving nodes', () => {
    const host = document.createElement('div'); document.body.appendChild(host);
    const node = { length: 1, visible: () => true, renderedOuterWidth: () => 10, renderedPosition: () => ({ x: 50, y: 50 }) };
    const cy = { destroyed: () => false, nodes: () => [], getElementById: () => node, on: () => {}, off: () => {} } as any;
    let current = group();
    const adapter = new CytoscapeHullOverlayAdapter(cy, host, () => [current], () => {}, () => {}, () => true,
      () => ({ show: false, size: 12, position: 'above' })) as any;
    try {
      const context = adapter.canvas.getContext('2d'), spies = observe(context);
      adapter.draw();
      expect(snapshots).toEqual([['fill', .2, '#ff0000'], ['stroke', .4, '#000000', 4]]);
      const x = adapter.polygons[0].points[0].x;
      current = { ...group(), appearance: { ...appearance, borderWidth: 0, padding: 8 } };
      adapter.refresh(); adapter.draw();
      expect(spies.strokes).toHaveBeenCalledTimes(1);
      expect(Math.abs(adapter.polygons[0].points[0].x - 50)).toBeLessThan(Math.abs(x - 50));
      expect(node.renderedPosition()).toEqual({ x: 50, y: 50 });
    } finally { adapter.destroy(); host.remove(); }
  });
});
