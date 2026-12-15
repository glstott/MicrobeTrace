import { ElementRef } from '@angular/core';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { TableComponent } from './table-plugin-component';

describe('Table cohort membership integration', () => {
  let table: TableComponent, common: any, hulls: any;
  let labels: string[];
  beforeEach(() => {
    labels = ['First', 'Overlapping'];
    const nodes = [{ _id: ' A ', id: 'display name', index: 0, Cohorts: 'imported value', __analytical_cohorts: 'original' }];
    common = { visuals: {}, session: { data: { nodes, nodeFields: Object.keys(nodes[0]), nodeTableColumns: [],
      linkFields: ['id'], linkTableColumns: [], clusters: [] } },
      getVisibleNodes: () => nodes, getVisibleLinksForCurrentTimeline: () => [] };
    hulls = { common, cohortMembershipRevision: 1, cohortsForRecord: (id: string) => id === ' A '
      ? labels.map((label, index) => ({ id: String(index), label, color: '#9a45ba' })) : [] };
    table = new TableComponent({} as any, {} as any, new ElementRef(document.createElement('div')),
      { detectChanges: () => {}, markForCheck: () => {} } as any, {} as any, common, new CommonStoreService(), hulls);
    table.createTable('node');
  });
  afterEach(() => table.ngOnDestroy());
  it('shows restored records when a previously empty view rebuilds before another load notification', () => {
    const restoredNodes = common.session.data.nodes;
    common.getVisibleNodes = () => common.session.data.nodes;
    common.session.data.nodes = [];
    table.IsDataAvailable = false;
    table.createTable('node');
    expect(table.IsDataAvailable).toBeFalse();
    expect(table.SelectedTableData.data).toEqual([]);

    common.session.data.nodes = restoredNodes;
    table.createTable('node');
    expect(table.IsDataAvailable).toBeTrue();
    expect(table.SelectedTableData.data.length).toBe(1);
    expect(table.SelectedTableData.data[0].Cohorts).toBe('imported value');
  });
  it('offers membership as an optional column without replacing imported fields, and exports all labels', () => {
    expect(table.SelectedTableData.tableColumns.some(column => column.derived)).toBeFalse();
    const derived = table.SelectedTableData.availableColumns.find(column => column.value.derived).value;
    expect(derived.header).toBe('Cohorts (Analytical Groups)');
    expect(derived.field).not.toBe('__analytical_cohorts');
    const row = table.SelectedTableData.data[0];
    expect(row.Cohorts).toBe('imported value'); expect(row.__analytical_cohorts).toBe('original');
    expect(table.cohortsForRow(row).map(cohort => cohort.label)).toEqual(['First', 'Overlapping']);
    table.SelectedTableData.tableColumns.push(derived);
    table.dataTable = { value: [row] } as any;
    expect((table as any).buildExportRows()[0]['Cohorts (Analytical Groups)']).toBe('First\nOverlapping');
    expect(common.session.data.nodes[0][derived.field]).toBeUndefined();
    expect(common.session.data.nodeFields).not.toContain(derived.field);
  });
  it('refreshes membership text, active filtering and sorting while retaining row identity and selection', () => {
    const row = table.SelectedTableData.data[0];
    const column = table.SelectedTableData.availableColumns.find(option => option.value.derived).value;
    column.filterValue = 'First'; table.SelectedTableData.tableColumns.push(column);
    table.SelectedTableData.dataSelection = [row];
    table.dataTable = { value: [row], sortField: column.field,
      filter: jasmine.createSpy('filter'), sortSingle: jasmine.createSpy('sort') } as any;
    labels = ['Renamed']; hulls.cohortMembershipRevision++;
    (table as any).refreshCohortMemberships();
    expect(table.SelectedTableData.data[0]).toBe(row); expect(row[column.field]).toBe('Renamed');
    expect(table.SelectedTableData.dataSelection).toEqual([row]);
    expect(table.dataTable.filter).toHaveBeenCalledWith('First', column.field, 'contains');
    expect(table.dataTable.sortSingle).toHaveBeenCalled();
    expect(common.session.data.nodes[0].selected).toBeUndefined();
  });
  it('retains the chosen column on rebuilding Nodes and does not add it to Links', () => {
    const column = table.SelectedTableData.availableColumns.find(option => option.value.derived).value;
    table.SelectedTableData.tableColumns.push(column); table.createTable('node');
    expect(table.SelectedTableData.tableColumns.some(value => value.derived)).toBeTrue();
    table.createTable('link'); expect(table.SelectedTableData.availableColumns.some(value => value.value.derived)).toBeFalse();
    table.createTable('node'); expect(table.SelectedTableData.tableColumns.some(value => value.derived)).toBeTrue();
  });
  it('uses only scoped records and internal links for rows, exports and recalculated clusters', () => {
    const nodes = [{ id: 'A' }, { id: 'B' }, { id: 'C' }];
    const links = [{ id: 'AB', source: 'A', target: 'B', distance: 2, visible: true },
      { id: 'BC', source: 'B', target: 'C', distance: 3, visible: true }];
    common.getVisibleNodes = () => nodes; common.getVisibleLinksForCurrentTimeline = () => links;
    Object.assign(common.session.data, { nodeFields: ['id'], linkFields: ['id', 'source', 'target'],
      clusterFields: ['id', 'nodes', 'links'], clusterTableColumns: [], clusters: [{ id: 'global', nodes: 3, links: 2, visible: true }] });
    common.session.style = { widgets: { 'link-sort-variable': 'distance' } };
    common.session.state = { analyticalCohortViews: { Table: { groupId: 'pair', label: 'Pair' } } };
    hulls.byId = new Map([['pair', { source: 'cohort', loadedIds: ['A', 'B'], includedIds: ['A', 'B'], unresolvedIds: [] }]]);
    table.TableDatas = [];
    table.createTable('node'); expect(table.SelectedTableData.data.map(row => row.id)).toEqual(['A', 'B']);
    table.dataTable = { value: table.SelectedTableData.data } as any;
    expect((table as any).buildExportRows().length).toBe(2);
    table.dataTable = undefined;
    table.createTable('link'); expect(table.SelectedTableData.data.map(row => row.id)).toEqual(['AB']);
    table.createTable('cluster'); expect(table.SelectedTableData.data.length).toBe(1);
    expect(table.SelectedTableData.data[0].nodes).toBe(2); expect(table.SelectedTableData.data[0].links).toBe(1);
    expect(common.session.data.clusters[0].nodes).toBe(3); expect(nodes.length).toBe(3);
  });
});
