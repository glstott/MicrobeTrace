import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject } from 'rxjs';
import { CohortViewScopeService } from '@app/contactTraceCommonServices/cohort-view-scope.service';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CohortSharedFilterComponent, CohortViewActionsComponent, CohortViewScopeComponent } from './cohort-view-controls.component';

describe('cohort destination controls', () => {
  let scope: any, service: any, hulls: any, sharedScope: any;
  beforeEach(async () => {
    scope = undefined;
    service = { initialize: () => {}, changes: new Subject(), scope: () => scope,
      open: jasmine.createSpy('open'), clear: jasmine.createSpy('clear') };
    sharedScope = undefined;
    hulls = { initialize: () => {}, changes: new Subject(), showOnlyCohort: jasmine.createSpy('showOnly'), clearCohortFilter: jasmine.createSpy('clearShared'),
      common: { session: { state: {}, data: { nodes: [{ id: 'A' }, { id: 'B' }] } },
        getCohortFilterScope: () => sharedScope, getVisibleNodes: () => [{ id: 'A' }] } };
    await TestBed.configureTestingModule({ imports: [CohortViewActionsComponent, CohortViewScopeComponent, CohortSharedFilterComponent, NoopAnimationsModule],
      providers: [{ provide: CohortViewScopeService, useValue: service }, { provide: AnalyticalHullsService, useValue: hulls }] }).compileComponents();
  });
  it('opens the exact saved cohort in each named destination', () => {
    const fixture = TestBed.createComponent(CohortViewActionsComponent);
    fixture.componentRef.setInput('groupId', 'stable-cohort-id'); fixture.componentRef.setInput('label', 'One'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').getAttribute('aria-label')).toContain('One');
    fixture.componentInstance.destinations.forEach(item => item.command());
    ['Table', 'Map', 'Epi Curve'].forEach(view => expect(service.open).toHaveBeenCalledWith(view, 'stable-cohort-id')); fixture.destroy();
  });
  it('shows the cohort scope safely and clears only the current view', () => {
    const fixture = TestBed.createComponent(CohortViewScopeComponent); fixture.componentRef.setInput('view', 'Map'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    scope = { available: true, label: '<b>One</b>', loaded: 2, unresolved: 1 }; service.changes.next('Map'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('<b>One</b>'); expect(fixture.nativeElement.querySelector('b')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('2 loaded original records');
    fixture.nativeElement.querySelector('button').click(); expect(service.clear).toHaveBeenCalledWith('Map');
    scope = { available: false, label: 'Removed' }; service.changes.next('Map'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('unavailable'); fixture.destroy();
  });
  it('applies the exact saved cohort as a shared filter and disables the current choice', () => {
    const fixture = TestBed.createComponent(CohortViewActionsComponent);
    fixture.componentRef.setInput('groupId', 'saved-id'); fixture.detectChanges();
    fixture.componentInstance.sharedFilterAction.command(); expect(hulls.showOnlyCohort).toHaveBeenCalledWith('saved-id');
    hulls.common.session.state.analyticalCohortFilter = { groupId: 'saved-id' }; fixture.detectChanges();
    const menu = { toggle: jasmine.createSpy('toggle') } as any;
    fixture.componentInstance.toggleMenu(new Event('click'), menu);
    expect(fixture.componentInstance.sharedFilterAction.disabled).toBeTrue(); expect(menu.toggle).toHaveBeenCalled(); fixture.destroy();
  });
  it('keeps shared scope counts and the unavailable state visible with an independent clear action', () => {
    const fixture = TestBed.createComponent(CohortSharedFilterComponent); fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    sharedScope = { available: true, label: '<b>Saved</b>', nodeIds: ['A', 'B', 'Missing'] };
    hulls.changes.next(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('1 included / 2 loaded original records');
    expect(fixture.nativeElement.textContent).toContain('1 unresolved ID'); expect(fixture.nativeElement.querySelector('b')).toBeNull();
    fixture.nativeElement.querySelector('button').click(); expect(hulls.clearCohortFilter).toHaveBeenCalled();
    sharedScope = { available: false, label: 'Removed', nodeIds: [] }; hulls.changes.next(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No records are included'); fixture.destroy();
  });
});
