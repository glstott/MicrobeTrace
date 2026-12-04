import { CrosstabComponent } from './crosstab-plugin.component';

describe('Crosstab PDF export integration', () => {
  it('captures displayed fields, proportions, zeroes and totals without mutating the table, and retains settings after failure', async () => {
    const component: any = Object.create(CrosstabComponent.prototype);
    let reject: (reason: Error) => void;
    component.crosstabPdf = { create: jasmine.createSpy('create').and.returnValue(new Promise((_resolve, fail) => reject = fail)) };
    component.cdref = { detectChanges: jasmine.createSpy('detectChanges') };
    component.commonService = { capitalize: value => value[0].toUpperCase() + value.slice(1), watermark: 'logo' };
    component.SelectedCrossTabExportFileType = 'pdf';
    component.SelectedCrossTabExportFilename = 'retained-filename';
    component.exportOpen = true;
    component.xVariable = 'region'; component.yVariable = 'status';
    component.SelectedTableData = {
      tableColumns: [{ field: 'row', header: '' }, { field: 'second', header: 'Display B' }, { field: 'first', header: 'Display A' }],
      data: [{ row: 'case-病例-01', first: 0, second: '0.333' }],
    };
    component.totalRow = { row: 'Total', first: 0, second: '1.000' };
    const before = JSON.stringify(component.SelectedTableData);
    spyOn(console, 'error');
    const running = component.exportVisualization();
    const [captured, watermark] = component.crosstabPdf.create.calls.mostRecent().args;
    expect(captured.headers).toEqual(['Status', 'Display B', 'Display A']);
    expect(captured.rows).toEqual([['case-病例-01', '0.333', '0'], ['Total', '1.000', '0']]);
    expect(watermark).toBe('logo');
    expect(JSON.stringify(component.SelectedTableData)).toBe(before);
    component.SelectedTableData.data[0].second = 'changed later';
    await component.exportVisualization();
    expect(component.crosstabPdf.create).toHaveBeenCalledTimes(1);
    expect(captured.rows[0][1]).toBe('0.333');
    reject(new Error('Renderer unavailable')); await running;
    expect(component.exporting).toBeFalse();
    expect(component.exportError).toContain('could not be prepared');
    expect(component.exportOpen).toBeTrue();
    expect(component.SelectedCrossTabExportFilename).toBe('retained-filename');
  });
});
