import { ElementRef } from '@angular/core';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { WaterfallComponent } from './waterfall.component';

describe('Waterfall session loading', () => {
  let component: WaterfallComponent;
  let common: any;

  beforeEach(() => {
    jasmine.clock().install();
    common = {
      visuals: {},
      session: {
        data: {
          nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
          links: [{ source: 'A', target: 'B', distance: 0.1, visible: true, index: 0 }],
        },
        style: { widgets: { 'link-sort-variable': 'distance' } },
      },
      getVisibleNodesIgnoringTimeline: () => common.session.data.nodes,
      getVisibleLinksIgnoringTimeline: () => common.session.data.links,
      titleize: (value: string) => value,
      tn93PercentageDisplayEnabled: () => false,
      formatDisplayedDistanceValue: (value: unknown) => String(value),
    };
    component = new WaterfallComponent(
      { on: () => {}, height: 500 } as any,
      new ElementRef(document.createElement('div')),
      common,
      { detectChanges: () => {} } as any,
      new CommonStoreService(),
    );
    component.ngOnInit();
  });

  afterEach(() => {
    component.ngOnDestroy();
    jasmine.clock().uninstall();
  });

  function selectDrilldown(): void {
    component.selectedClusterRow = component.clusterTableData.find(row => row.nodeCount === 2);
    component.onClusterRowSelect({ data: component.selectedClusterRow });
    component.selectedNodeRow = component.nodeTableData.find(row => row.id === 'A');
    component.onNodeRowSelect({ data: component.selectedNodeRow });
    component.selectedLinkRow = component.linkTableData[0];
    component.onLinkRowSelect({ data: component.selectedLinkRow });
  }

  function expectDrilldownCleared(): void {
    expect(component.selectedClusterRow).toBeNull();
    expect(component.selectedNodeRow).toBeNull();
    expect(component.selectedLinkRow).toBeNull();
    expect(component.nodeTableData).toEqual([]);
    expect(component.linkTableData).toEqual([]);
    expect(component.clusterExpandedRowKeys).toEqual({});
  }

  it('retains a drilldown selected before the dashboard finishes notifying restored panes', () => {
    selectDrilldown();

    component.onLoadNewData();
    component.onLoadNewData();

    expect(component.selectedClusterRow.id).toBe(0);
    expect(component.selectedNodeRow.id).toBe('A');
    expect(component.selectedLinkRow.id).toBe('B');
    expect(component.nodeTableData.map(row => row.id)).toEqual(['A', 'B']);
    expect(component.linkTableData).toEqual([{ id: 'B', distance: 0.1, index: 0 }]);
    expect(component.clusterExpandedRowKeys).toEqual({ '0': true });
    expect(component.nodeExpandedRowKeys).toEqual({ A: true });
    expect(component.linkExpandedRowKeys).toEqual({ '0': true });
  });

  it('clears the previous drilldown when a different session reuses the same record IDs', () => {
    selectDrilldown();
    common.session = { ...common.session, data: {
      nodes: common.session.data.nodes.map(node => ({ ...node })),
      links: common.session.data.links.map(link => ({ ...link })),
    } };

    component.onLoadNewData();

    expect(component.clusterTableData[0].nodeCount).toBe(2);
    expectDrilldownCleared();
  });

  it('clears the previous drilldown when the current session receives replacement network arrays', () => {
    selectDrilldown();
    common.session.data.nodes = common.session.data.nodes.map(node => ({ ...node }));
    common.session.data.links = common.session.data.links.map(link => ({ ...link }));

    component.onLoadNewData();

    expectDrilldownCleared();
  });

  it('discards a drilldown whose group membership changed during a repeated load notification', () => {
    selectDrilldown();
    common.session.data.links.splice(0);

    component.onLoadNewData();

    expect(component.clusterTableData).toHaveSize(3);
    expectDrilldownCleared();
  });
});
