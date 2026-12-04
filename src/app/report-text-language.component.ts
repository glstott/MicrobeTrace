import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { reportLanguage } from './contactTraceCommonServices/report-language';
let nextLanguageControl = 0;
@Component({ selector: 'app-report-text-language', standalone: true, imports: [FormsModule],
  template: `<details><summary>{{ label }} ({{ language || 'en' }})</summary>
    <label [for]="id">{{ label }} code</label><input [id]="id" type="text" [(ngModel)]="draft" (blur)="commit()" [disabled]="disabled"
      [attr.aria-invalid]="!!error" [attr.aria-describedby]="id + '-help' + (error ? ' ' + id + '-error' : '')">
    <p [id]="id + '-help'">Use a language code such as en, es or fr. This marks the language; it does not translate text. Put passages in different languages in separate notes.</p>
    @if (error) { <p role="alert" [id]="id + '-error'">{{ error }} The previous language is retained.</p> }</details>`,
  styles: [`:host{display:block;font-size:.875rem;color:#536a79}summary{cursor:pointer;padding:6px 0}label{display:block}input{max-width:100%;font:inherit;color:#203345;background:#fff;border:1px solid #536a79;padding:6px}:focus-visible{outline:3px solid #145976;outline-offset:3px}[role=alert]{color:#a11c2f}`] })
export class ReportTextLanguageComponent implements OnChanges {
  @Input() label = 'Text language';
  @Input() language?: string;
  @Input() disabled = false;
  @Output() languageChange = new EventEmitter<string | undefined>();
  readonly id = `report-text-language-${++nextLanguageControl}`;
  draft = 'en'; error = '';
  ngOnChanges(): void { this.draft = this.language || 'en'; }
  commit(): void {
    if (this.disabled) return;
    try { const value = reportLanguage(this.draft); this.error = ''; this.draft = value; this.languageChange.emit(value === 'en' ? undefined : value); }
    catch (error) { this.error = (error as Error).message; }
  }
}
