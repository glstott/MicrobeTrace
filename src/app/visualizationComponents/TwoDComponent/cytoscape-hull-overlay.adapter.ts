import type { Core } from 'cytoscape';
import type { HullRendererGroup } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { DEFAULT_HULL_POLYGON_APPEARANCE } from '@app/contactTraceCommonServices/analytical-hulls-appearance.model';
import { convexHull, pointInPolygon, polygonArea } from './sigma-network-renderer.adapter';

type Point = { x: number; y: number };
/** Compatibility drawing/input only. Membership and statistics stay in the controller. */
export class CytoscapeHullOverlayAdapter {
  private canvas = document.createElement('canvas');
  private frame: number | null = null;
  private groupsDirty = true;
  private currentGroups: HullRendererGroup[] = [];
  private suppressClick = false;
  private clickTimer: ReturnType<typeof setTimeout> | null = null;
  private polygons: Array<{ group: HullRendererGroup; points: Point[] }> = [];
  private drag: { group: HullRendererGroup; candidates: string[]; start: Point; positions: Map<string, Point>; moved: boolean } | null = null;
  constructor(private cy: Core, private host: HTMLElement, private groups: () => HullRendererGroup[],
    private onInspectGroup: (id: string) => void, private moved: (id: string, p: Point) => void,
    private canDrag: () => boolean,
    private labelStyle = () => ({ show: true, size: 12, position: 'above' }),
    private onInspectGroups?: (ids: readonly string[]) => void) {
    this.canvas.dataset.testid = 'analytical-hull-overlay';
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '0' });
    host.appendChild(this.canvas);
    cy.on('render position pan zoom resize', this.schedule);
    cy.on('add remove data style class', this.invalidate);
    host.addEventListener('pointerdown', this.down, true);
    host.addEventListener('click', this.click, true);
    this.schedule();
  }
  private invalidate = (): void => { this.groupsDirty = true; this.schedule(); };
  refresh(): void { this.invalidate(); }
  private schedule = (): void => {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => { this.frame = null; this.draw(); });
  };
  private shape(points: Point[], padding = 15): Point[] {
    const hull = convexHull(points);
    if (!hull.length) return [];
    if (hull.length < 3) {
      // A padded capsule also works for pairs and coincident nodes.
      const corners = hull.flatMap(p => Array.from({ length: 16 }, (_, i) => ({
        x: p.x + Math.cos(i * Math.PI / 8) * padding, y: p.y + Math.sin(i * Math.PI / 8) * padding,
      })));
      return convexHull(corners);
    }
    const center = hull.reduce((a, p) => ({ x: a.x + p.x / hull.length, y: a.y + p.y / hull.length }), { x: 0, y: 0 });
    return hull.map(p => {
      const d = Math.max(1, Math.hypot(p.x - center.x, p.y - center.y));
      return { x: p.x + (p.x - center.x) * padding / d, y: p.y + (p.y - center.y) * padding / d };
    });
  }
  private draw(): void {
    if (this.cy.destroyed()) return;
    this.cy.nodes('.parent').forEach(node => {
      if (node.style('background-opacity') !== '0' || node.style('text-opacity') !== '0' || node.style('events') !== 'no') {
        node.style({ 'background-opacity': 0, 'border-width': 0, 'text-opacity': 0, events: 'no' });
      }
    });
    const width = this.host.clientWidth, height = this.host.clientHeight, ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, width * ratio); this.canvas.height = Math.max(1, height * ratio);
    this.canvas.style.width = width + 'px'; this.canvas.style.height = height + 'px';
    const context = this.canvas.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    if (this.groupsDirty) { this.currentGroups = this.groups(); this.groupsDirty = false; }
    this.polygons = this.currentGroups.map(group => {
      const nodes = group.nodeIds.map(id => this.cy.getElementById(id)).filter(n => n.length > 0 && n.visible());
      const padding = nodes.reduce((r, n) => Math.max(r, n.renderedOuterWidth() / 2), 7)
        + (group.appearance?.padding ?? DEFAULT_HULL_POLYGON_APPEARANCE.padding);
      return { group, points: this.shape(nodes.map(n => n.renderedPosition()), padding) };
    }).filter(p => p.points.length > 0);
    this.polygons.forEach(({ group, points }) => {
      context.beginPath(); points.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)); context.closePath();
      context.fillStyle = group.color; context.strokeStyle = group.color;
      const appearance = group.appearance || DEFAULT_HULL_POLYGON_APPEARANCE;
      context.globalAlpha = appearance.fillOpacity * group.opacity; context.fill();
      if (appearance.borderWidth > 0 && appearance.borderOpacity > 0) {
        context.globalAlpha = appearance.borderOpacity * group.opacity;
        context.strokeStyle = appearance.borderColor || group.color;
        context.lineWidth = appearance.borderWidth; context.stroke();
      }
      context.globalAlpha = 1;
      const labels = this.labelStyle();
      if (labels.show) {
        const xs = points.map(p => p.x), ys = points.map(p => p.y);
        let x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
        context.textAlign = 'center'; context.textBaseline = 'middle';
        if (labels.position === 'above') { y = Math.min(...ys) - 6; context.textBaseline = 'bottom'; }
        if (labels.position === 'below') { y = Math.max(...ys) + 6; context.textBaseline = 'top'; }
        if (labels.position === 'left') { x = Math.min(...xs) - 6; context.textAlign = 'right'; }
        if (labels.position === 'right') { x = Math.max(...xs) + 6; context.textAlign = 'left'; }
        context.font = Math.max(6, labels.size) + 'px sans-serif'; context.fillText(group.label, x, y);
      }
    });
  }
  private point(event: MouseEvent | PointerEvent): Point {
    const r = this.host.getBoundingClientRect(); return { x: event.clientX - r.left, y: event.clientY - r.top };
  }
  private target(event: MouseEvent | PointerEvent): HullRendererGroup | null {
    return this.targets(event)[0] || null;
  }
  private targets(event: MouseEvent | PointerEvent): HullRendererGroup[] {
    const p = this.point(event);
    const node = this.cy.nodes(':visible').filter(n => !n.isParent() && (() => {
      const b = n.renderedBoundingBox({ includeLabels: false, includeOverlays: false });
      return p.x >= b.x1 - 2 && p.x <= b.x2 + 2 && p.y >= b.y1 - 2 && p.y <= b.y2 + 2;
    })()).first();
    if (node.length) {
      const id = node.data('rendererGroupAggregate') ? node.data('rendererGroupId') : null;
      return id ? [{ id, label: '', color: '', opacity: 1, nodeIds: [node.id()] }] : [];
    }
    return this.polygons.filter(c => pointInPolygon(p, c.points))
      .sort((a, b) => polygonArea(a.points) - polygonArea(b.points) || a.group.id.localeCompare(b.group.id)).map(candidate => candidate.group);
  }
  private down = (event: PointerEvent): void => {
    if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey) return;
    const candidates = this.targets(event), group = candidates[0]; if (!group) return;
    event.preventDefault(); event.stopImmediatePropagation();
    this.drag = { group, candidates: candidates.map(candidate => candidate.id), start: this.point(event), moved: false, positions: new Map(
      group.nodeIds.map(id => [id, { ...this.cy.getElementById(id).position() }] as [string, Point])) };
    window.addEventListener('pointermove', this.move, true); window.addEventListener('pointerup', this.up, true);
    window.addEventListener('pointercancel', this.cancel, true);
  };
  private move = (event: PointerEvent): void => {
    if (!this.drag || !this.canDrag()) return;
    const p = this.point(event), d = { x: p.x - this.drag.start.x, y: p.y - this.drag.start.y };
    if (!this.drag.moved && Math.hypot(d.x, d.y) < 4) return;
    this.drag.moved = true; event.preventDefault(); event.stopImmediatePropagation();
    this.drag.positions.forEach((start, id) => this.cy.getElementById(id).position({
      x: start.x + d.x / this.cy.zoom(), y: start.y + d.y / this.cy.zoom(),
    }));
  };
  private up = (event: PointerEvent): void => {
    if (!this.drag) return;
    this.move(event);
    if (!this.drag.moved) {
      if (this.drag.candidates.length > 1 && this.onInspectGroups) this.onInspectGroups(this.drag.candidates);
      else this.onInspectGroup(this.drag.group.id);
    }
    else this.drag.positions.forEach((_, id) => this.moved(id, this.cy.getElementById(id).position()));
    event.preventDefault(); event.stopImmediatePropagation(); this.cancel();
    this.suppressClick = true;
    if (this.clickTimer) clearTimeout(this.clickTimer);
    this.clickTimer = setTimeout(() => { this.suppressClick = false; this.clickTimer = null; }, 0);
  };
  private click = (event: MouseEvent): void => {
    if (this.suppressClick || this.target(event)) {
      this.suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
    }
  };
  private cancel = (): void => {
    this.drag = null; window.removeEventListener('pointermove', this.move, true);
    window.removeEventListener('pointerup', this.up, true); window.removeEventListener('pointercancel', this.cancel, true);
  };
  destroy(): void {
    this.cancel(); if (this.frame !== null) cancelAnimationFrame(this.frame);
    if (this.clickTimer) clearTimeout(this.clickTimer);
    if (!this.cy.destroyed()) {
      this.cy.off('render position pan zoom resize', this.schedule);
      this.cy.off('add remove data style class', this.invalidate);
    }
    this.host.removeEventListener('pointerdown', this.down, true); this.host.removeEventListener('click', this.click, true);
    this.canvas.remove();
  }
}
