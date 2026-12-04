import { AggregateComponent } from './aggregate.component';

describe('Aggregate PDF export integration', () => {
  it('captures the displayed order and values, prevents duplicate work, and exposes a recoverable renderer failure', async () => {
    const component: any = Object.create(AggregateComponent.prototype);
    let reject: (reason: Error) => void;
    component.aggregatePdf = { create: jasmine.createSpy('create').and.returnValue(new Promise((_resolve, fail) => reject = fail)) };
    component.cdref = { markForCheck: jasmine.createSpy('markForCheck') };
    component.commonService = { capitalize: value => value[0].toUpperCase() + value.slice(1), watermark: 'logo' };
    component.SelectedAggregateExportFileType = 'pdf';
    component.SelectedAggregateExportFilename = 'captured';
    component.SelectedDataTables = [
      { label: 'Cluster-nodes', data: [{ groupName: '5', count: 1, percent: 100 / 3 }] },
      { label: 'Node-Region', data: [{ groupName: 'North', count: 0, percent: 0 }] },
    ];
    spyOn(console, 'error');
    const running = component.exportVisualization();
    expect(component.pdfExporting).toBeTrue();
    const [tables, watermark] = component.aggregatePdf.create.calls.mostRecent().args;
    expect(tables.map(table => table.title)).toEqual(['Cluster: Nodes', 'Node: Region']);
    expect(tables[0].rows).toEqual([['5', '1', '33.33%']]);
    expect(tables[1].rows).toEqual([['North', '0', '0.00%']]);
    expect(watermark).toBe('logo');
    component.SelectedDataTables.reverse(); component.SelectedDataTables[0].data[0].count = 999;
    await component.exportVisualization();
    expect(component.aggregatePdf.create).toHaveBeenCalledTimes(1);
    expect(tables[1].rows).toEqual([['North', '0', '0.00%']]);
    reject(new Error('Renderer unavailable')); await running;
    expect(component.pdfExporting).toBeFalse();
    expect(component.pdfExportError).toContain('could not be prepared');
    expect(component.SelectedDataTables[0].data[0].count).toBe(999);
    expect(component.SelectedAggregateExportFilename).toBe('captured');
    expect(component.cdref.markForCheck).toHaveBeenCalled();
  });
});
