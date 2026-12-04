import {
  applySigmaIconCanvasTransform,
  assignSigmaOverviewPositions,
  clipSigmaEdgeSegment,
  selectSigmaLayoutBackbone,
  SigmaNetworkRendererAdapter,
} from './sigma-network-renderer.adapter';

describe('Sigma network renderer adapter', () => {
  it('skips detached or hidden renderer containers without losing the camera, then resumes at usable dimensions',()=>{
    const container=document.createElement('div');container.style.cssText='width:300px;height:200px';document.body.append(container);
    const adapter:any=Object.create(SigmaNetworkRendererAdapter.prototype),reset=jasmine.createSpy('reset'),resize=jasmine.createSpy('resize');
    Object.assign(adapter,{container,renderer:{resize,getCamera:()=>({reset})}});
    for(const method of ['drawGeographicOverlay','drawGroupHulls','drawEdgeOverlays','drawNodeFeatures','drawEdgeLabels','drawSelectionBox','scheduleProjectionRefresh'])adapter[method]=jasmine.createSpy(method);
    container.style.display='none';expect(()=>{adapter.resize();adapter.fit();}).not.toThrow();expect(resize).not.toHaveBeenCalled();expect(reset).not.toHaveBeenCalled();
    container.style.display='block';adapter.resize();adapter.fit();expect(resize).toHaveBeenCalledTimes(2);expect(reset).toHaveBeenCalledTimes(1);
    container.remove();adapter.resize();adapter.fit();expect(resize).toHaveBeenCalledTimes(2);expect(reset).toHaveBeenCalledTimes(1);
  });
  it('keeps group labels opaque and readable independently of hull opacity', () => {
    const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 100;
    const context = canvas.getContext('2d')!;
    const adapter: any = Object.create(SigmaNetworkRendererAdapter.prototype);
    Object.assign(adapter, {
      renderer: { graphToViewport: point => point }, groupLayer: canvas,
      prepareOverlayCanvas: () => ({ context }), showGroupHulls: true, showGroupLabels: true,
      groupLabelSize: 20, groupLabelPosition: 'center',
      viewportHullPolygon: () => [{ x: 10, y: 10 }, { x: 190, y: 10 }, { x: 190, y: 90 }, { x: 10, y: 90 }],
    });
    for (const opacity of [0, 0.5, 1]) {
      context.clearRect(0, 0, 200, 100);
      adapter.groupHulls = [{ center: { x: 100, y: 50 }, label: 'Group', color: '#ff0000', opacity }];
      adapter.drawGroupHulls();
      // The top strip of the label backing is white even over colored hulls.
      expect(Array.from(context.getImageData(99, 39, 1, 1).data)).withContext(`opacity ${opacity}`).toEqual([255, 255, 255, 255]);
      const pixels = context.getImageData(60, 40, 80, 20).data;
      let darkOpaquePixels = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 23 && pixels[i + 1] === 61 && pixels[i + 2] === 85 && pixels[i + 3] === 255) darkOpaquePixels++;
      }
      expect(darkOpaquePixels).withContext(`opacity ${opacity}`).toBeGreaterThan(10);
      expect(context.globalAlpha).toBe(1);
    }
  });
  it('frames a singleton as a small node instead of a viewport-filling disk', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff2d55');
    const graph = adapter.getGraph() as any;
    graph.addNode('F', { x: 480, y: 330, size: 9 });
    const bounds = (adapter as any).resolveGraphBounds();
    const span = Math.max(bounds.x[1] - bounds.x[0], bounds.y[1] - bounds.y[0]);
    expect(18 / span).toBeLessThan(0.1);
    expect((bounds.x[0] + bounds.x[1]) / 2).toBe(480);
    expect((bounds.y[0] + bounds.y[1]) / 2).toBe(330);
    expect(graph.getNodeAttribute('F', 'x')).toBe(480);
    expect(graph.getNodeAttribute('F', 'y')).toBe(330);
    adapter.destroy();
  });
  it('keeps nearly coincident nodes from becoming an oversized solid-color view', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff2d55');
    const graph = adapter.getGraph() as any;
    graph.addNode('A', { x: 10, y: 20, size: 9 });
    graph.addNode('B', { x: 10.001, y: 20.001, size: 9 });
    const bounds = (adapter as any).resolveGraphBounds();
    const span = Math.max(bounds.x[1] - bounds.x[0], bounds.y[1] - bounds.y[0]);
    expect(18 / span).toBeLessThan(0.1);
    expect(bounds.x[0]).toBeLessThan(10);
    expect(bounds.x[1]).toBeGreaterThan(10.001);
    adapter.destroy();
  });
  it('keeps singleton framing stable when normal node-size styling changes', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff2d55');
    const graph = adapter.getGraph() as any;
    graph.addNode('F', { x: 480, y: 330, size: 9 });
    const original = (adapter as any).resolveGraphBounds();
    graph.setNodeAttribute('F', 'size', 18);
    expect((adapter as any).resolveGraphBounds()).toEqual(original);
    adapter.destroy();
  });
  it('preserves the existing framing of normally spaced and collinear nodes', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff2d55');
    const graph = adapter.getGraph() as any;
    graph.addNode('A', { x: 0, y: 0, size: 9 });
    graph.addNode('B', { x: 200, y: 0, size: 9 });
    expect((adapter as any).resolveGraphBounds()).toEqual({ x: [0, 200], y: [-0.5, 0.5] });
    adapter.destroy();
  });
  it('flips custom SVG paths upright while centering them on the Sigma canvas', () => {
    const context = {
      translate: jasmine.createSpy('translate'),
      scale: jasmine.createSpy('scale'),
    } as Pick<CanvasRenderingContext2D, 'translate' | 'scale'>;

    applySigmaIconCanvasTransform(context, { x: 120, y: 80 }, 0.5, {
      width: 300,
      height: 200,
    });

    expect(context.translate).toHaveBeenCalledWith(120, 80);
    expect(context.scale).toHaveBeenCalledOnceWith(0.5, -0.5);
    expect(context.translate).toHaveBeenCalledWith(-150, -100);
  });

  it('clips supplemental straight edges to node boundaries', () => {
    const horizontal = clipSigmaEdgeSegment(
      { x: 0, y: 0, radius: 10, shape: 'circle' },
      { x: 100, y: 0, radius: 20, shape: 'circle' },
    );
    const diagonalSquare = clipSigmaEdgeSegment(
      { x: 0, y: 0, radius: 10, shape: 'square' },
      { x: 100, y: 100, radius: 10, shape: 'square' },
    );
    const covered = clipSigmaEdgeSegment(
      { x: 0, y: 0, radius: 10, shape: 'circle' },
      { x: 15, y: 0, radius: 10, shape: 'circle' },
    );

    expect(horizontal).toEqual({
      source: { x: 10, y: 0 },
      target: { x: 80, y: 0 },
    });
    expect(diagonalSquare!.source.x).toBeCloseTo(10, 6);
    expect(diagonalSquare!.source.y).toBeCloseTo(10, 6);
    expect(diagonalSquare!.target.x).toBeCloseTo(90, 6);
    expect(diagonalSquare!.target.y).toBeCloseTo(90, 6);
    expect(covered).toBeNull();
  });

  it('keeps small graph layouts exact while returning safe link copies', () => {
    const links = [{ id: 'a-b', source: 'a', target: 'b', distance: 0.1 }];

    const backbone = selectSigmaLayoutBackbone(links, 2);

    expect(backbone).toEqual(links);
    expect(backbone[0]).not.toBe(links[0]);
  });

  it('uses a compact distance-ranked backbone for dense graph layout', () => {
    const links: Array<{ id: string; source: string; target: string; distance: number }> = [];
    for (let source = 0; source < 80; source++) {
      for (let target = source + 1; target < 80; target++) {
        links.push({
          id: `${source}-${target}`,
          source: String(source),
          target: String(target),
          distance: Math.abs(source - target),
        });
      }
    }

    const backbone = selectSigmaLayoutBackbone(links, 3);
    const representedNodes = new Set(backbone.flatMap(link => [link.source, link.target]));
    const backboneDegree = new Map<string, number>();
    backbone.forEach(link => {
      backboneDegree.set(link.source, (backboneDegree.get(link.source) || 0) + 1);
      backboneDegree.set(link.target, (backboneDegree.get(link.target) || 0) + 1);
    });

    expect(links.length).toBeGreaterThan(2500);
    expect(backbone.length).toBeLessThan(links.length / 10);
    expect(representedNodes.size).toBe(80);
    expect(Math.max(...Array.from(backboneDegree.values()))).toBeLessThanOrEqual(6);
    expect(backbone.some(link => link.id === '0-1')).toBeTrue();
    expect(links[0].source).toBe('0');
  });

  it('separates five dense distance cohorts without changing graph membership', () => {
    const nodes = Array.from({ length: 100 }, (_value, index) => ({ id: String(index) }));
    const links: Array<{ id: string; source: string; target: string; distance: number }> = [];
    for (let source = 0; source < nodes.length; source++) {
      for (let target = source + 1; target < nodes.length; target++) {
        const sameCohort = Math.floor(source / 20) === Math.floor(target / 20);
        links.push({
          id: `${source}-${target}`,
          source: String(source),
          target: String(target),
          distance: sameCohort ? 0.1 : 1,
        });
      }
    }

    const result = assignSigmaOverviewPositions(nodes, links);

    expect(result).toEqual({ applied: true, cohortCount: 5, method: 'distance-cohorts' });
    expect(nodes.every(node => Number.isFinite((node as any).x) && Number.isFinite((node as any).y))).toBeTrue();
    expect(new Set(nodes.map(node => (node as any)._sigmaLayoutGroup)).size).toBe(5);
    expect(new Set(nodes.map(node =>
      `${(node as any)._sigmaLayoutAnchorX}:${(node as any)._sigmaLayoutAnchorY}`)).size).toBe(5);
    const firstCohort = nodes.slice(0, 20);
    const firstAnchor = {
      x: (firstCohort[0] as any)._sigmaLayoutAnchorX,
      y: (firstCohort[0] as any)._sigmaLayoutAnchorY,
    };
    const organicRadii = new Set(firstCohort.map(node => Math.round(Math.hypot(
      Number((node as any).x) - firstAnchor.x,
      Number((node as any).y) - firstAnchor.y,
    ))));
    expect(organicRadii.size).toBeGreaterThan(8);
    expect(nodes.length).toBe(100);
    expect(links.length).toBe(4950);
  });

  it('scales dense overview spacing with the configured link length', () => {
    const createGraph = () => {
      const nodes = Array.from({ length: 80 }, (_value, index) => ({ id: String(index) }));
      const links: Array<{ id: string; source: string; target: string; distance: number }> = [];
      for (let source = 0; source < nodes.length; source++) {
        for (let target = source + 1; target < nodes.length; target++) {
          links.push({
            id: `${source}-${target}`,
            source: String(source),
            target: String(target),
            distance: Math.floor(source / 20) === Math.floor(target / 20) ? 0.1 : 1,
          });
        }
      }
      return { nodes, links };
    };
    const compact = createGraph();
    const expanded = createGraph();

    assignSigmaOverviewPositions(compact.nodes, compact.links, null, 50);
    assignSigmaOverviewPositions(expanded.nodes, expanded.links, null, 100);

    const radius = (nodes: Array<Record<string, any>>) => Math.max(...nodes.map(node => (
      Math.hypot(Number(node.x), Number(node.y))
    )));
    expect(radius(expanded.nodes)).toBeGreaterThan(radius(compact.nodes) * 1.8);
  });

  it('severs view callbacks and DOM references when destroyed', () => {
    const container = document.createElement('div');
    container.appendChild(document.createElement('canvas'));
    const owner = { selectedNodeIds: new Set(['node-1']) };
    const adapter = new SigmaNetworkRendererAdapter(container, '#ff2d55', {
      onNodeSelectionChange: selectedNodeIds => {
        owner.selectedNodeIds = new Set(selectedNodeIds);
      },
    });

    adapter.destroy();

    expect(container.childElementCount).toBe(0);
    expect((adapter as any).callbacks).toEqual({});
    expect((adapter as any).container).not.toBe(container);
    expect(adapter.getRenderer()).toBeNull();
    expect(adapter.getGraph().order).toBe(0);
    expect(adapter.getDisplayGraph().order).toBe(0);
  });

  it('does not republish an unchanged programmatic selection', () => {
    const container = document.createElement('div');
    let callbackCount = 0;
    const adapter = new SigmaNetworkRendererAdapter(container, '#ff2d55', {
      onNodeSelectionChange: () => callbackCount++,
    });
    (adapter.getGraph() as any).addNode('node-1', { selected: false });

    adapter.selectNodes(['node-1']);
    adapter.selectNodes(['node-1']);

    expect(adapter.getSelectedNodeIds()).toEqual(['node-1']);
    expect(callbackCount).toBe(1);
  });

  it('repaints the WebGL drawing buffer synchronously before export', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff2d55');
    const refresh = jasmine.createSpy('refresh');
    (adapter as any).renderer = { refresh };

    adapter.refreshForExport();

    expect(refresh).toHaveBeenCalledOnceWith({
      partialGraph: { nodes: [], edges: [] },
      skipIndexation: true,
      schedule: false,
    });
  });

  it('only projects a hovered neighborhood when neighbor highlighting is enabled', () => {
    const adapter = new SigmaNetworkRendererAdapter(document.createElement('div'), '#ff2d55');
    const graph = adapter.getGraph() as any;
    graph.addNode('a', {});
    graph.addNode('b', {});
    graph.addNode('c', {});
    graph.addEdgeWithKey('a-b', 'a', 'b', {});
    graph.addEdgeWithKey('b-c', 'b', 'c', {});
    (adapter as any).rankedEdges = [
      { id: 'a-b', sourceId: 'a', targetId: 'b', isBackbone: false },
      { id: 'b-c', sourceId: 'b', targetId: 'c', isBackbone: false },
    ];
    (adapter as any).incidentEdgeIdsByNode = new Map([
      ['a', ['a-b']],
      ['b', ['a-b', 'b-c']],
      ['c', ['b-c']],
    ]);
    (adapter as any).hoveredNodeId = 'a';
    (adapter as any).resolveViewportNodes = () => ({
      core: new Set(['a', 'b', 'c']),
      overscan: new Set(['a', 'b', 'c']),
    });
    (adapter as any).resolveDisplayEdgeBudget = () => 10;

    adapter.setNeighborHighlighting(false);
    expect(Array.from((adapter as any).selectDisplayEdgeIds()).sort()).toEqual(['a-b', 'b-c']);
    expect(Array.from((adapter as any).hoveredNeighborhood)).toEqual([]);

    adapter.setNeighborHighlighting(true);
    expect(Array.from((adapter as any).selectDisplayEdgeIds())).toEqual(['a-b']);
    expect(Array.from((adapter as any).hoveredNeighborhood).sort()).toEqual(['a', 'b']);
  });
});
