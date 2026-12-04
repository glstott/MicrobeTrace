import { ChangeDetectorRef, Component, OnDestroy, ViewChild } from '@angular/core';
import { ContextMenu, ContextMenuModule } from 'primeng/contextmenu';
import { MenuItem } from 'primeng/api';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';

/** The same selection action is available from each record view. */
@Component({
  selector: 'app-analytical-selection-context-menu', standalone: true,
  imports: [ContextMenuModule],
  template: `<p-contextmenu [model]="items" appendTo="body" ariaLabel="Selected record actions"
    styleClass="analytical-selection-context-menu" [baseZIndex]="1200" (onHide)="opened = false"></p-contextmenu>`,
})
export class AnalyticalSelectionContextMenuComponent implements OnDestroy {
  @ViewChild(ContextMenu) private menu!: ContextMenu;
  items: MenuItem[] = [];
  opened = false;
  private subscription: Subscription;
  constructor(private hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    this.subscription = hulls.changes.subscribe(() => {
      if (this.opened) { this.updateItems(); this.cd.markForCheck(); }
    });
  }
  private updateItems(): void {
    this.items = [{ label: 'Save selection as cohort', disabled: !this.hulls.selectedOriginalIds().length,
      command: () => this.hulls.openSelectionCohort() }];
  }
  show(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest('input, textarea, select, button, [contenteditable="true"], [role="combobox"]')) return;
    event.preventDefault(); event.stopPropagation();
    this.hulls.initialize(); this.hulls.sync(); this.updateItems(); this.opened = true;
    this.cd.detectChanges(); this.menu.show(event); this.cd.detectChanges();
    // Focus before returning: immediate keyboard input must not reach the source row or map.
    this.menu.rootmenu()?.sublistViewChild()?.nativeElement.focus();
  }
  onContextKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, button, [contenteditable="true"], [role="combobox"]')) return;
    const bounds = target.getBoundingClientRect();
    event.preventDefault(); event.stopPropagation();
    this.show(new MouseEvent('contextmenu', { clientX: bounds.left + 12, clientY: bounds.top + 12 }));
  }
  ngOnDestroy(): void { this.subscription.unsubscribe(); }
}
