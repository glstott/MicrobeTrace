import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticalDateCohortBuilderComponent } from './analytical-date-cohort-builder.component';
import { CohortDateDraft, cohortDateDraft, indexCohortDates, previewCohortDates } from '@app/contactTraceCommonServices/analytical-date-cohorts.model';

describe('date cohort form', () => {
  let fixture: ComponentFixture<AnalyticalDateCohortBuilderComponent>, view: AnalyticalDateCohortBuilderComponent;
  let draft: CohortDateDraft;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AnalyticalDateCohortBuilderComponent] }).compileComponents();
    fixture = TestBed.createComponent(AnalyticalDateCohortBuilderComponent); view = fixture.componentInstance;
    const nodes = new Map(Array.from({ length: 31 }, (_, index) => [String(index), { Date: '2026-01-' + String(index + 1).padStart(2, '0') }]));
    const dateIndex = indexCohortDates(nodes, new Set(nodes.keys()), ['Date'], 'Date');
    const update = (value: CohortDateDraft) => {
      draft = value; fixture.componentRef.setInput('draft', draft);
      fixture.componentRef.setInput('preview', previewCohortDates(draft, dateIndex));
    };
    fixture.componentRef.setInput('index', dateIndex); fixture.componentRef.setInput('fields', ['Date']);
    fixture.componentRef.setInput('idPrefix', 'test-cohort-dates');
    update(cohortDateDraft(undefined, 'Date')); view.draftChange.subscribe(update);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  });
  afterEach(() => fixture.destroy());
  const button = (name: string): HTMLButtonElement => [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent.trim() === name);
  const input = (suffix: string, value: string) => {
    const element = fixture.nativeElement.querySelector('#test-cohort-dates-' + suffix) as HTMLInputElement;
    element.value = value; element.dispatchEvent(new Event('input')); fixture.detectChanges();
  };
  it('keeps partial inputs unapplied, validates reverse ranges, and previews an inclusive range', () => {
    input('start', '2026-01-05'); expect(draft.start).toBe('2026-01-05');
    expect(view.preview.error).toContain('pending range'); expect(button('Add range').disabled).toBeTrue();
    input('end', '2026-01-01'); button('Add range').click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('start on or before');
    input('end', '2026-01-07'); button('Add range').click(); fixture.detectChanges();
    expect(draft.start).toBe(''); expect(draft.end).toBe('');
    expect(view.preview.ids).toEqual(['4', '5', '6']);
    expect(fixture.nativeElement.querySelector('[data-testid=cohort-date-preview]').textContent).toContain('3 matching records');
    expect(fixture.nativeElement.querySelector('[aria-label="Remove 2026-01-05 through 2026-01-07"]')).toBeTruthy();
  });
  it('bounds rendered dates and retains individual choices across search, paging, and range removal', () => {
    expect(fixture.nativeElement.querySelectorAll('input[type=checkbox]').length).toBe(20);
    const first = fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement;
    first.click(); fixture.detectChanges(); expect(draft.ranges).toEqual([{ start: '2026-01-01', end: '2026-01-01' }]);
    button('Next dates').click(); fixture.detectChanges(); expect(view.visibleDates.length).toBe(11);
    const lastPage = fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement;
    lastPage.click(); fixture.detectChanges(); expect(draft.ranges.length).toBe(2);
    input('search', '2026-01-01');
    expect(view.visibleDates.length).toBe(1); expect((fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement).checked).toBeTrue();
    expect(draft.ranges.length).toBe(2);
    (fixture.nativeElement.querySelector('[aria-label="Remove 2026-01-21"]') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(draft.ranges).toEqual([{ start: '2026-01-01', end: '2026-01-01' }]);
  });
  it('unchecking a day inside a range preserves every other selected day', () => {
    input('start', '2026-01-01'); input('end', '2026-01-05'); button('Add range').click(); fixture.detectChanges();
    const third = fixture.nativeElement.querySelectorAll('input[type=checkbox]')[2] as HTMLInputElement;
    expect(third.checked).toBeTrue(); third.click(); fixture.detectChanges();
    expect(view.preview.ids).toEqual(['0', '1', '3', '4']);
    expect(draft.ranges).toEqual([{ start: '2026-01-01', end: '2026-01-02' }, { start: '2026-01-04', end: '2026-01-05' }]);
  });
  const chooseUnit = (unit: string) => {
    const select = fixture.nativeElement.querySelector('#test-cohort-dates-unit') as HTMLSelectElement;
    select.value = unit; select.dispatchEvent(new Event('change')); fixture.detectChanges();
  };
  it('selects whole months and shows partial weeks without changing the draft during navigation', () => {
    const emit = spyOn(view.draftChange, 'emit').and.callThrough();
    chooseUnit('month'); expect(emit).not.toHaveBeenCalled();
    expect(view.visibleDates.length).toBe(1);
    (fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement).click(); fixture.detectChanges();
    expect(draft.ranges).toEqual([{ start: '2026-01-01', end: '2026-01-31' }]);
    expect(view.preview.ids.length).toBe(31);
    chooseUnit('week');
    const first = fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement;
    expect(first.indeterminate).toBeTrue(); expect(first.checked).toBeFalse();
    first.click(); fixture.detectChanges();
    expect(draft.ranges).toEqual([{ start: '2025-12-29', end: '2026-01-31' }]);
    expect(first.indeterminate).toBeFalse(); expect(first.checked).toBeTrue();
    first.click(); fixture.detectChanges();
    expect(draft.ranges).toEqual([{ start: '2026-01-05', end: '2026-01-31' }]);
  });
  it('selects all search matches across pages and retains selected dates outside the search', () => {
    view.change({ ranges: [{ start: '2026-02-10', end: '2026-02-10' }] }); fixture.detectChanges();
    input('search', '2026-01');
    expect(view.visibleDates.length).toBe(20);
    button('Select matching dates (31)').click(); fixture.detectChanges();
    expect(draft.ranges).toEqual([{ start: '2026-01-01', end: '2026-01-31' }, { start: '2026-02-10', end: '2026-02-10' }]);
    expect(view.preview.ids.length).toBe(31);
    expect(button('Select matching dates (31)').disabled).toBeTrue();
    input('search', 'no matches');
    expect(button('Select matching dates (0)').disabled).toBeTrue();
    button('Clear selected dates').click(); fixture.detectChanges();
    expect(draft.ranges).toEqual([]); expect(view.preview.ids).toEqual([]);
    expect(button('Clear selected dates').disabled).toBeTrue();
  });
  it('searches calendar periods by their contributing dates and preserves unapplied range inputs during bulk changes', () => {
    chooseUnit('month'); input('search', '2026-01-20');
    expect(view.visibleDates[0].label).toBe('2026-01');
    input('start', '2026-02-01');
    button('Select matching months (1)').click(); fixture.detectChanges();
    expect(view.preview.error).toContain('pending range');
    expect(draft.start).toBe('2026-02-01');
    button('Clear selected dates').click(); fixture.detectChanges();
    expect(draft.start).toBe('2026-02-01'); expect(draft.ranges).toEqual([]);
  });
});
