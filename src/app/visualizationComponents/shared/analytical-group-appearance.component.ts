import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule, NgModel } from '@angular/forms';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { DEFAULT_HULL_POLYGON_APPEARANCE, HULL_POLYGON_APPEARANCE_PRESETS, HullPolygonAppearance } from '@app/contactTraceCommonServices/analytical-hulls-appearance.model';

@Component({
  selector: 'app-analytical-group-appearance', standalone: true, imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `@if (hulls.hasVisibleBoundaries) {
    <details data-testid="hull-polygon-appearance">
      <summary>Analytical group appearance</summary>
      <p>Applies immediately to group and cohort boundaries in 2D Network. Saved with the session.</p>
      <fieldset class="presets">
        <legend>Style presets</legend>
        <div class="preset-buttons" role="group" aria-label="Boundary style presets">
          @for (preset of presets; track preset.id) {
            <button type="button" class="btn btn-sm" [attr.aria-pressed]="currentStyle === preset.label"
              [title]="preset.description" (click)="change(preset.values)">{{ preset.label }}</button>
          }
        </div>
        <p class="preset-note">Presets keep your colors. <span role="status">Current style: {{ currentStyle }}</span></p>
      </fieldset>
      <figure class="preview">
        <svg viewBox="0 0 300 160" role="img" [attr.aria-labelledby]="id + '-preview-title ' + id + '-preview-description'">
          <title [id]="id + '-preview-title'">Boundary style preview</title>
          <desc [id]="id + '-preview-description'">Two illustrative groups with records and links.
            {{ formatted('fillOpacity', 100) }} percent fill opacity, {{ formatted('borderOpacity', 100) }} percent border opacity,
            {{ formatted('borderWidth', 1) }} pixel border width and {{ formatted('padding', 1) }} pixel padding.</desc>
          @for (offset of [0, 80]; track offset; let i = $index) {
            <polygon [attr.points]="previewPoints(offset)" [attr.fill]="previewColors[i]" [attr.fill-opacity]="appearance.fillOpacity"
              [attr.stroke]="appearance.borderColor || previewColors[i]" [attr.stroke-opacity]="appearance.borderOpacity"
              [attr.stroke-width]="appearance.borderWidth" stroke-linejoin="round" vector-effect="non-scaling-stroke"></polygon>
          }
          <g fill="none" stroke="#64748b" stroke-width="1.5"><path d="M65 65L115 90L160 60L210 95M65 65L160 60M115 90L210 95"></path></g>
          <g fill="#ffffff" stroke="#334155" stroke-width="2">
            <circle cx="65" cy="65" r="6"></circle><circle cx="115" cy="90" r="6"></circle>
            <circle cx="160" cy="60" r="6"></circle><circle cx="210" cy="95" r="6"></circle>
          </g>
        </svg>
        <figcaption>Illustrative groups, records and links.</figcaption>
      </figure>
      <div class="control"><label [for]="id + '-colors'">Boundary colors</label>
        <select [id]="id + '-colors'" class="form-control form-control-sm" [ngModel]="appearance.colorMode" (ngModelChange)="change({colorMode: $event})">
          <option value="group">Existing group colors</option><option value="custom">One color</option>
        </select>
      </div>
      @if (appearance.colorMode === 'custom') {
        <div class="control"><label [for]="id + '-color'">Boundary color</label><input [id]="id + '-color'" type="color" [ngModel]="appearance.color" (ngModelChange)="change({color: $event})"></div>
      }
      @for (control of controls; track control.key) {
        <div class="control"><label [for]="id + '-' + control.key">{{ control.label }}</label>
          <div class="range"><input [id]="id + '-' + control.key" type="range" min="0" [max]="control.max" [step]="control.step"
            [ngModel]="appearance[control.key] * control.multiplier" (ngModelChange)="setNumber(control.key, $event)">
            <input #numberModel="ngModel" class="form-control form-control-sm number" [id]="id + '-' + control.key + '-value'"
              type="number" min="0" [max]="control.max" step="any" [attr.aria-label]="control.label + ' value (' + control.unit.trim() + ')'"
              [ngModel]="formatted(control.key, control.multiplier)" (ngModelChange)="setNumber(control.key, $event)"
              (blur)="restoreNumber(numberModel, control.key, control.multiplier)">
            <span class="unit" aria-hidden="true">{{ control.unit }}</span></div>
        </div>
      }
      <label class="match-color"><input type="checkbox" [ngModel]="!appearance.borderColor" (ngModelChange)="change({borderColor: $event ? null : appearance.color})"> Match border to boundary color</label>
      @if (appearance.borderColor) {
        <div class="control"><label [for]="id + '-border-color'">Border color</label><input [id]="id + '-border-color'" type="color" [ngModel]="appearance.borderColor" (ngModelChange)="change({borderColor: $event})"></div>
      }
      <button type="button" class="btn btn-link btn-sm" (click)="reset()">Reset boundary appearance</button>
    </details>
  }`,
  styles: [`:host {display:block} details {margin:.75rem 0;padding:.75rem;border:1px solid var(--p-content-border-color,#dce3eb);border-radius:4px}
    summary {font-size:.95rem;font-weight:600;cursor:pointer} p {font-size:.8rem;color:var(--p-text-muted-color,#61718b);margin:.75rem 0}
    .control {display:grid;grid-template-columns:minmax(100px,1fr) minmax(100px,1.5fr);align-items:center;gap:.75rem;margin:.75rem 0}
    label {font-size:.875rem;margin:0}.range {display:flex;align-items:center;gap:.4rem;min-width:0}.range input[type=range] {width:100%;min-width:0;flex:1}
    .range .number {width:5rem;flex:0 0 5rem;min-width:0;text-align:right}.unit {font-size:.8rem;min-width:1.2rem}
    .match-color {display:flex;align-items:center;gap:.5rem;margin:.75rem 0}
    input[type=color] {width:100%;height:30px}.btn {padding:0}
    .presets {border:0;padding:0;margin:.75rem 0}.presets legend {font-size:.875rem;font-weight:600;margin-bottom:.4rem}
    .preset-buttons {display:flex;flex-wrap:wrap;gap:.4rem}.preset-buttons .btn {padding:.25rem .5rem;background:#f8fafc;color:#24374b;border:1px solid #cbd5e1}
    .preset-buttons .btn[aria-pressed=true] {background:#2563eb;border-color:#2563eb;color:white}
    .preset-buttons .btn:focus-visible {outline:2px solid #2563eb;outline-offset:2px}.presets .preset-note {margin:.4rem 0;font-size:.8rem}
    .preview {margin:.75rem 0;border:1px solid #dce3eb;border-radius:4px;background:#fff;overflow:hidden}
    .preview svg {display:block;width:100%;max-height:145px}.preview figcaption {padding:.25rem .5rem;font-size:.75rem;color:#46576b}
    @media(max-width:600px) {.control {grid-template-columns:minmax(80px,1fr) minmax(0,1.65fr);gap:.4rem}.range .number {width:4.5rem;flex-basis:4.5rem}}`],
})
export class AnalyticalGroupAppearanceComponent {
  private static nextId = 0;
  readonly id = 'hull-appearance-' + AnalyticalGroupAppearanceComponent.nextId++;
  readonly presets = HULL_POLYGON_APPEARANCE_PRESETS;
  readonly controls = [
    { key: 'fillOpacity', label: 'Fill opacity', max: 100, step: .1, multiplier: 100, unit: '%' },
    { key: 'borderOpacity', label: 'Border opacity', max: 100, step: .1, multiplier: 100, unit: '%' },
    { key: 'borderWidth', label: 'Border width', max: 10, step: .1, multiplier: 1, unit: ' px' },
    { key: 'padding', label: 'Boundary padding', max: 60, step: 1, multiplier: 1, unit: ' px' },
  ] as const;
  constructor(public hulls: AnalyticalHullsService, cd: ChangeDetectorRef, destroyRef: DestroyRef) {
    hulls.changes.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => cd.markForCheck());
  }
  get appearance(): HullPolygonAppearance { return this.hulls.polygonAppearance; }
  get currentStyle(): string {
    const appearance = this.appearance;
    const matches = (values: Pick<HullPolygonAppearance, typeof this.controls[number]['key']>) =>
      this.controls.every(control => Math.abs(appearance[control.key] - values[control.key]) < 1e-8);
    return this.presets.find(preset => matches(preset.values))?.label || (matches(DEFAULT_HULL_POLYGON_APPEARANCE) ? 'Default' : 'Custom');
  }
  get previewColors(): string[] {
    if (this.appearance.colorMode === 'custom') return [this.appearance.color, this.appearance.color];
    const colors = this.hulls.groups.filter(group => group.includedIds.length && !this.hulls.state.collapsed.includes(group.id)
      && (group.source === 'cohort' ? this.hulls.state.showCohorts : this.hulls.common.session.style.widgets['polygons-show'] === true))
      .map(group => group.color).filter(color => /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(color));
    return [colors[0] || '#2563eb', colors[1] || '#e67e22'];
  }
  previewPoints(offset: number): string {
    const center = { x: 100 + offset, y: 78 }, padding = this.appearance.padding * .4;
    return [[50, 35], [125, 35], [155, 88], [100, 125], [45, 95]].map(([x, y]) => {
      x += offset;
      const distance = Math.max(1, Math.hypot(x - center.x, y - center.y));
      return (x + (x - center.x) * padding / distance) + ',' + (y + (y - center.y) * padding / distance);
    }).join(' ');
  }
  change(value: Partial<HullPolygonAppearance>): void { this.hulls.setPolygonAppearance(value); }
  setNumber(key: typeof this.controls[number]['key'], value: unknown): void {
    if ((typeof value !== 'number' && typeof value !== 'string') || typeof value === 'string' && value.trim() === '' || !Number.isFinite(Number(value))) return;
    const control = this.controls.find(control => control.key === key)!;
    this.change({ [key]: Number(value) / control.multiplier });
  }
  formatted(key: typeof this.controls[number]['key'], multiplier: number): number { return Number((this.appearance[key] * multiplier).toPrecision(12)); }
  restoreNumber(input: NgModel, key: typeof this.controls[number]['key'], multiplier: number): void {
    input.control.setValue(this.formatted(key, multiplier), { emitEvent: false, emitViewToModelChange: false });
  }
  reset(): void { this.change({ ...DEFAULT_HULL_POLYGON_APPEARANCE }); }
}
