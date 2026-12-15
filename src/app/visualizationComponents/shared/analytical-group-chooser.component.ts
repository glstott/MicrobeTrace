import { ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullGroup } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { AnalyticalGroupOverlapComponent } from './analytical-group-overlap.component';

@Component({
  selector: 'app-analytical-group-chooser', standalone: true, imports: [DialogModule, AnalyticalGroupOverlapComponent],
  template: `<p-dialog header="Overlapping groups" [visible]="!!groupIds.length" (visibleChange)="!$event && close()"
    [modal]="true" [closeOnEscape]="true" closeAriaLabel="Close overlapping groups" appendTo="body" [style]="{width: '520px', maxWidth: '95vw'}" [baseZIndex]="4000">
    @if (groupIds.length) {
      <section data-testid="hull-boundary-chooser" aria-label="Choose an overlapping group">
        <p>{{ groups.length }} group boundaries meet here. Choose the group to inspect.</p>
        <ul>@for (group of groups; track group.id) {
          <li><button type="button" class="btn btn-light btn-sm" (click)="inspect(group.id)">Inspect {{ group.label }}</button>
            <small>{{ group.source }} · {{ group.field }} {{ group.sourceId }} · {{ group.includedIds.length }} included / {{ group.loadedIds.length }} loaded records</small></li>
        }</ul>
        <app-analytical-group-overlap [groupIds]="groupIds"></app-analytical-group-overlap>
      </section>
    }
  </p-dialog>`,
  styles: [`ul { list-style: none; padding: 0; max-height: 35vh; overflow-y: auto; } li { padding: .4rem 0; border-bottom: 1px solid #e4e9ef; }
    small { display: block; margin-top: .25rem; overflow-wrap: anywhere; }`],
})
export class AnalyticalGroupChooserComponent implements OnDestroy {
  groupIds: string[] = [];
  groups: AnalyticalHullGroup[] = [];
  private owner: unknown;
  private subscription = new Subscription();
  constructor(public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    this.subscription.add(hulls.boundaryInspectionRequested.subscribe(ids => {
      this.owner = hulls.state; this.groupIds = [...ids]; this.refresh();
    }));
    this.subscription.add(hulls.changes.subscribe(() => { if (this.groupIds.length) this.refresh(); }));
  }
  private refresh(): void {
    const groups = this.groupIds.map(id => this.hulls.byId.get(id));
    if (this.owner !== this.hulls.state || groups.some(group => !group || !group.includedIds.length
      || this.hulls.state.collapsed.includes(group.id)
      || !(group.source === 'cohort' ? this.hulls.state.showCohorts : this.hulls.common.session.style.widgets['polygons-show'] === true))
      || !this.hulls.hasRenderer) this.close();
    else { this.groups = groups as AnalyticalHullGroup[]; this.cd.markForCheck(); }
  }
  inspect(id: string): void { this.close(); this.hulls.inspectGroup(id, true); }
  close(): void { this.groupIds = []; this.groups = []; this.cd.markForCheck(); }
  ngOnDestroy(): void { this.subscription.unsubscribe(); }
}
