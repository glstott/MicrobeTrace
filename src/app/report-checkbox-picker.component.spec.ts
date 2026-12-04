import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReportCheckboxPickerComponent } from './report-checkbox-picker.component';

describe('Report checkbox picker', () => {
  let fixture: ComponentFixture<ReportCheckboxPickerComponent>, picker: ReportCheckboxPickerComponent;
  beforeEach(async () => {
    await TestBed.configureTestingModule({imports:[ReportCheckboxPickerComponent]}).compileComponents();
    fixture = TestBed.createComponent(ReportCheckboxPickerComponent); picker = fixture.componentInstance;
    picker.options = Array.from({length: 121}, (_, i) => ({id:String(i),label:`Node ${i}`}));
    picker.selectionChange.subscribe(ids => picker.selectedIds = ids); fixture.detectChanges();
  });
  it('limits each page to 50, preserves hidden selections and uses native checkboxes without listbox nesting', () => {
    picker.setOpen(true); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('input[type=checkbox]').length).toBe(50);
    picker.choose('0',true); picker.changePage(1); picker.choose('60',true); picker.filter('120'); picker.choose('120',true);
    fixture.detectChanges(); expect(picker.selectedIds).toEqual(['0','60','120']);
    expect(fixture.nativeElement.querySelectorAll('input[type=checkbox]').length).toBe(1);
    expect(fixture.nativeElement.querySelector('[role=listbox]')).toBeNull();
    picker.filter(''); picker.changePage(2); expect(picker.pageOptions.length).toBe(21);
  });
  it('closes on Escape and returns focus to the toggle', async () => {
    picker.setOpen(true); fixture.detectChanges(); await fixture.whenStable(); await new Promise(resolve => setTimeout(resolve, 1));
    expect(document.activeElement).toBe(picker.searchInput!.nativeElement);
    picker.close(new KeyboardEvent('keydown',{key:'Escape'})); fixture.detectChanges(); await fixture.whenStable(); await new Promise(resolve => setTimeout(resolve, 1));
    expect(document.activeElement).toBe(picker.toggle!.nativeElement);
  });
  it('keeps search reachable after the last page and clearing selections disable their action buttons', async () => {
    picker.setOpen(true); fixture.detectChanges(); picker.changePage(2); fixture.detectChanges();
    await fixture.whenStable(); await new Promise(resolve=>setTimeout(resolve,1));
    expect(document.activeElement).toBe(picker.searchInput!.nativeElement);
    picker.choose('120',true); picker.clear(); fixture.detectChanges();
    await fixture.whenStable(); await new Promise(resolve=>setTimeout(resolve,1));
    expect(picker.selectedIds).toEqual([]); expect(document.activeElement).toBe(picker.searchInput!.nativeElement);
  });
  it('clamps a removed page when available options change without silently discarding selected IDs', () => {
    picker.page = 2; picker.selectedIds = ['120']; picker.options = picker.options.slice(0,20); picker.ngOnChanges();
    expect(picker.page).toBe(0); expect(picker.pageOptions.length).toBe(20); expect(picker.selectedIds).toEqual(['120']);
  });
});
