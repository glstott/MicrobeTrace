import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { By } from '@angular/platform-browser';
import { AnalyticalFieldSelectComponent } from './analytical-field-select.component';

@Component({ standalone: true, imports: [AnalyticalFieldSelectComponent], changeDetection: ChangeDetectionStrategy.Eager,
  template: '<app-analytical-field-select [fields]="fields" [value]="value" [multiple]="multiple" [selectedFields]="selectedFields"></app-analytical-field-select>' })
class FieldCatalogHost {
  fields = ['Date'];
  value = 'Date';
  multiple = false;
  selectedFields: string[] = [];
}

describe('Analytical field selector', () => {
  let fixture: ComponentFixture<AnalyticalFieldSelectComponent>, view: AnalyticalFieldSelectComponent;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AnalyticalFieldSelectComponent, FieldCatalogHost] }).compileComponents();
    fixture = TestBed.createComponent(AnalyticalFieldSelectComponent); view = fixture.componentInstance;
    fixture.componentRef.setInput('fields', ['collection_date', 'Custom field', 'Patient ID']);
    fixture.componentRef.setInput('inputId', 'test-date-field');
    fixture.componentRef.setInput('purpose', 'date');
  });
  afterEach(() => fixture.destroy());
  it('handles a session without a loaded field catalog and retains its saved choice', async () => {
    fixture.componentRef.setInput('fields', undefined); fixture.componentRef.setInput('value', 'distance'); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#test-date-field').textContent).toContain('distance (not loaded)');
  });
  it('does not select a suggestion or alter a saved value when choices change', async () => {
    const change = spyOn(view.valueChange, 'emit'); fixture.detectChanges();
    expect(view.value).toBe(''); expect(change).not.toHaveBeenCalled();
    fixture.componentRef.setInput('value', 'Old collection date'); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    const missing = view.groups.find(group => group.label === 'Saved fields not loaded')!.items[0];
    expect(missing.value).toBe('Old collection date'); expect(missing.disabled).toBeTrue();
    expect(fixture.nativeElement.querySelector('#test-date-field').textContent).toContain('Old collection date (not loaded)');
    expect(change).not.toHaveBeenCalled();
  });
  it('filters checkboxes without dropping hidden selections or automatically selecting configured hints', () => {
    fixture.componentRef.setInput('multiple', true); fixture.componentRef.setInput('purpose', 'general');
    fixture.componentRef.setInput('selectedFields', ['Custom field']);
    fixture.componentRef.setInput('suggestedFields', ['collection_date']); fixture.detectChanges();
    const toggle = spyOn(view.fieldToggle, 'emit');
    const input = fixture.nativeElement.querySelector('input[type=search]') as HTMLInputElement;
    input.value = 'COLLECTION DATE'; input.dispatchEvent(new Event('input')); fixture.detectChanges();
    expect(view.visibleCount).toBe(1); expect(view.selectedFields).toEqual(['Custom field']); expect(toggle).not.toHaveBeenCalled();
    const checkbox = fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement;
    expect(checkbox.checked).toBeFalse(); checkbox.click();
    expect(toggle).toHaveBeenCalledOnceWith({ field: 'collection_date', checked: true });
    input.value = ''; input.dispatchEvent(new Event('input')); fixture.detectChanges();
    const custom = [...fixture.nativeElement.querySelectorAll('label.check')].find((label: HTMLElement) => label.textContent.trim() === 'Custom field') as HTMLLabelElement;
    expect(custom.querySelector('input')!.checked).toBeTrue();
  });
  it('keeps unloaded missingness selections removable and explains empty searches', () => {
    fixture.componentRef.setInput('multiple', true); fixture.componentRef.setInput('selectedFields', ['Unavailable field']); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Unavailable field (not loaded)');
    const checkbox = fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement;
    const toggle = spyOn(view.fieldToggle, 'emit'); expect(checkbox.checked).toBeTrue(); checkbox.click();
    expect(toggle).toHaveBeenCalledOnceWith({ field: 'Unavailable field', checked: false });
    view.search = 'nothing matches'; view.filter(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No matching fields');
    expect(view.selectedFields).toEqual(['Unavailable field']);
  });
  it('refreshes an existing menu when fields are added, renamed or removed in the same array', async () => {
    const host = TestBed.createComponent(FieldCatalogHost);
    const refresh = () => { host.changeDetectorRef.markForCheck(); host.detectChanges(); };
    try {
      refresh(); await host.whenStable(); refresh();
      const child = host.debugElement.query(By.directive(AnalyticalFieldSelectComponent)).componentInstance as AnalyticalFieldSelectComponent;
      const change = spyOn(child.valueChange, 'emit'), fields = host.componentInstance.fields;
      fields.push('Collection Date'); refresh();
      expect(child.groups.flatMap(group => group.items.map(field => field.value))).toContain('Collection Date');
      fields[1] = 'collection_date'; refresh();
      const choices = child.groups.flatMap(group => group.items.map(field => field.value));
      expect(choices).toContain('collection_date'); expect(choices).not.toContain('Collection Date');
      fields.splice(0, 1); refresh();
      expect(child.groups.find(group => group.label === 'Saved fields not loaded')!.items[0].value).toBe('Date');
      expect(child.value).toBe('Date'); expect(change).not.toHaveBeenCalled();
    } finally { host.destroy(); }
  });
  it('refreshes missingness choices in place while retaining the search and saved selections', () => {
    const host = TestBed.createComponent(FieldCatalogHost);
    const refresh = () => { host.changeDetectorRef.markForCheck(); host.detectChanges(); };
    try {
      const fields = host.componentInstance.fields = ['Custom field'];
      host.componentInstance.multiple = true; host.componentInstance.selectedFields = ['Custom field']; refresh();
      const child = host.debugElement.query(By.directive(AnalyticalFieldSelectComponent)).componentInstance as AnalyticalFieldSelectComponent;
      const search = host.nativeElement.querySelector('input[type=search]') as HTMLInputElement;
      search.value = 'new field'; search.dispatchEvent(new Event('input')); refresh();
      fields.push('new_field'); refresh();
      expect(child.search).toBe('new field'); expect(child.visibleGroups[0].items[0].value).toBe('new_field');
      expect(child.selectedFields).toEqual(['Custom field']);
      fields.shift(); refresh();
      expect(child.groups.find(group => group.label === 'Saved fields not loaded')!.items[0].value).toBe('Custom field');
    } finally { host.destroy(); }
  });
});
