import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TabsModule } from 'ngx-bootstrap/tabs';
import { AccessibleSettingsTabsDirective, SettingsTabIdentityDirective, SettingsSelectionLabelDirective } from './accessible-settings.directive';
import { MultiSelectModule } from 'primeng/multiselect';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
@Component({standalone:false,template:'<tabset><tab heading="First">A</tab><tab heading="Unavailable" [disabled]="true">B</tab><tab heading="Last">C</tab></tabset><tabset><tab heading="Other">D</tab></tabset>'})
class SettingsExample {}
@Component({standalone:false,template:'<label for="tooltip-test">Tooltip fields</label><p-multi-select id="tooltip-test" [options]="[\'ID\',\'Region\']"></p-multi-select>'})
class TooltipExample {}
describe('Shared view settings tabs',()=>{
  it('associates the native hidden focus input in a tooltip multiselect with its visible label',async()=>{
    await TestBed.configureTestingModule({imports:[MultiSelectModule,NoopAnimationsModule,SettingsSelectionLabelDirective],declarations:[TooltipExample]}).compileComponents();
    const fixture=TestBed.createComponent(TooltipExample);fixture.detectChanges();await fixture.whenStable();
    const root=fixture.nativeElement,control=root.querySelector('[role=combobox]'),label=root.querySelector('label');
    expect(control.getAttribute('aria-labelledby')).toBe(label.id);expect(label.id).toBeTruthy();fixture.destroy();
  });
  it('gives every tab/panel a unique relationship and keyboard navigation that skips disabled tabs',async()=>{
    await TestBed.configureTestingModule({imports:[TabsModule,AccessibleSettingsTabsDirective,SettingsTabIdentityDirective],declarations:[SettingsExample]}).compileComponents();
    const fixture=TestBed.createComponent(SettingsExample);fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
    const root=fixture.nativeElement as HTMLElement;document.body.append(root);
    const tabs=Array.from(root.querySelectorAll<HTMLElement>('[role=tab]'));
    expect(new Set(tabs.map(tab=>tab.id)).size).toBe(4);
    for(const tab of tabs){const panel=root.querySelector('#'+tab.getAttribute('aria-controls'))!;expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);expect(tab.parentElement!.getAttribute('role')).toBe('presentation');}
    tabs[0].focus();tabs[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));fixture.detectChanges();
    expect(document.activeElement).toBe(tabs[2]);expect(tabs[2].getAttribute('aria-selected')).toBe('true');expect(tabs[0].tabIndex).toBe(-1);
    tabs[2].dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));expect(document.activeElement).toBe(tabs[0]);
    fixture.destroy();root.remove();
  });
});
