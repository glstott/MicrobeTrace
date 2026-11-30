import { Component, Input } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';
import { TooltipPassThroughOptions } from 'primeng/types/tooltip';

@Component({
  selector: 'app-analytical-help',
  standalone: true,
  imports: [TooltipModule],
  template: `
    <button type="button" class="btn btn-sm help-button" [attr.aria-label]="'About ' + label" [attr.aria-describedby]="descriptionId"
      [pTooltip]="text" tooltipEvent="both" tooltipPosition="top" appendTo="body"
      [pTooltipPT]="tooltipStyles" [autoHide]="false" [showDelay]="150">
      <i class="pi pi-info-circle" aria-hidden="true"></i>
    </button>
    <span class="sr-only" [id]="descriptionId">{{ text }}</span>
  `,
  styles: [`
    :host { display: inline-flex; vertical-align: middle; }
    .help-button {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 1.5rem; min-height: 1.5rem; padding: .125rem;
      color: var(--p-text-muted-color); line-height: 1; border: 0;
    }
    .help-button:hover { color: var(--p-primary-color); background: var(--p-content-hover-background); }
    .help-button:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 2px; }
    .pi { font-size: .875rem; }
  `],
})
export class AnalyticalHelpComponent {
  private static nextId = 0;
  readonly descriptionId = `analytical-help-${AnalyticalHelpComponent.nextId++}`;
  readonly tooltipStyles: TooltipPassThroughOptions = {
    root: { style: { maxWidth: 'min(20rem, calc(100vw - 2rem))' } },
    text: { style: { fontSize: '14px', fontWeight: '400', lineHeight: '1.4' } },
  };
  @Input() label = '';
  @Input() text = '';
}
