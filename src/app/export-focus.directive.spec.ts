import { EventEmitter } from '@angular/core';
import { fakeAsync, tick } from '@angular/core/testing';
import { ExportDialogFocusDirective, ExportTriggerFocus } from './export-focus.directive';

describe('Export dialog focus', () => {
  let opener: HTMLButtonElement, popup: HTMLDivElement, input: HTMLInputElement, linked: HTMLButtonElement;
  let directive: ExportDialogFocusDirective, show: EventEmitter<void>, hide: EventEmitter<void>;
  beforeEach(() => {
    opener = document.createElement('button'); opener.textContent = 'Export';
    popup = document.createElement('div'); input = document.createElement('input'); popup.append(input);
    linked = document.createElement('button'); linked.textContent = 'Linked view';
    document.body.append(opener, popup, linked);
    const focus = new ExportTriggerFocus(); focus.record(opener);
    show = new EventEmitter(); hide = new EventEmitter();
    directive = new ExportDialogFocusDirective({ onShow: show, onHide: hide, container: () => popup } as any, focus, document);
    show.emit();
  });
  afterEach(() => { directive.ngOnDestroy(); opener.remove(); popup.remove(); linked.remove(); });
  it('returns keyboard focus to the native export action when the popup closes', fakeAsync(() => {
    input.focus(); hide.emit(); tick(); expect(document.activeElement).toBe(opener);
  }));
  it('preserves focus already moved into a linked view', fakeAsync(() => {
    linked.focus(); hide.emit(); tick(); expect(document.activeElement).toBe(linked);
  }));
});
