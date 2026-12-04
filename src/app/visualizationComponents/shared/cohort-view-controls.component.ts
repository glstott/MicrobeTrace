import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { MenuModule } from 'primeng/menu';
import type { Menu } from 'primeng/menu';
import { Subject, takeUntil } from 'rxjs';
import { CohortView, CohortViewScopeService } from '@app/contactTraceCommonServices/cohort-view-scope.service';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { hullNodeId } from '@app/contactTraceCommonServices/analytical-hulls.model';

@Component({
  selector: 'app-cohort-view-actions', standalone: true, imports: [MenuModule],
  template: `<button class="btn btn-light btn-sm" type="button" (click)="toggleMenu($event, menu)"
    aria-haspopup="menu" [attr.aria-label]="'Use cohort ' + label">Use cohort <i class="pi pi-angle-down" aria-hidden="true"></i></button>
    <p-menu #menu [popup]="true" appendTo="body" [model]="items"></p-menu>`,
  styles: [`:host {display:inline-block} button {white-space:nowrap}`],
})
export class CohortViewActionsComponent {
  @Input() groupId = '';
  @Input() label = 'cohort';
  readonly destinations = ['Table', 'Map', 'Epi Curve'].map(view => ({ label: 'Open in ' + view,
    command: () => this.scopes.open(view as CohortView, this.groupId) }));
  readonly sharedFilterAction = { label: 'Show only this cohort', disabled: false,
    command: () => this.hulls.showOnlyCohort(this.groupId) };
  readonly items = [...this.destinations, { separator: true }, this.sharedFilterAction];
  constructor(private scopes: CohortViewScopeService, public hulls: AnalyticalHullsService) {}
  toggleMenu(event: Event, menu: Menu): void {
    this.sharedFilterAction.disabled = this.hulls.common.session.state?.['analyticalCohortFilter']?.groupId === this.groupId;
    menu.toggle(event);
  }
}

@Component({
  selector: 'app-cohort-shared-filter', standalone: true,
  template: `@if (scope; as scope) {
    <section class="network-subset-filter-notice" data-testid="cohort-shared-filter" aria-label="Shared cohort filter" role="status">
      <span><strong>Shared filter · Cohort: {{ scope.label }}</strong>
        @if (scope.available) {
          <span> · {{ included }} included / {{ loaded }} loaded original {{ loaded === 1 ? 'record' : 'records' }}</span>
          @if (unresolved) { <span> · {{ unresolved }} unresolved {{ unresolved === 1 ? 'ID' : 'IDs' }}</span> }
          <span class="scope-detail">Existing filters and view scopes still apply.</span>
        } @else { <span class="scope-detail">This saved cohort is unavailable. No records are included until it is restored or this filter is cleared.</span> }
      </span>
      <button class="btn btn-sm btn-link" type="button" data-testid="cohort-shared-filter-clear" (click)="hulls.clearCohortFilter()">Clear cohort filter</button>
    </section>
  }`,
  styles: [`:host {display:block} .network-subset-filter-notice {display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap;padding:.4rem .65rem;border:1px solid #d5dce3;background:#f8f9fa;color:#343a40;font-size:.85rem;overflow-wrap:anywhere} .scope-detail {display:block} button {flex-shrink:0}`],
})
export class CohortSharedFilterComponent implements OnInit, OnDestroy {
  scope?: ReturnType<AnalyticalHullsService['common']['getCohortFilterScope']>;
  included = 0; loaded = 0; unresolved = 0;
  private destroy$ = new Subject<void>();
  constructor(public hulls: AnalyticalHullsService, private cdref: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.hulls.initialize();
    this.hulls.changes.pipe(takeUntil(this.destroy$)).subscribe(() => this.refresh());
    this.refresh();
  }
  private refresh(): void {
    const common = this.hulls.common;
    this.scope = common.getCohortFilterScope();
    if (this.scope) {
      const ids = new Set(this.scope.nodeIds);
      this.loaded = common.session.data.nodes.filter(node => ids.has(hullNodeId(node))).length;
      this.unresolved = ids.size - this.loaded;
      this.included = common.getVisibleNodes().filter(node => ids.has(hullNodeId(node))).length;
    }
    this.cdref.markForCheck();
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}

@Component({
  selector: 'app-cohort-view-scope', standalone: true,
  template: `@if (scopes.scope(view); as scope) {
    <section class="cohort-view-scope" aria-label="Cohort view scope" data-testid="cohort-view-scope" role="status">
      <div><strong>Cohort: {{ scope.label }}</strong>
        @if (scope.available) { <span> · {{ scope.loaded }} loaded original {{ scope.loaded === 1 ? 'record' : 'records' }}</span>
          @if (scope.unresolved) { <span> · {{ scope.unresolved }} unresolved IDs</span> }
          <small>Scope applies to this {{ view }} view. Existing filters still apply.</small>
          @if (view === 'Table') { <small>Links and recalculated clusters use only scoped records.</small> }
        } @else { <small>This saved cohort is unavailable. Clear the scope to use the view's normal data.</small> }
      </div>
      <button class="btn btn-light btn-sm" type="button" (click)="scopes.clear(view)">Clear cohort scope</button>
    </section>
  }`,
  styles: [`:host {display:block} .cohort-view-scope {display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:.4rem .65rem;border:1px solid #d5dce3;background:#f8f9fa;color:#343a40;font-size:.85rem;overflow-wrap:anywhere}
    small {display:block} button {flex-shrink:0} @media(max-width:500px){.cohort-view-scope{align-items:flex-start;flex-wrap:wrap}}`],
})
export class CohortViewScopeComponent implements OnInit, OnDestroy {
  @Input() view: CohortView = 'Table';
  private destroy$ = new Subject<void>();
  constructor(public scopes: CohortViewScopeService, private cdref: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.scopes.initialize();
    this.scopes.changes.pipe(takeUntil(this.destroy$)).subscribe(() => this.cdref.markForCheck());
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}
