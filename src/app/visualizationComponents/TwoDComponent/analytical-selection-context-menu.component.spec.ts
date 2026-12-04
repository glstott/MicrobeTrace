import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalSelectionContextMenuComponent } from './analytical-selection-context-menu.component';

describe('selection cohort context menu', () => {
  let fixture: ComponentFixture<AnalyticalSelectionContextMenuComponent>, menu: AnalyticalSelectionContextMenuComponent;
  let selected: string[], hulls: any;
  beforeEach(async () => {
    selected = [];
    hulls = { initialize: jasmine.createSpy('initialize'), sync: jasmine.createSpy('sync'),
      changes: new Subject<void>(), selectedOriginalIds: () => selected, openSelectionCohort: jasmine.createSpy('open selection').and.returnValue(true) };
    await TestBed.configureTestingModule({ imports: [AnalyticalSelectionContextMenuComponent],
      providers: [{ provide: AnalyticalHullsService, useValue: hulls }] }).compileComponents();
    fixture = TestBed.createComponent(AnalyticalSelectionContextMenuComponent); menu = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => fixture.destroy());
  it('disables an empty selection, updates an open menu, and delegates without selecting the right-clicked record', () => {
    const event = new MouseEvent('contextmenu', { clientX: 100, clientY: 100, cancelable: true });
    menu.show(event); fixture.detectChanges();
    expect(event.defaultPrevented).toBeTrue(); expect(menu.items[0].disabled).toBeTrue();
    selected = [' A ', 'B']; hulls.changes.next(); fixture.detectChanges();
    expect(menu.items[0].disabled).toBeFalse();
    menu.items[0].command!({}); expect(hulls.openSelectionCohort).toHaveBeenCalledTimes(1);
    expect(selected).toEqual([' A ', 'B']);
  });
  it('preserves native editing menus on text inputs', () => {
    const input = document.createElement('input'), event = new MouseEvent('contextmenu', { cancelable: true });
    input.addEventListener('contextmenu', e => menu.show(e)); input.dispatchEvent(event);
    expect(event.defaultPrevented).toBeFalse(); expect(hulls.initialize).not.toHaveBeenCalled(); expect(menu.opened).toBeFalse();
  });
  it('moves focus into the menu immediately, before an opening animation can finish', () => {
    const source = document.createElement('div'); source.tabIndex = 0; document.body.appendChild(source); source.focus();
    try {
      menu.show(new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }));
      expect(document.activeElement?.getAttribute('role')).toBe('menu');
    } finally { source.remove(); }
  });
  it('supports the context-menu key and Shift+F10 without intercepting other keys', () => {
    const target = document.createElement('div'), show = spyOn(menu, 'show');
    target.addEventListener('keydown', event => menu.onContextKeydown(event));
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })); expect(show).not.toHaveBeenCalled();
    for (const keyboard of [{ key: 'ContextMenu' }, { key: 'F10', shiftKey: true }]) {
      const event = new KeyboardEvent('keydown', { ...keyboard, cancelable: true }); target.dispatchEvent(event);
      expect(event.defaultPrevented).toBeTrue();
    }
    expect(show).toHaveBeenCalledTimes(2);
  });
});
