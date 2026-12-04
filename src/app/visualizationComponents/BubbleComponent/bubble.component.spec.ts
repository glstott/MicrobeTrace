import { ChangeDetectorRef, ElementRef } from '@angular/core';
import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { BubbleComponent } from './bubble.component';

describe('Bubble view lifecycle', () => {
  let view: BubbleComponent, common: any, container: any, graph: any, changeDetector: any, store: CommonStoreService;
  let handlers: Map<string, () => void>;

  beforeEach(() => {
    handlers = new Map();
    container = { width: 900, height: 600,
      on: jasmine.createSpy('on').and.callFake((event, callback) => handlers.set(event, callback)),
      off: jasmine.createSpy('off').and.callFake((event, callback) => {
        if (handlers.get(event) === callback) handlers.delete(event);
      }) };
    common = { visuals: {}, session: { style: { widgets: {} }, data: { nodes: [], nodeFields: [] } } };
    changeDetector = { detectChanges: jasmine.createSpy('detectChanges') };
    store = new CommonStoreService();
    spyOn(store, 'setNetworkRendered');
    view = new BubbleComponent(common, container, new ElementRef(document.createElement('div')),
      changeDetector as ChangeDetectorRef, store, {} as any);
    graph = { fit: jasmine.createSpy('fit'), nodes: jasmine.createSpy('nodes').and.returnValue([]),
      destroyed: jasmine.createSpy('destroyed').and.returnValue(false),
      removeAllListeners: jasmine.createSpy('removeAllListeners'), destroy: jasmine.createSpy('destroy') };
    view.cy = graph;
    view.cyContainer = new ElementRef(document.createElement('div'));
    ['rebuildSelectedFieldList', 'setWidgets', 'updateAxisValues', 'getData', 'onNodeSizeChange',
      'updateNodes', 'setSelectedNodes', 'onLabelSizeChange'].forEach(method => spyOn(view as any, method));
  });

  afterEach(() => view.ngOnDestroy());

  it('cancels the delayed fit when closed immediately after a resize', fakeAsync(() => {
    view.goldenLayoutComponentResize();
    view.ngOnDestroy();
    expect(() => tick(250)).not.toThrow();
    expect(graph.fit).not.toHaveBeenCalled();
    expect(view.onLabelSizeChange).not.toHaveBeenCalled();
    expect(graph.destroy).toHaveBeenCalledTimes(1);
    expect(view.cy).toBeNull();
    expect(common.visuals.bubble).toBeNull();
  }));

  it('fits once after a burst of resize events using the latest dimensions', fakeAsync(() => {
    view.goldenLayoutComponentResize(); tick(100);
    container.width = 1000; container.height = 800;
    view.goldenLayoutComponentResize(); tick(199);
    expect(graph.fit).not.toHaveBeenCalled();
    tick(1);
    expect(graph.fit).toHaveBeenCalledOnceWith(graph.nodes(), 30);
    expect(view.viewWidth).toBe(958); expect(view.viewHeight).toBe(727);
    expect(view.onLabelSizeChange).toHaveBeenCalledTimes(1);
  }));

  it('ignores a graph that was destroyed before the delayed fit', fakeAsync(() => {
    view.goldenLayoutComponentResize();
    graph.destroyed.and.returnValue(true);
    expect(() => tick(200)).not.toThrow();
    expect(graph.fit).not.toHaveBeenCalled();
    expect(view.onLabelSizeChange).not.toHaveBeenCalled();
  }));

  it('cancels a pending show callback and detaches all container handlers on close', fakeAsync(() => {
    view.ngOnInit();
    const callbacks = [...handlers.values()];
    handlers.get('show')!();
    const resize = spyOn(view, 'goldenLayoutComponentResize').and.callThrough();
    view.ngOnDestroy(); view.ngOnDestroy();
    changeDetector.detectChanges.calls.reset();
    callbacks.forEach(callback => callback());
    tick(250);
    expect(resize).toHaveBeenCalledTimes(1); // The retained resize event is harmless after destruction.
    expect(changeDetector.detectChanges).not.toHaveBeenCalled();
    expect(graph.fit).not.toHaveBeenCalled();
    expect(handlers.size).toBe(0); expect(container.off).toHaveBeenCalledTimes(3);
    expect(graph.destroy).toHaveBeenCalledTimes(1);
  }));

  it('defers fitting while hidden and resumes after the view is shown', fakeAsync(() => {
    view.ngOnInit(); handlers.get('show')!(); tick(5);
    handlers.get('hide')!(); tick(250);
    expect(graph.fit).not.toHaveBeenCalled();
    handlers.get('show')!(); tick(205);
    expect(graph.fit).toHaveBeenCalledTimes(1);
  }));

  it('cancels deferred filter resizing when the view closes', fakeAsync(() => {
    view.onFilterDataChange(); view.ngOnDestroy();
    expect(() => tick(250)).not.toThrow();
    expect(graph.fit).not.toHaveBeenCalled();
    expect(view.onLabelSizeChange).not.toHaveBeenCalled();
  }));

  it('does not recreate a graph or publish readiness when a lazy renderer resolves after close', fakeAsync(() => {
    let resolveRenderer: (factory: any) => void;
    spyOn(view as any, 'loadCytoscapeRenderer').and.returnValue(new Promise(resolve => resolveRenderer = resolve));
    const factory = jasmine.createSpy('cytoscapeFactory');
    const refresh = spyOn(view as any, 'refreshCollapsedData');
    view.cy = null; view.SelectedNodeCollapsingTypeVariable = true;
    let completed = false;
    view.ngAfterViewInit().then(() => completed = true);
    view.ngOnDestroy();
    const replacement = {}; common.visuals.bubble = replacement;
    resolveRenderer!(factory); flushMicrotasks(); tick();
    expect(completed).toBeTrue(); expect(factory).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled(); expect(store.setNetworkRendered).not.toHaveBeenCalled();
    expect(common.visuals.bubble).toBe(replacement);
  }));

  it('publishes readiness after a live first draw', fakeAsync(() => {
    spyOn(view, 'generateCytoscape').and.returnValue(Promise.resolve());
    view.ngAfterViewInit(); flushMicrotasks(); tick();
    expect(store.setNetworkRendered).toHaveBeenCalledOnceWith(true);
  }));

  it('cancels a pending readiness notification when closed', fakeAsync(() => {
    spyOn(view, 'generateCytoscape').and.returnValue(Promise.resolve());
    view.ngAfterViewInit(); flushMicrotasks();
    view.ngOnDestroy(); tick();
    expect(store.setNetworkRendered).not.toHaveBeenCalled();
  }));
});
