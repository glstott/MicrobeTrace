import { SigmaNetworkRendererAdapter } from './sigma-network-renderer.adapter';
import { CytoscapeHullOverlayAdapter } from './cytoscape-hull-overlay.adapter';

describe('Overlapping boundary pointer gestures', () => {
  const rectangle = (size: number) => [{ x: 0, y: 0 }, { x: size, y: 0 }, { x: size, y: size }, { x: 0, y: size }];
  const group = (id: string) => ({ id, label: id, nodeIds: [], color: '#ff0000', opacity: 1 });
  (['sigma', 'cytoscape'] as const).forEach(renderer => {
    let adapter: any, inspect: jasmine.Spy, choose: jasmine.Spy, nodeHit: boolean;
    const gesture = (end = 20) => {
      if (renderer === 'sigma') {
        adapter.startHullDrag({ event: { x: 20, y: 20, original: new MouseEvent('mousedown', { button: 0 }) }, preventSigmaDefault: () => {} });
        adapter.finishHullDrag({ event: { x: end, y: 20 }, preventSigmaDefault: () => {} });
      } else {
        adapter.down(new PointerEvent('pointerdown', { clientX: 20, clientY: 20, button: 0 }));
        adapter.up(new PointerEvent('pointerup', { clientX: end, clientY: 20, button: 0 }));
      }
    };
    beforeEach(() => {
      inspect = jasmine.createSpy('inspect'); choose = jasmine.createSpy('choose'); nodeHit = false;
      const host = document.createElement('div');
      if (renderer === 'sigma') {
        adapter = new SigmaNetworkRendererAdapter(host, '#ff0000', { onGroupInspect: inspect, onGroupsInspect: choose }) as any;
        adapter.renderer = { viewportToGraph: point => point, kill: () => {} };
        adapter.groupHulls = [{ ...group('large'), points: rectangle(100) }, { ...group('small'), points: rectangle(50) }];
        adapter.viewportHullPolygon = group => group.points;
        ['syncDraggedNodePositions', 'rebuildGroupHulls', 'drawGroupHulls', 'scheduleProjectionRefresh', 'updateInteractiveCursor'].forEach(method => adapter[method] = () => {});
      } else {
        const cy = { destroyed: () => false, on: () => {}, off: () => {}, zoom: () => 1,
          nodes: () => ({ filter: () => ({ first: () => ({ length: nodeHit ? 1 : 0, data: () => false }) }) }) } as any;
        adapter = new CytoscapeHullOverlayAdapter(cy, host, () => [], inspect, () => {}, () => true, undefined, choose) as any;
        adapter.polygons = [{ group: group('large'), points: rectangle(100) }, { group: group('small'), points: rectangle(50) }];
      }
    });
    afterEach(() => adapter.destroy());
    it(renderer + ' offers all hit boundaries without silently inspecting the smallest', () => {
      gesture(); expect(choose).toHaveBeenCalledOnceWith(['small', 'large']); expect(inspect).not.toHaveBeenCalled();
    });
    it(renderer + ' keeps single-boundary inspection and does not open the chooser after a drag', () => {
      if (renderer === 'sigma') adapter.groupHulls.splice(1); else adapter.polygons.splice(1);
      gesture(); expect(inspect).toHaveBeenCalledOnceWith('large');
      inspect.calls.reset(); gesture(40); expect(choose).not.toHaveBeenCalled(); expect(inspect).not.toHaveBeenCalled();
    });
    if (renderer === 'cytoscape') it('preserves ordinary record clicks above overlapping boundaries', () => {
      nodeHit = true; gesture(); expect(choose).not.toHaveBeenCalled(); expect(inspect).not.toHaveBeenCalled();
    });
  });
});
