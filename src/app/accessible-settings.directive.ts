import { AfterViewInit, Directive, ElementRef, HostListener, NgZone, OnDestroy } from '@angular/core';
import { TabDirective, TabsetComponent } from 'ngx-bootstrap/tabs';

let identity = 0;
@Directive({ selector: 'tab', standalone: true })
export class SettingsTabIdentityDirective {
  constructor(tab: TabDirective) { tab.id ||= `view-settings-tab-${++identity}`; }
}

/** Adapt the installed tabset through its public API, without patching dependencies. */
@Directive({ selector: 'tabset', standalone: true })
export class AccessibleSettingsTabsDirective implements AfterViewInit, OnDestroy {
  private observer?: MutationObserver;
  constructor(private host: ElementRef<HTMLElement>, private tabset: TabsetComponent, private zone: NgZone) {
    tabset.isKeysAllowed = false;
  }
  ngAfterViewInit(): void {
    this.relate();
    this.zone.runOutsideAngular(() => {
      this.observer = new MutationObserver(() => this.relate());
      this.observer.observe(this.host.nativeElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'class'] });
    });
  }
  private relate(): void {
    const host = this.host.nativeElement, list = host.querySelector(':scope > [role=tablist]');
    list?.setAttribute('aria-label', (host.closest('.p-dialog')?.querySelector('.p-dialog-title')?.textContent?.trim() || 'View settings') + ' sections');
    const links = list?.querySelectorAll<HTMLElement>(':scope > li > [role=tab]');
    this.tabset.tabs.forEach((tab, index) => {
      const link = links?.[index], panel = tab.elementRef.nativeElement as HTMLElement;
      if (!link) return;
      const id = tab.id;
      link.parentElement?.setAttribute('role', 'presentation');
      link.parentElement?.removeAttribute('tabindex');
      link.id = `${id}-link`; link.setAttribute('aria-controls', id);
      link.tabIndex = tab.active && !tab.disabled ? 0 : -1;
      link.setAttribute('aria-disabled', String(!!tab.disabled));
      panel.id = id; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', link.id);
    });
  }
  @HostListener('keydown', ['$event']) onKey(event: KeyboardEvent): void {
    const target = (event.target as HTMLElement)?.closest('[role=tab]');
    const links = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(':scope > [role=tablist] > li > [role=tab]'));
    const index = links.indexOf(target as HTMLElement);
    if (index < 0) return;
    const enabled = this.tabset.tabs.map((tab, i) => tab.disabled ? -1 : i).filter(i => i >= 0);
    const current = enabled.indexOf(index);
    let next: number;
    if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = enabled[(current + 1) % enabled.length];
    else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = enabled[(current + enabled.length - 1) % enabled.length];
    else if (event.key === 'Home') next = enabled[0];
    else if (event.key === 'End') next = enabled[enabled.length - 1];
    else if (['Enter', ' '].includes(event.key)) next = index;
    else return;
    event.preventDefault(); event.stopPropagation();
    if (next === undefined) return;
    this.tabset.tabs[next].active = true; this.relate(); links[next].focus();
  }
  ngOnDestroy(): void { this.observer?.disconnect(); }
}

/** Relate existing visible labels to composite controls, including popup search inputs. */
@Directive({ selector: 'p-select,p-multiselect,p-multi-select,p-tree-select,p-select-button', standalone: true })
export class SettingsSelectionLabelDirective implements AfterViewInit, OnDestroy {
  private observer?: MutationObserver;
  private label?: HTMLLabelElement;
  private control?: HTMLElement;
  private readonly focusControl = () => { if (this.control?.getAttribute('aria-disabled') !== 'true') this.control?.focus(); };
  constructor(private host: ElementRef<HTMLElement>, private zone: NgZone) {}
  ngAfterViewInit(): void {
    const element = this.host.nativeElement;
    this.label = (element.id ? Array.from(element.ownerDocument.querySelectorAll('label')).find(label => label.htmlFor === element.id) : null)
      || element.closest('.form-group')?.querySelector('label') || undefined;
    if (!this.label || element.hasAttribute('ariaLabel') || element.hasAttribute('ariaLabelledBy')) return;
    this.label.id ||= `view-control-label-${++identity}`;
    this.label.addEventListener('click', this.focusControl);
    const relate = () => {
      this.control = element.querySelector<HTMLElement>('[role=combobox],[role=group]') || undefined;
      if (this.control && this.control.getAttribute('aria-labelledby') !== this.label!.id) this.control.setAttribute('aria-labelledby', this.label!.id);
    };
    relate();
    this.zone.runOutsideAngular(() => {
      this.observer = new MutationObserver(relate);
      this.observer.observe(element, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-labelledby'] });
    });
  }
  ngOnDestroy(): void { this.observer?.disconnect(); this.label?.removeEventListener('click', this.focusControl); }
}
