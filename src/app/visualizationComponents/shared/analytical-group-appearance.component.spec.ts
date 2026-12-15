import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { AnalyticalGroupAppearanceComponent } from './analytical-group-appearance.component';

describe('Analytical group appearance controls', () => {
  let fixture: ComponentFixture<AnalyticalGroupAppearanceComponent>, hulls: AnalyticalHullsService, common: any;
  beforeEach(() => {
    const nodes = [{ id: 'A', group: 'G' }, { id: 'B', group: 'G' }];
    common = { session: { data: { nodes, links: [], nodeFields: ['id', 'group'] }, state: {},
      style: { widgets: { 'polygons-foci': 'group', 'polygons-show': false } } }, temp: { style: {} },
      getVisibleNodes: () => nodes, getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    TestBed.configureTestingModule({ imports: [AnalyticalGroupAppearanceComponent], providers: [{ provide: AnalyticalHullsService, useValue: hulls }] });
    fixture = TestBed.createComponent(AnalyticalGroupAppearanceComponent); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); hulls.ngOnDestroy(); });
  it('appears only for enabled group boundaries or cohort boundaries, including cohort-only display', () => {
    expect(fixture.nativeElement.querySelector('summary')).toBeNull();
    common.session.style.widgets['polygons-show'] = true; hulls.configure(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('summary').textContent).toBe('Analytical group appearance');
    common.session.style.widgets['polygons-show'] = false;
    hulls.createLocalCohort('Cohort', ['A']); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('summary')).toBeTruthy();
    hulls.state.showCohorts = false; hulls.configure(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('summary')).toBeNull();
  });
  it('applies editable colors and zero opacity immediately and resets only polygon appearance', () => {
    common.session.style.widgets['polygons-show'] = true; hulls.configure(); fixture.detectChanges();
    const component = fixture.componentInstance, context = hulls.context;
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = 'custom'; select.dispatchEvent(new Event('change')); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input[type=color]')).toBeTruthy();
    const opacity = fixture.nativeElement.querySelector('input[id$="fillOpacity"]') as HTMLInputElement;
    opacity.value = '0'; opacity.dispatchEvent(new Event('input')); fixture.detectChanges();
    expect(hulls.polygonAppearance.fillOpacity).toBe(0); expect(hulls.context).toBe(context);
    component.change({ color: '#ff0000', borderColor: '#000000', padding: 30 });
    component.reset(); fixture.detectChanges();
    expect(hulls.polygonAppearance.colorMode).toBe('group'); expect(hulls.polygonAppearance.fillOpacity).toBe(.18);
    expect(hulls.polygonAppearance.padding).toBe(8); expect(common.session.style.widgets['polygons-show']).toBeTrue();
  });
  const settle = (view = fixture) => { view.detectChanges(); tick(); view.detectChanges(); };
  const enable = () => { common.session.style.widgets['polygons-show'] = true; hulls.configure(); settle(); };
  const number = (key: string) => fixture.nativeElement.querySelector('input[id$="-' + key + '-value"]') as HTMLInputElement;
  const edit = (input: HTMLInputElement, value: string) => { input.value = value; input.dispatchEvent(new Event('input')); settle(); };
  it('applies presets without changing colors, selection or analysis and recognizes restored styling', fakeAsync(() => {
    enable(); hulls.selectRecords(['A']); hulls.setPolygonAppearance({ colorMode: 'custom', color: '#ff0000', borderColor: '#000000' });
    const context = hulls.context, summary = hulls.summary(hulls.groups[0].id);
    const button = fixture.nativeElement.querySelector('button[title^="Clear borders"]') as HTMLButtonElement;
    button.click(); settle();
    expect(hulls.polygonAppearance).toEqual({ fillOpacity: 0, borderOpacity: .85, borderWidth: 2, padding: 8,
      colorMode: 'custom', color: '#ff0000', borderColor: '#000000' });
    expect(button.getAttribute('aria-pressed')).toBe('true'); expect(number('fillOpacity').value).toBe('0');
    expect(fixture.nativeElement.querySelector('polygon').getAttribute('fill-opacity')).toBe('0');
    common.session.style = JSON.parse(JSON.stringify(common.session.style)); hulls.changes.next(); fixture.detectChanges();
    expect(fixture.componentInstance.currentStyle).toBe('Outline-only');
    edit(number('borderWidth'), '2.75');
    expect(fixture.componentInstance.currentStyle).toBe('Custom'); expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(hulls.context).toBe(context); expect(hulls.summary(hulls.groups[0].id)).toBe(summary);
    expect(hulls.selectedOriginalIds()).toEqual(['A']);
  }));
  it('keeps blank or invalid numeric edits from resetting styling and restores valid bounded values on blur', fakeAsync(() => {
    enable(); edit(number('fillOpacity'), '12.5');
    expect(hulls.polygonAppearance.fillOpacity).toBe(.125);
    edit(number('fillOpacity'), ''); expect(hulls.polygonAppearance.fillOpacity).toBe(.125);
    number('fillOpacity').dispatchEvent(new Event('blur')); fixture.detectChanges(); expect(number('fillOpacity').value).toBe('12.5');
    fixture.componentInstance.setNumber('fillOpacity', Infinity); fixture.componentInstance.setNumber('fillOpacity', 'invalid');
    expect(hulls.polygonAppearance.fillOpacity).toBe(.125);
    edit(number('fillOpacity'), '120'); number('fillOpacity').dispatchEvent(new Event('blur')); fixture.detectChanges();
    expect(hulls.polygonAppearance.fillOpacity).toBe(1); expect(number('fillOpacity').value).toBe('100');
    edit(number('padding'), '-10'); number('padding').dispatchEvent(new Event('blur')); fixture.detectChanges();
    expect(hulls.polygonAppearance.padding).toBe(0); expect(number('padding').value).toBe('0');
  }));
  it('synchronizes presets, exact numeric values and the preview between simultaneous control panels', fakeAsync(() => {
    enable(); const other = TestBed.createComponent(AnalyticalGroupAppearanceComponent); settle(other);
    try {
      const presentation = Array.from(fixture.nativeElement.querySelectorAll('button')).find((button: HTMLButtonElement) => button.textContent === 'Presentation') as HTMLButtonElement;
      presentation.click(); settle(); settle(other);
      expect(other.componentInstance.currentStyle).toBe('Presentation');
      expect(other.nativeElement.querySelector('input[id$="-borderWidth-value"]').value).toBe('3');
      const before = other.nativeElement.querySelector('polygon').getAttribute('points');
      edit(number('padding'), '30'); edit(number('borderOpacity'), '42.5'); edit(number('borderWidth'), '2.75'); settle(other);
      expect(other.nativeElement.querySelector('polygon').getAttribute('points')).not.toBe(before);
      expect(other.nativeElement.querySelector('polygon').getAttribute('stroke-opacity')).toBe('0.425');
      expect(other.nativeElement.querySelector('polygon').getAttribute('stroke-width')).toBe('2.75');
      expect(other.nativeElement.querySelector('input[id$="-borderWidth-value"]').value).toBe('2.75');
      expect(other.componentInstance.id).not.toBe(fixture.componentInstance.id);
      const slider = other.nativeElement.querySelector('input[id$="-fillOpacity"]') as HTMLInputElement;
      slider.value = '0'; slider.dispatchEvent(new Event('input')); settle(other); settle();
      expect(number('fillOpacity').value).toBe('0'); expect(fixture.nativeElement.querySelector('polygon').getAttribute('fill-opacity')).toBe('0');
    } finally { other.destroy(); }
  }));
});
