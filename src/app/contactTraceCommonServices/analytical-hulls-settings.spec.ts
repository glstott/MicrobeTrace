import { CommonService } from './common.service';
import { MicrobeTraceNextHomeComponent } from '../microbe-trace-next-plugin.component';

describe('Analytical Hulls Settings navigation and compatibility', () => {
  const common = () => {
    const service = Object.create(CommonService.prototype) as any;
    service.legacyViewNameMap = { analytical_hulls: 'Analytical Hulls', analytical_hulls_results: 'Analytical Hulls', analytical_groups: 'Analytical Hulls' };
    service.restorableDashboardViews = new Set(['Table', 'Map', 'Analytical Hulls']);
    service.analyticalSettingsOnRestore = false;
    return service as CommonService;
  };
  for (const name of ['Analytical Hulls', 'Analytical Hulls Results', 'Analytical Groups']) {
    it('restores ' + name + ' as a usable Table pane and requests the Settings tab', () => {
      const service = common();
      const source = { root: { type: 'row', content: [
        { type: 'component', componentType: name, title: name },
        { type: 'component', componentType: 'Map', title: 'Map' },
      ] } };
      const original = JSON.stringify(source);
      const restored = service.normalizeDashboardLayout(source, true);
      expect(restored.root.content.map(item => item.componentType)).toEqual(['Table', 'Map']);
      expect(service.analyticalSettingsOnRestore).toBeTrue();
      expect(JSON.stringify(source)).toBe(original);
    });
  }
  it('does not request Settings merely while normalizing a layout for saving', () => {
    const service = common();
    service.normalizeDashboardLayout({ root: { type: 'component', componentType: 'Analytical Hulls' } });
    expect(service.analyticalSettingsOnRestore).toBeFalse();
  });
  it('routes an initial analysis launch to Settings without creating a dashboard component or requiring 2D', () => {
    const home = Object.create(MicrobeTraceNextHomeComponent.prototype) as any;
    home.commonService = common();
    home.commonService.session = { tabLoaded: false, network: { isFullyLoaded: false } };
    home.hulls = { openWorkspace: jasmine.createSpy('open workspace') };
    home.clearLoadingInformationModal = jasmine.createSpy('clear loading');
    home.addComponent = jasmine.createSpy('add component');
    home.Viewclick('Analytical Hulls Results');
    expect(home.hulls.openWorkspace).toHaveBeenCalledOnceWith({ task: 'results' });
    expect(home.addComponent).not.toHaveBeenCalled();
    expect(home.commonService.session.tabLoaded).toBeTrue();
    expect(home.commonService.session.network.isFullyLoaded).toBeTrue();
  });
  it('opens the Global Settings analytical tab for shared workspace requests', () => {
    const home = Object.create(MicrobeTraceNextHomeComponent.prototype) as any;
    home.DisplayGlobalSettingsDialog = jasmine.createSpy('settings');
    home.openAnalyticalHulls();
    expect(home.DisplayGlobalSettingsDialog).toHaveBeenCalledOnceWith('Analytical Hulls');
  });
  it('waits for the newly opened renderer before explicit focus and ignores a replaced analytical session', () => {
    const home = Object.create(MicrobeTraceNextHomeComponent.prototype) as any;
    let ready = false, frame!: FrameRequestCallback;
    spyOn(window, 'requestAnimationFrame').and.callFake(callback => { frame = callback; return 123; });
    spyOn(window, 'cancelAnimationFrame');
    const group = { id: 'G' };
    home.GlobalSettingsDialogSettings = { setVisibility: jasmine.createSpy('visibility') };
    home.hulls = { state: {}, byId: new Map([['G', group]]), focus: jasmine.createSpy('focus') };
    home.commonService = { visuals: { twoD: { isRendererReady: () => ready } }, session: { network: { rendering: false } } };
    home.Viewclick = jasmine.createSpy('open network');
    home.focusAnalyticalNetwork('G'); frame(0);
    expect(home.Viewclick).toHaveBeenCalledWith('2D Network'); expect(home.hulls.focus).not.toHaveBeenCalled();
    ready = true; frame(1); expect(home.hulls.focus).toHaveBeenCalledOnceWith(group);
    home.hulls.focus.calls.reset(); home.focusAnalyticalNetwork('G'); home.hulls.state = {}; frame(2);
    expect(home.hulls.focus).not.toHaveBeenCalled();
  });
});
