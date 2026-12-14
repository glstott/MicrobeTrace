import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AnnotationStateService } from './annotation-state.service';
import { AnnotationAdapter, AnnotationAnchor, AnnotationItem, AnnotationPoint, VisualizationAnnotation, annotationContext, annotationId, annotationLines } from './annotation.model';
import { annotationSettingFields, createAnnotationAdapter } from './annotation-adapters';
import { AnnotationExportGeometry, AnnotationSurface, markAnnotationSurface, registerAnnotationSurface } from './annotation-export';

@Component({
  selector: 'app-visualization-annotations', standalone: true, imports: [CommonModule, FormsModule],
  templateUrl: './annotation-layer.component.html', styleUrls: ['./annotation-layer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnotationLayerComponent implements AfterViewInit, OnDestroy {
  @Input() view: any;
  @Input() kind = '';
  @ViewChild('overlay') overlay?: ElementRef<SVGSVGElement>;
  @ViewChild('textInput') textInput?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('tools') tools?: ElementRef<HTMLElement>;
  adapter: AnnotationAdapter;
  context = '';
  rect = { left: 0, top: 0, width: 0, height: 0 };
  records: VisualizationAnnotation[] = [];
  rendered: Array<{ note: VisualizationAnnotation; point: AnnotationPoint; lines: string[]; height: number }> = [];
  items: AnnotationItem[] = [];
  draft: VisualizationAnnotation | null = null;
  placement: AnnotationAnchor['kind'] = 'fixed';
  itemKey = '';
  itemSearch = '';
  managerOpen = false;
  placing = false;
  message = '';
  keyboardPoint: AnnotationPoint = { x: 50, y: 50 };
  readonly uid = annotationId();
  private timer: ReturnType<typeof setTimeout>;
  private unregister?: () => void;
  private stateRef: unknown;
  private destroyed = false;
  private reattaching = false;
  private moving?: { note: VisualizationAnnotation; start: AnnotationPoint; initial: AnnotationPoint; resize: boolean; width: number };
  private measureContext = document.createElement('canvas').getContext('2d');
  private readonly pointerMove = (e: PointerEvent) => this.onPointerMove(e);
  private readonly pointerUp = (e: PointerEvent) => this.onPointerUp(e);
  constructor(private host: ElementRef<HTMLElement>, public store: AnnotationStateService, private zone: NgZone, private cd: ChangeDetectorRef) {}
  ngAfterViewInit(): void {
    const root = this.host.nativeElement.parentElement!;
    if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
    this.adapter = createAnnotationAdapter(this.kind, this.view, root, () => this.store.datasetKey);
    const toolbar = root.querySelector('[id^="tool-btn-container"], header .actions');
    if (toolbar && this.tools) { this.tools.nativeElement.classList.add('in-toolbar'); toolbar.appendChild(this.tools.nativeElement); }
    const registration: AnnotationSurface = { adapter: this.adapter, records: () => {
      const records = this.store.state.records.filter(r => r.surface === this.adapter.surfaceKey);
      if (!this.adapter.resolveItem && records.some(r => r.anchor.kind === 'item' && r.context === annotationContext(this.adapter.context()))) this.items = this.adapter.items();
      return records;
    },
      point: note => this.resolve(note), exportPoint: (note, geometry) => this.exportPoint(note, geometry) };
    this.unregister = registerAnnotationSurface(registration);
    window.addEventListener('pointermove', this.pointerMove);
    window.addEventListener('pointerup', this.pointerUp);
    window.addEventListener('pointercancel', this.pointerUp);
    this.zone.runOutsideAngular(() => this.schedule());
  }
  private schedule(): void {
    if (this.destroyed) return;
    if (this.host.nativeElement.parentElement?.getClientRects().length) this.refresh();
    this.timer = setTimeout(() => this.schedule(), 100);
  }
  private syncSettings(): void {
    const state = this.store.state, fields = annotationSettingFields[this.kind];
    if (!fields) return;
    if (this.stateRef !== state) {
      this.stateRef = state;
      const saved = state.viewSettings[this.kind] as Record<string, unknown>;
      if (saved) {
        fields.forEach(key => { if (Object.prototype.hasOwnProperty.call(saved, key)) this.view[key] = JSON.parse(JSON.stringify(saved[key])); });
        if (this.kind === 'Gantt Chart' && this.view.ganttEntries?.length) this.view.ganttChartData = this.view.ganttEntries.map((e: any) => ({
          ...this.view.makeGanttEntry(e.entryName, e.startDate, e.endDate, e.color), annotationEntryId: e.id,
        }));
        if (this.kind === 'Sankey' && this.view.SankeyFieldNames?.length > 1) this.view.updateGraph();
        if (this.kind === 'Alignment View') { this.view.onSeqTypeChange?.(); }
        this.view.cdref?.markForCheck?.();
        setTimeout(() => { if (!this.destroyed) this.view.cdref?.detectChanges?.(); });
      }
    }
    const settings = Object.fromEntries(fields.map(key => [key, this.view[key]]).filter(([, v]) => v !== undefined));
    if (annotationContext(settings) !== annotationContext(state.viewSettings[this.kind])) state.viewSettings[this.kind] = JSON.parse(JSON.stringify(settings));
  }
  refresh(): void {
    if (!this.adapter || this.destroyed) return;
    try {
      this.syncSettings();
      const surface = this.adapter.surface();
      if (!surface) { if (this.rect.width) { this.rect.width = 0; this.cd.detectChanges(); } return; }
      markAnnotationSurface(surface);
      const b = surface.getBoundingClientRect(), h = this.host.nativeElement.getBoundingClientRect();
      this.rect = { left: b.left - h.left, top: b.top - h.top, width: b.width, height: b.height };
      this.context = annotationContext(this.adapter.context());
      this.records = this.store.state.records.filter(r => r.surface === this.adapter.surfaceKey);
      if ((!this.adapter.resolveItem && this.records.some(r => r.context === this.context && r.anchor.kind === 'item')) || this.placement === 'item' && this.draft) this.items = this.adapter.items();
      const notes = this.records.filter(r => r.context === this.context).map(r => this.moving?.note.id === r.id ? this.moving.note : r);
      this.rendered = notes.flatMap(note => {
        const p = this.resolve(note); if (!p) return [];
        const lines = this.lines(note);
        return [{ note, point: p, lines, height: Math.max(1, lines.length) * note.fontSize * 1.2 }];
      });
      this.cd.detectChanges();
    } catch (error) { console.warn('Annotation view is not ready.', error); }
  }
  lines(note: VisualizationAnnotation): string[] {
    if (this.measureContext) this.measureContext.font = note.fontSize + 'px Arial, sans-serif';
    return annotationLines(note.text, note.width, s => this.measureContext?.measureText(s).width ?? s.length * note.fontSize * .6);
  }
  resolve(note: VisualizationAnnotation): AnnotationPoint | null {
    if (note.context !== annotationContext(this.adapter.context())) return null;
    const a = note.anchor, bounds = this.adapter.surface()?.getBoundingClientRect();
    if (!bounds) return null;
    if (a.kind === 'fixed') return { x: a.x * bounds.width, y: a.y * bounds.height };
    if (a.kind === 'position') return this.adapter.project(a.value);
    const target = this.adapter.resolveItem ? this.adapter.resolveItem(a.key) : this.items.find(item => item.key === a.key);
    return target ? { x: target.point.x + a.offset.x, y: target.point.y + a.offset.y } : null;
  }
  private exportPoint(note: VisualizationAnnotation, geometry: AnnotationExportGeometry): AnnotationPoint | null {
    // Export resolves targets afresh, including nodes outside the current camera.
    const p = this.resolve(note); if (!p) return null;
    const b = this.adapter.surface()!.getBoundingClientRect();
    if (geometry.fromViewport) {
      if (note.anchor.kind === 'item') {
        const anchor = note.anchor;
        const target = this.adapter.resolveItem ? this.adapter.resolveItem(anchor.key) : this.items.find(i => i.key === anchor.key);
        if (!target) return null;
        const q = geometry.fromViewport(target.point);
        return { x: q.x + note.anchor.offset.x, y: q.y + note.anchor.offset.y };
      }
      return geometry.fromViewport(p);
    }
    return { x: p.x * geometry.width / b.width, y: p.y * geometry.height / b.height };
  }
  reason(note: VisualizationAnnotation): string {
    if (note.context !== this.context) return 'Hidden: different plot settings';
    return this.resolve(note) ? '' : 'Hidden: target unavailable';
  }
  get matchingItems(): AnnotationItem[] {
    const query = this.itemSearch.toLowerCase();
    return this.items.filter(i => !query || i.label.toLowerCase().includes(query)).slice(0, 100);
  }
  add(): void {
    if (!this.rect.width || !this.rect.height) return;
    this.message = ''; this.placement = 'fixed'; this.itemKey = ''; this.itemSearch = '';
    this.draft = { id: annotationId(), surface: this.adapter.surfaceKey, context: this.context, text: '', fontSize: 16, color: '#202020', width: 220, anchor: { kind: 'fixed', x: .15, y: .15 } };
    this.focusEditor();
  }
  edit(note: VisualizationAnnotation): void {
    this.reattaching = false;
    this.draft = JSON.parse(JSON.stringify(note)); this.placement = note.anchor.kind;
    this.itemKey = note.anchor.kind === 'item' ? note.anchor.key : '';
    this.itemSearch = ''; this.message = ''; this.focusEditor();
  }
  private focusEditor(): void { setTimeout(() => this.textInput?.nativeElement.focus()); }
  modeChanged(): void {
    if (!this.draft) return;
    this.reattaching = true;
    this.items = this.adapter.items();
    this.message = 'Choose a position on the visualization.';
    if (this.placement === 'fixed') this.draft.anchor = { kind: 'fixed', x: .15, y: .15 };
    else if (this.placement === 'item') { this.itemKey = ''; this.draft.anchor = { kind: 'item', key: '', offset: { x: 12, y: -22 } }; }
    else { const value = this.adapter.unproject({ x: this.rect.width / 2, y: this.rect.height / 2 }); if (value) this.draft.anchor = { kind: 'position', value }; }
  }
  selectItem(): void { if (this.draft) this.draft.anchor = { kind: 'item', key: this.itemKey, offset: { x: 12, y: -22 } }; }
  beginPlace(): void {
    this.placing = true; this.keyboardPoint = { x: this.rect.width / 2, y: this.rect.height / 2 };
    setTimeout(() => this.overlay?.nativeElement.focus());
  }
  placeEvent(event: PointerEvent): void {
    event.stopPropagation(); event.preventDefault();
    const b = this.overlay!.nativeElement.getBoundingClientRect();
    this.place({ x: event.clientX - b.left, y: event.clientY - b.top });
  }
  private place(p: AnnotationPoint): void {
    if (!this.draft) return;
    this.draft.context = this.context;
    if (this.placement === 'fixed') this.draft.anchor = { kind: 'fixed', x: p.x / this.rect.width, y: p.y / this.rect.height };
    else if (this.placement === 'position') {
      const value = this.adapter.unproject(p);
      if (!value) { this.message = 'A data position is not available here yet.'; return; }
      this.draft.anchor = { kind: 'position', value };
    } else {
      this.items = this.adapter.items();
      const closest = this.items.reduce<AnnotationItem | null>((best, item) => !best || Math.hypot(item.point.x - p.x, item.point.y - p.y) < Math.hypot(best.point.x - p.x, best.point.y - p.y) ? item : best, null);
      if (!closest || Math.hypot(closest.point.x - p.x, closest.point.y - p.y) > 40) { this.message = 'Choose an item or select it from the list.'; return; }
      this.itemKey = closest.key; this.selectItem();
    }
    this.placing = false; this.message = ''; this.focusEditor();
  }
  placementKey(event: KeyboardEvent): void {
    if (!this.placing) return;
    event.stopPropagation();
    if (event.key === 'Escape') { this.placing = false; this.focusEditor(); }
    else if (event.key === 'Enter') this.place(this.keyboardPoint);
    else if (event.key.startsWith('Arrow')) { event.preventDefault(); const step = event.shiftKey ? 20 : 5;
      this.keyboardPoint = { x: Math.max(0, Math.min(this.rect.width, this.keyboardPoint.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0))), y: Math.max(0, Math.min(this.rect.height, this.keyboardPoint.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0))) }; }
  }
  save(): void {
    if (!this.draft) return;
    if (!this.draft.text.trim()) { this.message = 'Enter some text.'; return; }
    if (this.placement === 'item' && (!this.itemKey || !this.items.some(i => i.key === this.itemKey))
      && (this.reattaching || !this.records.some(r => r.id === this.draft!.id))) { this.message = 'Choose an available item to attach the note.'; return; }
    if (this.placement !== this.draft.anchor.kind) { this.message = 'Choose a position for the selected placement.'; return; }
    this.draft.fontSize = Math.max(6, Math.min(144, Number(this.draft.fontSize) || 16));
    this.store.save(this.draft); this.cancel(); this.refresh();
  }
  cancel(): void { this.draft = null; this.placing = false; this.message = ''; }
  remove(note: VisualizationAnnotation): void { this.store.remove(note.id); if (this.draft?.id === note.id) this.cancel(); this.refresh(); }
  reattach(note: VisualizationAnnotation): void { this.edit(note); this.draft!.context = this.context; this.modeChanged(); }
  startDrag(event: PointerEvent, note: VisualizationAnnotation, resize = false): void {
    if (event.button !== 0 || this.placing) return;
    event.preventDefault(); event.stopPropagation();
    const p = this.resolve(note); if (!p) return;
    this.moving = { note: JSON.parse(JSON.stringify(note)), start: { x: event.clientX, y: event.clientY }, initial: p, resize, width: note.width };
  }
  private moveTo(note: VisualizationAnnotation, p: AnnotationPoint): void {
    const a = note.anchor;
    if (a.kind === 'fixed') { a.x = p.x / this.rect.width; a.y = p.y / this.rect.height; }
    else if (a.kind === 'position') { const value = this.adapter.unproject(p); if (value) a.value = value; }
    else { const target = this.adapter.resolveItem ? this.adapter.resolveItem(a.key) : this.items.find(i => i.key === a.key); if (target) a.offset = { x: p.x - target.point.x, y: p.y - target.point.y }; }
  }
  private onPointerMove(event: PointerEvent): void {
    const drag = this.moving; if (!drag) return;
    if (drag.resize) drag.note.width = Math.max(24, Math.min(4000, drag.width + event.clientX - drag.start.x));
    else this.moveTo(drag.note, { x: drag.initial.x + event.clientX - drag.start.x, y: drag.initial.y + event.clientY - drag.start.y });
    this.refresh();
  }
  private onPointerUp(event: PointerEvent): void {
    const drag = this.moving; if (!drag) return;
    this.moving = undefined;
    if (event.type !== 'pointercancel') {
      this.store.save(drag.note);
      if (!drag.resize && Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) < 3) this.zone.run(() => this.edit(drag.note));
    }
    this.refresh();
  }
  noteKey(event: KeyboardEvent, note: VisualizationAnnotation): void {
    event.stopPropagation();
    if (event.key === 'Enter') { event.preventDefault(); this.edit(note); }
    else if (event.key === 'Delete') { event.preventDefault(); this.remove(note); }
    else if (event.key.startsWith('Arrow')) {
      event.preventDefault(); const p = this.resolve(note); if (!p) return;
      const copy = JSON.parse(JSON.stringify(note)), step = event.shiftKey ? 10 : 1;
      this.moveTo(copy, { x: p.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), y: p.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0) });
      this.store.save(copy); this.refresh();
    }
  }
  editorKey(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Escape') this.cancel();
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); this.save(); }
  }
  ngOnDestroy(): void {
    if (this.stateRef === this.store.state) this.syncSettings();
    this.destroyed = true; clearTimeout(this.timer); this.unregister?.();
    this.tools?.nativeElement.remove();
    window.removeEventListener('pointermove', this.pointerMove); window.removeEventListener('pointerup', this.pointerUp); window.removeEventListener('pointercancel', this.pointerUp);
  }
}
