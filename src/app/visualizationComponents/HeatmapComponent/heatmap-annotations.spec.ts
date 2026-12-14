import { HeatmapComponent } from './heatmap.component';

describe('heatmap annotation target identity', () => {
  it('keeps equally named records in separate cells while retaining their display labels', () => {
    const view: any = Object.create(HeatmapComponent.prototype);
    view.heatmapShowLabels = true;
    view.heatmapLabelScale = 1;
    const labels = ['Same name', 'Same name'];
    const keys = ['original-A', 'original-B'];
    const axis = view.buildHeatmapAxisConfig(labels, keys);
    expect(view.heatmapAxisCoordinates(labels, keys)).toEqual(keys);
    expect(axis.categoryarray).toEqual(keys);
    expect(axis.tickvals).toEqual(keys);
    expect(axis.ticktext).toEqual(labels);
  });

  it('retains existing category coordinates for distinct labels', () => {
    const view: any = Object.create(HeatmapComponent.prototype);
    expect(view.heatmapAxisCoordinates(['A', 'B'], ['original-A', 'original-B'])).toEqual(['A', 'B']);
  });

  it('reverses fallback category keys with the cells exactly once', () => {
    const view: any = Object.create(HeatmapComponent.prototype);
    view.invertX = true;
    view.invertY = true;
    const matrix = view.finalizeMatrix({ rawMatrix: [[1, 2], [3, 4]], xLabels: ['A', 'B'], yLabels: ['C', 'D'],
      isDistance: false, valueLabel: 'Count', duplicateCount: 0 });
    expect(matrix.xKeys).toEqual(['B', 'A']);
    expect(matrix.xLabels).toEqual(['B', 'A']);
    expect(matrix.yKeys).toEqual(['D', 'C']);
    expect(matrix.yLabels).toEqual(['D', 'C']);
    expect(matrix.z).toEqual([[4, 3], [2, 1]]);
  });
});
