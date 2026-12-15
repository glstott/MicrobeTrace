import { ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { HullSelectionMode } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { sharedHullRecords } from '@app/contactTraceCommonServices/analytical-hulls-overlap.model';
import { HULL_RESULTS_VIEW_PREFERENCES_KEY, normalizeHullResultsViewPreferences } from '@app/contactTraceCommonServices/analytical-hulls-view-preferences.model';

@Component({
  selector: 'app-analytical-group-overlap', standalone: true, imports: [CommonModule, FormsModule],
  template: `
    <section class="shared-records" aria-label="Records shared between groups" data-testid="hull-shared-records">
      <h4>Shared records</h4>
      @if (shared.available) {
        <p role="status">{{ shared.includedIds.length }} included / {{ shared.loadedIds.length }} loaded records
          shared by all {{ uniqueGroupIds.length }} groups.</p>
        <p class="hint">Selection uses included records. Overlapping boundaries may contain no shared records.</p>
        @if (isCurrentComparison) {<button type="button" class="btn btn-link btn-sm" (click)="openOverlaps()">Review pairwise and combination overlaps</button>}
        <div class="actions">
          <button type="button" class="btn btn-light btn-sm" [disabled]="!shared.includedIds.length"
            [attr.aria-expanded]="expanded" (click)="expanded = !expanded">{{ expanded ? 'Hide shared records' : 'Inspect shared records' }}</button>
          <label>Selection <select class="form-control form-control-sm" aria-label="Shared record selection mode" [(ngModel)]="selectionMode">
            <option value="replace">Replace selection</option><option value="add">Add to selection</option><option value="remove">Remove from selection</option>
          </select></label>
          <button type="button" class="btn btn-primary btn-sm" [disabled]="!shared.includedIds.length" (click)="select()">Select shared records</button>
        </div>
        <p role="status" class="hint">{{ selectedCount }} original records selected across views.</p>
        @if (expanded) {
          <label class="search">Find shared record <input type="search" class="form-control form-control-sm"
            [(ngModel)]="search" (ngModelChange)="page = 0; updateRows()"></label>
          <table class="table table-sm" aria-label="Shared original records"><thead><tr><th scope="col">Original record ID</th></tr></thead>
            <tbody>@for (id of rows; track id) { <tr><td>{{ id }}</td></tr> }</tbody></table>
          <nav class="actions" aria-label="Shared record pages">
            <button type="button" class="btn btn-light btn-sm" [disabled]="!page" (click)="page = page - 1; updateRows()">Previous records</button>
            <span role="status">{{ matches ? page * pageSize + 1 : 0 }}–{{ page * pageSize + rows.length }} of {{ matches }} matching records</span>
            <button type="button" class="btn btn-light btn-sm" [disabled]="(page + 1) * pageSize >= matches" (click)="page = page + 1; updateRows()">Next records</button>
          </nav>
        }
      } @else {
        <p>Choose at least two available groups. Remove or replace unresolved comparisons to inspect shared records.</p>
      }
    </section>`,
  styles: [`:host { display: block; } .shared-records { border: 1px solid #d9e2ec; padding: .75rem; margin: .75rem 0; border-radius: .25rem; }
    h4 { font-size: 1rem; } .hint { font-size: .85rem; color: #46576b; } .actions { display: flex; align-items: end; flex-wrap: wrap; gap: .5rem; }
    label { margin: 0; } .search { display: block; margin-top: .75rem; } td { overflow-wrap: anywhere; }`],
})
export class AnalyticalGroupOverlapComponent implements OnChanges, OnDestroy {
  @Input() groupIds: readonly string[] = [];
  uniqueGroupIds: string[] = [];
  shared = sharedHullRecords([]);
  expanded = false;
  selectionMode: HullSelectionMode = 'replace';
  search = '';
  page = 0;
  readonly pageSize = 20;
  matches = 0;
  selectedCount = 0;
  rows: string[] = [];
  private identity = '';
  private owner: unknown;
  private subscription: Subscription;
  constructor(public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    this.subscription = hulls.changes.subscribe(() => { this.refresh(); this.cd.markForCheck(); });
  }
  ngOnChanges(): void { this.refresh(); }
  private refresh(): void {
    this.uniqueGroupIds = [...new Set(this.groupIds)];
    const identity = JSON.stringify(this.uniqueGroupIds);
    if (this.owner !== this.hulls.state || identity !== this.identity) {
      this.owner = this.hulls.state; this.identity = identity;
      this.expanded = false; this.search = ''; this.page = 0; this.selectionMode = 'replace';
    }
    this.shared = sharedHullRecords(this.uniqueGroupIds.map(id => this.hulls.byId.get(id)));
    this.selectedCount = this.hulls.selectedOriginalIds().length;
    this.updateRows();
  }
  updateRows(): void {
    const query = this.search.trim().toLocaleLowerCase();
    const ids = this.shared.includedIds.filter(id => id.toLocaleLowerCase().includes(query));
    this.matches = ids.length;
    this.page = Math.min(this.page, Math.max(0, Math.ceil(ids.length / this.pageSize) - 1));
    this.rows = ids.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
  }
  select(): void {
    this.hulls.sync(); this.refresh();
    if (this.shared.available && this.shared.includedIds.length) this.hulls.selectRecords(this.shared.includedIds, this.selectionMode);
  }
  get isCurrentComparison(): boolean { return this.uniqueGroupIds.length === this.hulls.state.compared.length
    && this.uniqueGroupIds.every(id => this.hulls.state.compared.includes(id)); }
  openOverlaps(): void {
    const state = this.hulls.common.session.state;
    state[HULL_RESULTS_VIEW_PREFERENCES_KEY] = { ...normalizeHullResultsViewPreferences(state[HULL_RESULTS_VIEW_PREFERENCES_KEY]),
      scope: 'comparison', comparisonPlotId: 'overlaps' };
    this.hulls.openWorkspace({ task: 'results' });
  }
  ngOnDestroy(): void { this.subscription.unsubscribe(); }
}
