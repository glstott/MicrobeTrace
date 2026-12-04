import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnChanges, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export interface ReportPickerOption { id: string; label: string; disabled?: boolean }
let nextPickerId = 0;

/** Native checkboxes deliberately avoid nested interactive listbox options. */
@Component({
  selector: 'app-report-checkbox-picker', standalone: true, changeDetection: ChangeDetectionStrategy.Eager, imports: [CommonModule, FormsModule],
  template: `
    <button #toggle type="button" class="picker-toggle" [disabled]="disabled" [attr.aria-expanded]="open"
      [attr.aria-controls]="id" (click)="setOpen(!open)">{{ label }} ({{ selectedIds.length }} selected)</button>
    @if (open) {
      <div class="picker-popup" [id]="id" role="group" [attr.aria-label]="label" (keydown.escape)="close($event)">
        <label [for]="id + '-search'">Search {{ label.toLowerCase() }}</label>
        <input #searchInput [id]="id + '-search'" type="search" [ngModel]="search" (ngModelChange)="filter($event)" autocomplete="off">
        <p role="status" aria-live="polite" aria-atomic="true">{{ matches.length }} matches. Page {{ page + 1 }} of {{ pageCount }}. {{ selectedIds.length }} selected.</p>
        <fieldset><legend>{{ label }}</legend>
          @for (option of pageOptions; track option.id) {
            <label class="picker-option"><input type="checkbox" [checked]="selectedIds.includes(option.id)" [disabled]="option.disabled"
              (change)="choose(option.id, $any($event.target).checked)"><span>{{ option.label }}</span></label>
          } @empty { <p>No matches.</p> }
        </fieldset>
        <div class="picker-actions">
          <button type="button" [disabled]="page === 0" (click)="changePage(-1)">Previous page</button>
          <button type="button" [disabled]="page + 1 >= pageCount" (click)="changePage(1)">Next page</button>
          <button type="button" (click)="clear()" [disabled]="!selectedIds.length">Clear selection</button>
          <button type="button" (click)="setOpen(false)">Done</button>
        </div>
      </div>
    }`,
  styles: [`:host{display:block;position:relative;color:#203345;width:100%}button,input{font:inherit}button{color:#173d55;background:#fff;border:1px solid #536a79;border-radius:4px;padding:6px 10px}button:disabled{color:#596773;background:#edf1f4}.picker-toggle{width:100%;text-align:left}.picker-popup{border:2px solid #536a79;border-radius:4px;padding:12px;background:#fff;margin:5px 0;max-width:100%;box-shadow:0 3px 9px #0002}.picker-popup>label{display:block}.picker-popup>input{width:100%;padding:6px;color:#203345;background:#fff;border:1px solid #536a79}.picker-popup p{margin:8px 0;font-size:.875rem}fieldset{border:0;margin:0;padding:0;max-height:280px;overflow:auto}legend{font-size:.875rem;font-weight:600}.picker-option{display:flex;gap:8px;align-items:center;min-height:38px;padding:6px;overflow-wrap:anywhere}.picker-option input{flex-shrink:0;width:18px;height:18px;accent-color:#145976}.picker-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}:focus-visible{outline:3px solid #145976;outline-offset:3px}`],
})
export class ReportCheckboxPickerComponent implements OnChanges {
  constructor(private readonly cdref: ChangeDetectorRef) {}
  @Input() label = 'Items';
  @Input() options: ReportPickerOption[] = [];
  @Input() selectedIds: string[] = [];
  @Input() disabled = false;
  @Output() selectionChange = new EventEmitter<string[]>();
  @Output() openChange = new EventEmitter<boolean>();
  @ViewChild('toggle') toggle?: ElementRef<HTMLButtonElement>;
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  readonly id = `report-picker-${++nextPickerId}`;
  open = false;
  search = '';
  page = 0;
  ngOnChanges(): void { this.page = Math.min(this.page, this.pageCount - 1); }
  get matches(): ReportPickerOption[] {
    const search = this.search.trim().toLocaleLowerCase('en');
    return this.options.filter(option => !search || `${option.label} ${option.id}`.toLocaleLowerCase('en').includes(search));
  }
  get pageCount(): number { return Math.max(1, Math.ceil(this.matches.length / 50)); }
  get pageOptions(): ReportPickerOption[] { return this.matches.slice(this.page * 50, (this.page + 1) * 50); }
  filter(value: string): void { this.search = value; this.page = 0; this.cdref.markForCheck(); }
  changePage(offset: number): void {
    this.page = Math.min(this.pageCount - 1, Math.max(0, this.page + offset)); this.cdref.markForCheck();
    // Previous/Next may become disabled at a boundary; retain focus inside the open picker.
    this.focusSearch();
  }
  choose(id: string, checked: boolean): void {
    if (this.options.find(option => option.id === id)?.disabled) return;
    this.selectionChange.emit(checked ? Array.from(new Set([...this.selectedIds, id])) : this.selectedIds.filter(value => value !== id));
    this.cdref.markForCheck();
  }
  clear(): void {
    this.selectionChange.emit(this.selectedIds.filter(id => this.options.find(option => option.id === id)?.disabled));
    this.focusSearch();
  }
  private focusSearch(): void { setTimeout(() => { if (this.open) this.searchInput?.nativeElement.focus(); }); }
  setOpen(open: boolean): void {
    this.open = open; this.page = 0; this.openChange.emit(open);
    this.cdref.markForCheck();
    setTimeout(() => (open ? this.searchInput : this.toggle)?.nativeElement.focus());
  }
  close(event: Event): void { event.preventDefault(); event.stopPropagation(); this.setOpen(false); }
}
