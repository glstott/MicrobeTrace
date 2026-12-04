import { fakeAsync, tick } from '@angular/core/testing';
import { TableComponent } from './table-plugin-component';
import { InvestigationSessionService } from '../../contactTraceCommonServices/investigation-session.service';
import { createInvestigationWorkspace } from '../../contactTraceCommonServices/investigation-state';

describe('Cohorts from Nodes table filters', () => {
  let table: any, common: any;
  beforeEach(() => {
    const nodes = Array.from({ length: 24 }, (_, index) => ({ _id: `node-${index}`, index,
      Label: `Person ${index}`, Region: index < 18 ? 'North' : 'South', visible: index < 22, selected: index === 23 }));
    common = { session: { data: { nodes, links: [], nodeFields: ['Label', 'Region'], nodeTableColumns: [] },
      style: { widgets: { 'link-threshold': 3 } }, state: {}, files: [], network: {}, meta: {}, investigation: createInvestigationWorkspace() },
      investigationSessions: new InvestigationSessionService(),
      investigationCalculations: { notifyChanged: jasmine.createSpy('changed') },
      getVisibleNodes: () => common.session.data.nodes.filter(node => node.visible), visuals: {} };
    table = Object.create(TableComponent.prototype);
    Object.assign(table, { commonService: common, visuals: common.visuals, TableType: 'node', IsDataAvailable: true,
      TableDatas: [], meta: ['selected', 'visible'], _original_index_key: '_original_index',
      showCohortDialog: false, cohortNodeIds: [], cohortError: '', cohortName: '', cohortStatus: '',
      cdref: { detectChanges: () => {}, markForCheck: () => {} },
      setSelectedNodes: () => {}, restoreSavedFilters: () => {}, goldenLayoutComponentResize: () => {} });
    // Build real display rows, intentionally without ID or index columns.
    table.createTable('Node');
    table.dataTable = { filteredValue: null, filterTimeout: null, _filter: jasmine.createSpy('filter') };
  });
  afterEach(() => table.dismissCohortStatus());

  it('creates the exact filtered population across pages without changing selections or selected cohorts', () => {
    table.dataTable.filteredValue = table.SelectedTableData.data.slice(2, 18);
    table.dataTable.first = 10; table.dataTable.rows = 5;
    const selection = common.session.data.nodes.map(node => node.selected);
    table.openCohortDialog();
    expect(table.cohortNodeIds).toEqual(Array.from({ length: 16 }, (_, i) => `node-${i + 2}`));
    table.cohortName = '  Northern review  '; table.createCohortFromTable();
    const cohort = common.session.investigation.cohorts[0];
    expect(cohort.name).toBe('Northern review'); expect(cohort.nodeIds).toHaveSize(16);
    expect(common.session.data.nodes.map(node => node.selected)).toEqual(selection);
    expect(common.session.investigation.selectedCohortIds).toEqual([]);
    expect(common.investigationCalculations.notifyChanged).toHaveBeenCalledOnceWith(common.session, 'inputs');
    expect(table.showCohortDialog).toBeFalse();
    table.createCohortFromTable(); expect(common.session.investigation.cohorts).toHaveSize(1);
  });

  it('flushes a pending filter before capturing membership rather than using its previous broad results', fakeAsync(() => {
    let delayed = false;
    table.dataTable.filterTimeout = setTimeout(() => delayed = true, 1000);
    table.dataTable._filter.and.callFake(() => table.dataTable.filteredValue = table.SelectedTableData.data.slice(5, 7));
    expect(table.cohortFilterPending).toBeTrue();
    table.openCohortDialog();
    expect(table.cohortFilterPending).toBeFalse();
    expect(table.filteredNodeCount).toBe(2);
    expect(table.cohortNodeIds).toEqual(['node-5', 'node-6']);
    expect(table.dataTable._filter).toHaveBeenCalledTimes(1);
    tick(1000); expect(delayed).toBeFalse();
  }));

  it('never widens an empty filter result and retains the investigation when creation fails', () => {
    table.dataTable.filteredValue = [];
    expect(table.filteredNodeCount).toBe(0);
    const before = JSON.stringify(common.session);
    table.openCohortDialog();
    expect(table.cohortNodeIds).toEqual([]);
    expect(table.cohortError).toContain('No nodes match');
    table.cohortName = 'Empty review'; table.createCohortFromTable();
    expect(common.session.investigation.cohorts).toEqual([]);
    expect(JSON.stringify(common.session)).toBe(before);
    expect(common.investigationCalculations.notifyChanged).not.toHaveBeenCalled();
  });

  it('uses all rows in the current visible table when no column filter is set, excluding hidden nodes', () => {
    expect(table.filteredNodeCount).toBe(22);
    table.openCohortDialog();
    expect(table.cohortNodeIds).toHaveSize(22);
    expect(table.cohortNodeIds).not.toContain('node-22');
    expect(table.cohortNodeIds).not.toContain('node-23');
    expect(Object.keys(table.SelectedTableData.data[0])).not.toContain('_id');
    expect(Object.keys(table.SelectedTableData.data[0])).not.toContain('index');
  });

  it('freezes the previewed membership even if table filters or visibility subsequently change', () => {
    table.dataTable.filteredValue = table.SelectedTableData.data.slice(0, 3);
    table.openCohortDialog();
    table.dataTable.filteredValue = table.SelectedTableData.data.slice(10, 12);
    common.session.data.nodes[1].visible = false;
    table.cohortName = 'Original matches'; table.createCohortFromTable();
    expect(common.session.investigation.cohorts[0].nodeIds).toEqual(['node-0', 'node-1', 'node-2']);
  });

  it('rejects an investigation or data replacement and rejects members removed after the preview', () => {
    table.openCohortDialog(); table.cohortName = 'Old draft';
    const original = common.session; common.session = { ...original };
    table.createCohortFromTable(); expect(table.cohortError).toContain('investigation changed');
    expect(common.session.investigation.cohorts).toEqual([]);
    common.session = original;
    const nodes = original.data.nodes; original.data.nodes = [...nodes];
    table.createCohortFromTable(); expect(table.cohortError).toContain('investigation changed');
    original.data.nodes = nodes; nodes.splice(0, 1);
    table.createCohortFromTable(); expect(table.cohortError).toContain('no longer loaded');
    expect(original.investigation.cohorts).toEqual([]);
  });

  it('allows cancellation and validates names without creating a partial cohort', () => {
    table.openCohortDialog(); table.cohortName = '   '; table.createCohortFromTable();
    expect(table.cohortError).toContain('name'); expect(common.session.investigation.cohorts).toEqual([]);
    table.closeCohortDialog(); table.createCohortFromTable();
    expect(common.session.investigation.cohorts).toEqual([]);
    table.openCohortDialog(); expect(table.cohortName).toBe(''); expect(table.cohortError).toBe('');
  });

  it('blocks creation for Links, Clusters, and an investigation being saved', () => {
    for (const type of ['link', 'cluster']) {
      table.TableType = type; table.openCohortDialog(); expect(table.showCohortDialog).toBeFalse();
    }
    table.TableType = 'node'; common.visuals.microbeTrace = { sessionSaveBusy: true };
    table.openCohortDialog(); expect(table.showCohortDialog).toBeFalse();
    common.visuals.microbeTrace.sessionSaveBusy = false; table.openCohortDialog();
    table.cohortName = 'Busy'; common.visuals.microbeTrace.sessionSaveBusy = true;
    table.createCohortFromTable(); expect(common.session.investigation.cohorts).toEqual([]);
  });

  it('preserves cohort IDs and exact memberships when a snapshot is captured and restored', async () => {
    table.dataTable.filteredValue = table.SelectedTableData.data.slice(3, 8);
    table.openCohortDialog(); table.cohortName = 'Saved filtered review'; table.createCohortFromTable();
    const cohort = JSON.parse(JSON.stringify(common.session.investigation.cohorts[0]));
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    const restored = await common.investigationSessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(restored.session.investigation.cohorts).toEqual([cohort]);
    expect(cohort.nodeIds).toEqual(['node-3', 'node-4', 'node-5', 'node-6', 'node-7']);
  });

  it('deduplicates overlapping rows and keeps notifications dismissible and temporary', fakeAsync(() => {
    table.dataTable.filteredValue = [table.SelectedTableData.data[0], table.SelectedTableData.data[0]];
    table.openCohortDialog(); table.cohortName = 'Deduplicated'; table.createCohortFromTable();
    expect(common.session.investigation.cohorts[0].nodeIds).toEqual(['node-0']);
    expect(table.cohortStatus).toContain('1 node.'); tick(5000); expect(table.cohortStatus).toBe('');
    table.openCohortDialog(); table.cohortName = 'Dismiss'; table.createCohortFromTable();
    table.dismissCohortStatus(); expect(table.cohortStatus).toBe('');
  }));

  it('stores filter metadata on its own table rather than another table instance', () => {
    const other = { SelectedTableData: { filter: {} } }; common.visuals.tableComp = other;
    table.shouldTreatPaginatorAsAllRows = () => false;
    const filters = { Region: { value: 'North', matchMode: 'equals' } };
    table.onFilter({ filters, filteredValue: [] });
    expect(table.SelectedTableData.filter).toEqual(filters);
    expect(other.SelectedTableData.filter).toEqual({});
  });
});
