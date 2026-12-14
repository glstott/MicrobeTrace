import { ElementRef } from '@angular/core';
import { AnnotationLayerComponent } from './annotation-layer.component';
import { AnnotationAdapter, VisualizationAnnotation, annotationContext } from './annotation.model';

describe('annotation placement and target availability', () => {
  let component: AnnotationLayerComponent, host: HTMLDivElement, adapter: AnnotationAdapter;
  let plot: string, target: { x: number; y: number } | null;
  const note = (): VisualizationAnnotation => ({ id: 'a', surface: 'test', context: annotationContext({ plot: 'A' }), text: 'A note', fontSize: 16, color: '#123456', width: 180,
    anchor: { kind: 'item', key: 'original-node', offset: { x: 10, y: -20 } } });
  beforeEach(() => {
    host = document.createElement('div'); host.style.cssText = 'width:200px;height:100px'; document.body.appendChild(host);
    plot = 'A'; target = { x: 50, y: 60 };
    adapter = { view: {}, surfaceKey: 'test', surface: () => host, context: () => ({ plot }), items: () => [],
      resolveItem: key => target ? { key, label: 'Node', point: target } : null, project: value => ({ x: Number(value.x) * 2, y: Number(value.y) * 2 }), unproject: p => ({ x: p.x / 2, y: p.y / 2 }) };
    component = new AnnotationLayerComponent(new ElementRef(host), {} as any, {} as any, {} as any);
    component.adapter = adapter;
  });
  afterEach(() => host.remove());
  it('follows the original item while keeping its label offset', () => {
    expect(component.resolve(note())).toEqual({ x: 60, y: 40 });
    target = { x: 100, y: 90 };
    expect(component.resolve(note())).toEqual({ x: 110, y: 70 });
  });
  it('hides a missing item even when an old dropdown cache still contains it', () => {
    component.items = [{ key: 'original-node', label: 'Stale item', point: { x: 50, y: 60 } }];
    target = null;
    expect(component.resolve(note())).toBeNull();
    target = { x: 60, y: 70 };
    expect(component.resolve(note())).toEqual({ x: 70, y: 50 });
  });
  it('hides fixed notes when settings change and restores them on return', () => {
    const fixed = { ...note(), anchor: { kind: 'fixed' as const, x: .5, y: .25 } };
    expect(component.resolve(fixed)).toEqual({ x: 100, y: 25 });
    plot = 'B'; expect(component.resolve(fixed)).toBeNull();
    plot = 'A'; expect(component.resolve(fixed)).toEqual({ x: 100, y: 25 });
  });
  it('projects a position independently of a moving item', () => {
    const position = { ...note(), anchor: { kind: 'position' as const, value: { x: 10, y: 20 } } };
    target = { x: 500, y: 400 };
    expect(component.resolve(position)).toEqual({ x: 20, y: 40 });
    expect(position.fontSize).toBe(16);
  });
});
