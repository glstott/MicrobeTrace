import { Directive, ElementRef, HostListener, Inject, Injectable, OnDestroy } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Dialog } from 'primeng/dialog';

@Injectable({ providedIn: 'root' })
export class ExportTriggerFocus {
  private trigger: HTMLElement | null = null;
  record(element: HTMLElement): void { this.trigger = element; }
  take(): HTMLElement | null { const element = this.trigger; this.trigger = null; return element; }
}

@Directive({ selector: 'button[appExportTrigger]', standalone: true })
export class ExportTriggerDirective {
  constructor(private element: ElementRef<HTMLElement>, private focus: ExportTriggerFocus) {}
  @HostListener('click') record(): void { this.focus.record(this.element.nativeElement); }
}

/** Return to the export action, while preserving focus moved into a linked view. */
@Directive({ selector: 'p-dialog[appExportDialog]', standalone: true })
export class ExportDialogFocusDirective implements OnDestroy {
  private opener: HTMLElement | null = null;
  private popup: HTMLElement | null = null;
  private subscriptions: Array<{ unsubscribe(): void }>;
  constructor(private dialog: Dialog, private focus: ExportTriggerFocus, @Inject(DOCUMENT) private document: Document) {
    this.subscriptions = [
      dialog.onShow.subscribe(() => { this.opener = focus.take(); this.popup = dialog.container(); }),
      dialog.onHide.subscribe(() => this.restore()),
    ];
  }
  private restore(): void {
    const opener = this.opener, popup = this.popup;
    setTimeout(() => {
      const active = this.document.activeElement;
      if (active && active !== this.document.body && active !== this.document.documentElement && !popup?.contains(active)) return;
      const modal = this.document.querySelector<HTMLElement>('.p-dialog[aria-modal="true"]');
      if (modal && modal !== popup && modal.getClientRects().length) return;
      const target = opener?.isConnected && opener.getClientRects().length ? opener :
        this.document.querySelector<HTMLElement>('[data-testid="app-file-menu-button"]');
      target?.focus();
    });
  }
  ngOnDestroy(): void { this.subscriptions.forEach(subscription => subscription.unsubscribe()); }
}
