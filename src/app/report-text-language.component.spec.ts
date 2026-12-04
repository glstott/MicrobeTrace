import { TestBed } from '@angular/core/testing';
import { ReportTextLanguageComponent } from './report-text-language.component';
import { reportLanguage, validReportLanguage } from './contactTraceCommonServices/report-language';
describe('Report passage language', () => {
  it('accepts canonical language tags and rejects malformed declarations without interpreting markup', () => {
    expect(reportLanguage('fr-ca')).toBe('fr-CA');expect(reportLanguage()).toBe('en');
    for(const invalid of ['<script>','en_US',' ',42,null])expect(validReportLanguage(invalid)).withContext(String(invalid)).toBeFalse();
    expect(validReportLanguage(undefined)).toBeTrue();
  });
  it('names each optional control and retains the previous language after an invalid edit', async () => {
    await TestBed.configureTestingModule({imports:[ReportTextLanguageComponent]}).compileComponents();
    const fixture=TestBed.createComponent(ReportTextLanguageComponent);fixture.componentRef.setInput('language','fr');fixture.detectChanges();await fixture.whenStable();
    const component=fixture.componentInstance, emit=spyOn(component.languageChange,'emit');component.draft='bad_tag';component.commit();fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    const input=fixture.nativeElement.querySelector('input');expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.querySelector('label').htmlFor).toBe(input.id);expect(emit).not.toHaveBeenCalled();
    component.draft='es';component.commit();expect(emit).toHaveBeenCalledWith('es');fixture.destroy();
  });
});
