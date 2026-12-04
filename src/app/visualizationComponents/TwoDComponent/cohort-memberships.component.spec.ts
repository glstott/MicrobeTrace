import { TestBed } from '@angular/core/testing';
import { CohortMembershipsComponent, appendCohortMemberships } from './cohort-memberships.component';

describe('saved cohort membership labels', () => {
  const memberships = [{ id: 'first', label: '<img src=x onerror=alert(1)>', color: '#9a45ba' },
    { id: 'second', label: 'Overlapping cohort', color: '#9a45ba' }];
  it('shows every membership as text, and clears removed memberships', async () => {
    await TestBed.configureTestingModule({ imports: [CohortMembershipsComponent] }).compileComponents();
    const fixture = TestBed.createComponent(CohortMembershipsComponent);
    fixture.componentRef.setInput('memberships', memberships); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role=listitem]').length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain(memberships[0].label);
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    fixture.componentRef.setInput('memberships', []); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('None');
    expect(fixture.nativeElement.querySelector('[role=list]')).toBeNull(); fixture.destroy();
  });
  it('adds the same safe labels to existing tooltip content without interpreting imported HTML', () => {
    const tooltip = document.createElement('div'); tooltip.textContent = 'Record A';
    appendCohortMemberships(tooltip, memberships);
    expect(tooltip.textContent).toContain('Record A'); expect(tooltip.textContent).toContain(memberships[0].label);
    expect(tooltip.querySelectorAll('[role=listitem]').length).toBe(2); expect(tooltip.querySelector('img')).toBeNull();
    const empty = document.createElement('div'); appendCohortMemberships(empty, []); expect(empty.children.length).toBe(0);
  });
});
