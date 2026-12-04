import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import type { HullCohortMembership } from '@app/contactTraceCommonServices/analytical-hulls.model';

@Component({
  selector: 'app-cohort-memberships', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (memberships.length) {
    <span class="analytical-cohort-memberships" role="list" aria-label="Cohort memberships"
      title="Saved cohort memberships. Filters do not change these memberships.">
      @for (cohort of memberships; track cohort.id) {
        <span class="analytical-cohort-membership" role="listitem" [attr.data-cohort-id]="cohort.id">
          <span class="analytical-cohort-membership-dot" aria-hidden="true" [style.background-color]="cohort.color"></span>{{ cohort.label }}
        </span>
      }
    </span>
  } @else { <span class="text-muted">None</span> }`,
})
export class CohortMembershipsComponent {
  @Input() memberships: readonly HullCohortMembership[] = [];
}

/** Tooltips use DOM text nodes so imported cohort names are never interpreted as HTML. */
export function appendCohortMemberships(tooltip: HTMLElement | null, memberships: readonly HullCohortMembership[]): void {
  if (!tooltip || !memberships.length) return;
  const section = tooltip.ownerDocument.createElement('div');
  section.className = 'analytical-cohort-tooltip';
  const heading = tooltip.ownerDocument.createElement('strong');
  heading.textContent = 'Cohorts'; section.append(heading);
  const labels = tooltip.ownerDocument.createElement('span');
  labels.className = 'analytical-cohort-memberships'; labels.setAttribute('role', 'list');
  labels.setAttribute('aria-label', 'Cohort memberships');
  memberships.forEach(cohort => {
    const label = tooltip.ownerDocument.createElement('span'), dot = tooltip.ownerDocument.createElement('span');
    label.className = 'analytical-cohort-membership'; label.setAttribute('role', 'listitem');
    dot.className = 'analytical-cohort-membership-dot'; dot.setAttribute('aria-hidden', 'true');
    dot.style.backgroundColor = cohort.color;
    label.append(dot, tooltip.ownerDocument.createTextNode(cohort.label)); labels.append(label);
  });
  section.append(labels); tooltip.append(section);
}
