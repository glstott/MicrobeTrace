import { createAnnotationAdapter } from './annotation-adapters';
import { normalizeAnnotations } from './annotation.model';

describe('annotation adapters during renderer replacement', () => {
  it('leaves data positions unresolved until the network renderer is ready', () => {
    const root = document.createElement('div');
    const container = document.createElement('div');
    root.appendChild(container);
    const adapter = createAnnotationAdapter('2D Network', { cyContainer: { nativeElement: container }, sigmaActive: false }, root);
    expect(adapter.project({ x: 1, y: 2 })).toBeNull();
    expect(adapter.unproject({ x: 10, y: 20 })).toBeNull();
    expect(adapter.items()).toEqual([]);
  });
  it('saves and restores Bubble positions when an axis is unset', () => {
    const root = document.createElement('div');
    const cy = { destroyed: () => false, zoom: () => 2, pan: () => ({ x: 10, y: 20 }), container: () => root };
    const view = { cy, X_categories: [undefined], Y_categories: [undefined], scaleFactor: 200 };
    const adapter = createAnnotationAdapter('Bubble', view, root);
    const anchor = { kind: 'position', value: adapter.unproject({ x: 210, y: 120 }) };
    const state = normalizeAnnotations({ version: 1, records: [{ id: 'bubble', surface: 'Bubble', context: '{}',
      text: 'Saved note', fontSize: 16, color: '#123abc', width: 180, anchor }] });
    expect(state.records.length).toBe(1);
    expect(adapter.project((state.records[0].anchor as any).value)).toEqual({ x: 210, y: 120 });
    view.X_categories = [null as any, 'undefined' as any, undefined];
    expect(adapter.project((state.records[0].anchor as any).value)).toEqual({ x: 1010, y: 120 });
  });
});
