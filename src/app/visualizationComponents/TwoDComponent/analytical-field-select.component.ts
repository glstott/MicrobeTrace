import { ChangeDetectionStrategy, Component, DoCheck, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { AnalyticalFieldGroup, AnalyticalFieldPurpose, analyticalFieldGroups, analyticalFieldSearchText } from '@app/contactTraceCommonServices/analytical-field-options.model';

@Component({
  selector: 'app-analytical-field-select', standalone: true, imports: [FormsModule, SelectModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (multiple) {
      <div class="field-search">
        <label [for]="inputId">Find fields</label>
        <input class="form-control form-control-sm" type="search" [id]="inputId" [(ngModel)]="search" (ngModelChange)="filter()" aria-label="Find missingness fields" placeholder="Search field names">
      </div>
      <p class="field-count" role="status">{{ visibleCount }} of {{ fieldCount }} fields shown · {{ selectedFields.length }} selected</p>
      <div role="group" aria-label="Missingness fields">
        @for (group of visibleGroups; track group.label) {
          <div class="field-group"><h5>{{ group.label }}</h5><div class="field-checks">
            @for (field of group.items; track field.value) {
              <label class="check"><input type="checkbox" [checked]="selectedFields.includes(field.value)" (change)="fieldToggle.emit({ field: field.value, checked: $any($event.target).checked })">{{ field.label }}</label>
            }
          </div></div>
        }
      </div>
      @if (!visibleCount) { <p class="field-count">No matching fields. Try another search.</p> }
    } @else {
      <p-select [inputId]="inputId" [options]="groups" [group]="true" optionLabel="label" optionValue="value" optionDisabled="disabled"
        [ngModel]="value || ''" (ngModelChange)="valueChange.emit($event)" [filter]="true" filterBy="search" filterPlaceholder="Search field names"
        [ariaFilterLabel]="'Find ' + label" [ariaLabel]="label" [resetFilterOnHide]="true" [autofocusFilter]="true" [selectOnFocus]="false" [autoOptionFocus]="false"
        [emptyFilterMessage]="'No matching fields. Try another search.'" appendTo="body" class="width-percent-100" size="small">
      </p-select>
    }
  `,
  styles: [`
    :host { display: block; width: 100%; min-width: 0; }
    .field-search { margin: .5rem 0; }
    .field-search label, .field-count { font-size: .875rem; }
    .field-count { color: var(--p-text-muted-color); margin: .5rem 0; }
    .field-group h5 { font-size: .875rem; font-weight: 600; margin: .75rem 0 .35rem; }
    .field-checks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .35rem .75rem; }
    .check { display: flex; align-items: baseline; gap: .4rem; margin: 0; font-size: .875rem; overflow-wrap: anywhere; min-width: 0; }
    .check input { flex-shrink: 0; }
    @media (max-width: 480px) { .field-checks { grid-template-columns: 1fr; } }
  `],
})
export class AnalyticalFieldSelectComponent implements OnChanges, DoCheck {
  @Input() inputId = '';
  @Input() label = 'Field';
  @Input() fields: readonly string[] = [];
  @Input() purpose: AnalyticalFieldPurpose = 'general';
  @Input() value = '';
  @Input() clearLabel = 'Not configured';
  @Input() multiple = false;
  @Input() selectedFields: readonly string[] = [];
  @Input() suggestedFields: readonly string[] = [];
  @Output() valueChange = new EventEmitter<string>();
  @Output() fieldToggle = new EventEmitter<{ field: string; checked: boolean }>();
  groups: AnalyticalFieldGroup[] = [];
  visibleGroups: AnalyticalFieldGroup[] = [];
  fieldCount = 0;
  visibleCount = 0;
  search = '';
  private fieldSnapshot: string[] = [];

  ngOnChanges(): void {
    this.rebuild();
  }
  ngDoCheck(): void {
    const fields = this.fields || [];
    // Import and field editing can update the catalog without replacing its array.
    if (fields.length !== this.fieldSnapshot.length || fields.some((field, index) => field !== this.fieldSnapshot[index])) this.rebuild();
  }
  private rebuild(): void {
    const fields = this.fields || [];
    this.fieldSnapshot = [...fields];
    this.groups = analyticalFieldGroups(fields, this.purpose, this.suggestedFields, this.multiple ? 'Configured fields' : 'Suggested fields');
    const missing = (this.multiple ? this.selectedFields : this.value ? [this.value] : []).filter(field => !fields.includes(field));
    if (missing.length) this.groups.unshift({ label: 'Saved fields not loaded', items: missing.map(value => ({
      label: value + ' (not loaded)', value, search: value.toLocaleLowerCase() + ' ' + analyticalFieldSearchText(value), disabled: !this.multiple,
    })) });
    if (!this.multiple) this.groups.unshift({ label: 'Selection', items: [{ label: this.clearLabel, value: '', search: this.clearLabel.toLocaleLowerCase() }] });
    this.fieldCount = this.groups.reduce((count, group) => count + group.items.length, 0);
    this.filter();
  }
  filter(): void {
    const query = analyticalFieldSearchText(this.search);
    this.visibleGroups = this.groups.map(group => ({ ...group, items: group.items.filter(field => !query || field.search.includes(query)) }))
      .filter(group => group.items.length);
    this.visibleCount = this.visibleGroups.reduce((count, group) => count + group.items.length, 0);
  }
}
