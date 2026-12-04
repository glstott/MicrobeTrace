import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccordionModule } from 'primeng/accordion';
import { AnalyticalFieldSelectComponent } from './analytical-field-select.component';
import { AnalyticalHelpComponent } from './analytical-help.component';
import { CohortDateChoice, CohortDateDraft, CohortDateIndex, CohortDatePreview, CohortDateUnit,
  cohortDateChoices, cohortRangeSelected, normalizeCohortRanges, toggleCohortRange } from '@app/contactTraceCommonServices/analytical-date-cohorts.model';

@Component({
  selector: 'app-analytical-date-cohort-builder', standalone: true,
  imports: [FormsModule, AccordionModule, AnalyticalFieldSelectComponent, AnalyticalHelpComponent],
  templateUrl: './analytical-date-cohort-builder.component.html',
  styleUrls: ['./analytical-date-cohort-builder.component.scss'],
})
export class AnalyticalDateCohortBuilderComponent implements OnChanges {
  @Input() idPrefix = 'cohort-dates';
  @Input() draft!: CohortDateDraft;
  @Input() index!: CohortDateIndex;
  @Input() preview!: CohortDatePreview;
  @Input() fields: readonly string[] = [];
  @Output() draftChange = new EventEmitter<CohortDateDraft>();
  search = '';
  page = 0;
  readonly pageSize = 20;
  dateUnit: CohortDateUnit = 'day';
  dates: CohortDateChoice[] = [];
  visibleDates: CohortDateChoice[] = [];
  canSelectMatching = false;
  rangeError = '';
  sections = ['ranges'];
  private indexed?: CohortDateIndex;
  private indexedUnit?: CohortDateUnit;
  private choices: CohortDateChoice[] = [];
  get choiceLabel(): string { return this.dateUnit === 'day' ? 'dates' : this.dateUnit === 'week' ? 'weeks' : 'months'; }
  ngOnChanges(): void { this.filter(); }
  change(value: Partial<CohortDateDraft>): void { this.rangeError = ''; this.draftChange.emit({ ...this.draft, ...value }); }
  addRange(): void {
    try {
      const ranges = normalizeCohortRanges([...this.draft.ranges, { start: this.draft.start, end: this.draft.end }]);
      this.change({ ranges, start: '', end: '' });
    } catch { this.rangeError = 'Choose a valid start and end date, with the start on or before the end.'; }
  }
  removeRange(index: number): void { this.change({ ranges: this.draft.ranges.filter((_, i) => i !== index) }); }
  selected(choice: CohortDateChoice): boolean { return cohortRangeSelected(this.draft.ranges, choice); }
  partlySelected(choice: CohortDateChoice): boolean {
    return this.dateUnit !== 'day' && !this.selected(choice)
      && this.draft.ranges.some(range => range.start <= choice.end && range.end >= choice.start);
  }
  toggle(choice: CohortDateChoice): void { this.change({ ranges: toggleCohortRange(this.draft.ranges, choice) }); }
  selectMatching(): void {
    if (this.canSelectMatching) this.change({ ranges: normalizeCohortRanges([
      ...this.draft.ranges, ...this.dates.map(({ start, end }) => ({ start, end })),
    ]) });
  }
  clearSelected(): void { if (this.draft.ranges.length) this.change({ ranges: [] }); }
  filter(reset = false): void {
    if (reset) this.page = 0;
    if (this.index !== this.indexed || this.dateUnit !== this.indexedUnit) {
      this.indexed = this.index; this.indexedUnit = this.dateUnit;
      this.choices = cohortDateChoices(this.index?.dates || [], this.dateUnit);
    }
    this.dates = this.choices.filter(date => date.search.includes(this.search.trim()));
    this.canSelectMatching = this.dates.some(date => !this.selected(date));
    this.page = Math.max(0, Math.min(this.page, Math.ceil(this.dates.length / this.pageSize) - 1));
    this.visibleDates = this.dates.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
  }
  changePage(offset: number): void { this.page += offset; this.filter(); }
}
