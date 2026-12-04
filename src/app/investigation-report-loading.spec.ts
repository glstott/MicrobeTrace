import { MicrobeTraceNextHomeComponent } from './microbe-trace-next-plugin.component';
import { EventEmitter } from '@angular/core';
import { fakeAsync, tick } from '@angular/core/testing';

describe('Investigation bundle loading with other panes open', () => {
  it('connects a newly opened Files pane to session restore once, including native file-input launches',fakeAsync(()=>{
    const component:any=Object.create(MicrobeTraceNextHomeComponent.prototype),launch=new EventEmitter<string>();
    const files={LoadDefaultVisualizationEvent:launch};
    Object.assign(component,{commonService:{session:{network:{},style:{widgets:{}}}},store:{settingsLoadedValue:true},homepageTabs:[],
      _goldenLayoutHostComponent:{goldenLayout:{newComponent:()=>({container:{}})},getComponentRef:()=>({instance:files})},
      addTab:()=>component.homepageTabs.push({label:'Files',componentRef:{instance:files}}),analyticsService:{trackView:()=>{}},
      clearLoadingInformationModal:()=>{},cdref:{detectChanges:()=>{}},setActiveTabProperties:()=>{},
      loadDefaultVisualization:jasmine.createSpy('restore'),publishLoadNewData:jasmine.createSpy('publish'),getGlobalSettingsData:jasmine.createSpy('settings')});
    component.addComponent('Files');tick();launch.emit('2D Network');
    expect(component.loadDefaultVisualization).toHaveBeenCalledOnceWith('2D Network');expect(component.getGlobalSettingsData).toHaveBeenCalledTimes(1);
    component.bindFilesLaunch(files);launch.emit('Map');expect(component.loadDefaultVisualization).toHaveBeenCalledTimes(2);component.subscription.unsubscribe();
  }));
  it('finishes loading a restored dashboard whose active view is Map while Network is inactive', () => {
    const component: any = Object.create(MicrobeTraceNextHomeComponent.prototype);
    Object.assign(component, {
      commonService: { session: { tabLoaded: false, network: { isFullyLoaded: false } } },
      store: { settingsLoadedValue: true, setNetworkRendered: jasmine.createSpy('rendered') },
      getOpenDashboardEntries: () => [{ label: '2D Network' }, { label: 'Map' }],
      syncHomepageTabsFromDashboardLayout: jasmine.createSpy('restore active pane'),
      displayloadingInformationModal: true, messages: ['Rendering Network...'], applyingPendingDashboardRestore: true,
      publishLoadNewData: () => {}, cdref: { detectChanges: () => {} }, ensureDockedKeyTablesViewOpenIfNeeded: () => {},
    });
    component.waitForDashboardRestoreSync(2, ['2D Network', 'Map'], 'Map');
    expect(component.syncHomepageTabsFromDashboardLayout).toHaveBeenCalledWith(['2D Network', 'Map'], 'Map');
    expect(component.store.setNetworkRendered).toHaveBeenCalledOnceWith(true);
    expect(component.displayloadingInformationModal).toBeFalse();
    expect(component.commonService.session.network.isFullyLoaded).toBeTrue();
    expect(component.commonService.session.tabLoaded).toBeTrue();
    expect(component.applyingPendingDashboardRestore).toBeFalse();
  });

  it('processes the dropped bundle and listens for launch on Files when Table precedes it', () => {
    const component: any = Object.create(MicrobeTraceNextHomeComponent.prototype);
    let launch: (value: string) => void;
    const nextSubscription = { unsubscribe: jasmine.createSpy('unsubscribe new') };
    const files = { LoadDefaultVisualizationEvent: { subscribe: jasmine.createSpy('subscribe').and.callFake(callback => {
      launch = callback; return nextSubscription;
    }) }, processFiles: jasmine.createSpy('process files'), populateTable: jasmine.createSpy('populate files') };
    const table = { processFiles: jasmine.createSpy('process table') };
    const previous = { unsubscribe: jasmine.createSpy('unsubscribe previous') };
    Object.assign(component, {
      commonService: { debugMode: false }, networkRendered: true, subscription: previous,
      homepageTabs: [{ label: 'Table', componentRef: { instance: table } }, { label: 'Files', componentRef: { instance: files } }],
      GlobalSettingsDialogSettings: { setVisibility: () => {} }, GlobalSettingsLinkColorDialogSettings: { setVisibility: () => {} },
      GlobalSettingsNodeColorDialogSettings: { setVisibility: () => {} },
      loadDefaultVisualization: jasmine.createSpy('launch visualization'), publishLoadNewData: jasmine.createSpy('publish data'),
      getGlobalSettingsData: jasmine.createSpy('load saved settings'),
    });
    const transfer = new DataTransfer(); transfer.items.add(new File(['synthetic bundle'], 'investigation.zip'));
    expect(() => component.getfileContent(transfer.files)).not.toThrow();
    expect(previous.unsubscribe).toHaveBeenCalledTimes(1);
    expect(files.processFiles).toHaveBeenCalledWith(transfer.files);
    expect(table.processFiles).not.toHaveBeenCalled();
    expect(component.subscription).toBe(nextSubscription);
    launch('2D Network');
    expect(component.loadDefaultVisualization).toHaveBeenCalledWith('2D Network');
    expect(component.publishLoadNewData).toHaveBeenCalledTimes(1);
  });
});
