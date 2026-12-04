import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { TwoDComponent } from './twoD-plugin.component';

describe('Sigma rendering while restoring inactive dashboard panes', () => {
  let view: any, containerReady: boolean, finishLayout: (result: any) => void;
  const layout = () => ({ nodes: [{ _id: 'A', x: 10, y: 20 }, { _id: 'B', x: 30, y: 40 }], links: [] });
  beforeEach(() => {
    containerReady = true;
    const pending = new Promise(resolve => finishLayout = resolve);
    view = Object.create(TwoDComponent.prototype);
    Object.assign(view, {
      sigmaActive: true, isDestroyed: false, viewActive: true, sigmaRendering: false, sigmaRenderQueued: false,
      rerenderOnActive: false, sigmaLayoutGroupByNodeId: new Map(), nodePositions: new Map([['A', { x: 7, y: 9 }]]),
      widgets: {}, commonService: { session: { network: { allPinned: false } } },
      store: { setNetworkRendered: jasmine.createSpy('rendered'), setNetworkUpdated: () => {} },
      cdref: { markForCheck: () => {} }, setNetworkRendering: jasmine.createSpy('rendering'),
      isCytoscapeContainerReady: () => containerReady,
      getVisibleNetworkDataForRender: () => ({ nodes: [{ _id: 'A' }, { _id: 'B' }], links: [] }),
      normalizeNetworkDataForCytoscape: () => {}, applyRendererGeographicProjection: data => data,
      applyNodeCollapseToNetworkData: data => data, getNodeSize: () => 4,
      getActiveNodeGroupingField: () => null, syncSigmaPolygonGroups: () => {},
      getNetworkLayout: () => 'force-directed', isTimelineFilteringActive: () => false,
      precomputePositionsWithD3: jasmine.createSpy('layout').and.returnValue(pending),
      applyTimelineFinalCollapsedAggregatePositions: () => {}, getNodeId: node => node._id,
      getNodeRenderPosition: node => ({ x: node.x, y: node.y }), updateRendererAccessibleFeatures: () => {},
      getNodeColor: () => ['#123456', 1], getNodeShape: () => 'circle', getNodeBorderWidth: () => 1,
      getSigmaNodeRadius: () => 4, getMixedColorNodeImage: () => undefined, getNodeLabel: node => node._id,
      getSigmaLabelPosition: () => 'right', getSigmaNodeShape: () => 'circle', buildRendererNodeFeatures: () => ({}),
      recordTwoDRenderTiming: () => {}, fallbackFromSigma: jasmine.createSpy('fallback'),
      sigmaRenderer: { setSelectedColor: () => {}, getRenderer: () => ({}), setNodeDraggingEnabled: () => {},
        setNeighborHighlighting: () => {}, getSummary: () => ({ residentNodeCount: 2, residentLinkCount: 0 }),
        render: jasmine.createSpy('render').and.callFake(() => { if (!containerReady) throw new Error('Sigma: Container has no width.'); }) },
    });
  });

  it('waits for queued renderer work, pane resize/show callbacks and camera motion before exporting', () => {
    let moving = false;
    view.sigmaRenderer.getRenderer = () => ({ getCamera: () => ({ isAnimating: () => moving }) });
    expect(view.isRendererExportPending()).toBeFalse();
    for (const flag of ['containerResizeTimer', 'containerShowTimer', 'sigmaRendering', 'sigmaRenderQueued']) {
      view[flag] = 1; expect(view.isRendererExportPending()).withContext(flag).toBeTrue(); view[flag] = null;
    }
    moving = true; expect(view.isRendererExportPending()).toBeTrue();
    moving = false; expect(view.isRendererExportPending()).toBeFalse();
  });

  it('defers a pane hidden during asynchronous layout without falling back or reopening global loading', async () => {
    const render = view.renderSigma();
    expect(view.precomputePositionsWithD3).toHaveBeenCalledTimes(1);
    view.viewActive = false; containerReady = false;
    finishLayout(layout());
    await render;
    expect(view.sigmaRenderer.render).not.toHaveBeenCalled();
    expect(view.fallbackFromSigma).not.toHaveBeenCalled();
    expect(view.rerenderOnActive).toBeTrue();
    expect(view.sigmaActive).toBeTrue();
    expect(view.sigmaLoading).toBeFalse(); expect(view.sigmaRendering).toBeFalse();
    expect(view.setNetworkRendering).toHaveBeenCalledWith(false);
    expect(view.store.setNetworkRendered.calls.allArgs()).toEqual([[false]]);
    expect(view.nodePositions.get('A')).toEqual({ x: 7, y: 9 });
  });

  it('renders the deferred graph when the Network pane becomes visible again', async () => {
    const first = view.renderSigma();
    view.viewActive = false; containerReady = false; finishLayout(layout()); await first;
    view.viewActive = true; containerReady = true;
    await view.renderSigma();
    expect(view.sigmaRenderer.render).toHaveBeenCalledTimes(1);
    expect(view.store.setNetworkRendered).toHaveBeenCalledWith(true);
    expect(view.fallbackFromSigma).not.toHaveBeenCalled();
    expect(view.nodePositions.get('A')).toEqual({ x: 10, y: 20 });
  });

  it('does not start work for an inactive pane even while its previous dimensions remain measurable', async () => {
    view.viewActive = false;
    await view.renderSigma();
    expect(view.precomputePositionsWithD3).not.toHaveBeenCalled();
    expect(view.store.setNetworkRendered).not.toHaveBeenCalled();
    expect(view.rerenderOnActive).toBeTrue();
  });

  it('skips resize and fit callbacks when Table hides the Sigma container, then resumes when visible', () => {
    view.sigmaRenderer.resize = jasmine.createSpy('resize');
    view.sigmaRenderer.fit = jasmine.createSpy('fit');
    view.viewActive = false; view.resizeActiveRenderer(); view.fit();
    view.viewActive = true; containerReady = false; view.resizeActiveRenderer(); view.fit();
    expect(view.sigmaRenderer.resize).not.toHaveBeenCalled();
    expect(view.sigmaRenderer.fit).not.toHaveBeenCalled();
    containerReady = true; view.resizeActiveRenderer(); view.fit();
    expect(view.sigmaRenderer.resize).toHaveBeenCalledTimes(1);
    expect(view.sigmaRenderer.fit).toHaveBeenCalledTimes(1);
  });

  it('retries an active pane after a temporary zero-size resize without selecting compatibility mode', fakeAsync(() => {
    void view.renderSigma(); containerReady = false; finishLayout(layout()); flushMicrotasks();
    expect(view.sigmaRenderer.render).not.toHaveBeenCalled();
    tick(0);
    containerReady = true; tick(50); flushMicrotasks();
    expect(view.sigmaRenderer.render).toHaveBeenCalledTimes(1);
    expect(view.store.setNetworkRendered).toHaveBeenCalledWith(true);
    expect(view.fallbackFromSigma).not.toHaveBeenCalled();
  }));
});
