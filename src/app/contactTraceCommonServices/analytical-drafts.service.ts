import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import type { CohortCreationMethod, CohortEditorDraft } from './analytical-cohorts.model';
import type { CohortDateDraft } from './analytical-date-cohorts.model';
import type { HullBaseline, HullConfig, HullState } from './analytical-hulls.model';

export interface HullConfigurationDraft { config: HullConfig; customMetric: boolean; }
type DraftAction = 'replace' | 'reload' | 'save';
type DraftDecision = 'review' | 'discard' | 'save' | 'cancel';

/** Drafts belong to the open session, outside the state written to session files. */
@Injectable({ providedIn: 'root' })
export class AnalyticalDraftsService {
  readonly cohortDrafts = new Map<string, CohortEditorDraft>();
  readonly changes = new Subject<void>();
  readonly discarded = new Subject<void>();
  readonly reviewRequested = new Subject<'cohorts' | 'configuration'>();
  pending: { action: DraftAction } | null = null;
  newCohortName = '';
  newCohortMethod: CohortCreationMethod = '';
  newCohortDates?: CohortDateDraft;
  newBaselineName = '';
  baselineImport?: HullBaseline;
  baselineImportOwner?: HullState;
  private owner?: HullState;
  private retainedConfiguration?: HullConfigurationDraft;
  private editor?: { owner: HullState; read: () => HullConfigurationDraft | undefined; discard: () => void };
  private resolve?: (allowed: boolean) => void;

  bindSession(owner: HullState): void {
    if (owner === this.owner) return;
    this.decide('cancel');
    this.owner = owner; this.cohortDrafts.clear(); this.newCohortName = ''; this.newCohortMethod = ''; this.newCohortDates = undefined; this.newBaselineName = '';
    this.baselineImport = undefined; this.baselineImportOwner = undefined; this.retainedConfiguration = undefined; this.editor = undefined;
  }
  configurationDraft(): HullConfigurationDraft | undefined {
    return this.editor?.owner === this.owner ? this.editor.read() : this.retainedConfiguration;
  }
  registerConfigurationEditor(owner: HullState, read: () => HullConfigurationDraft | undefined, discard: () => void): () => void {
    const editor = { owner, read, discard }; this.editor = editor;
    return () => {
      if (this.editor !== editor) return;
      this.retainedConfiguration = owner === this.owner ? read() : undefined;
      this.editor = undefined;
    };
  }
  get hasNewCohort(): boolean { return !!this.newCohortName.trim() || !!this.newCohortDates; }
  get hasChanges(): boolean { return this.cohortDrafts.size > 0 || this.hasNewCohort || !!this.newBaselineName.trim()
    || !!this.baselineImport || !!this.configurationDraft(); }
  get description(): string {
    return [this.cohortDrafts.size ? this.cohortDrafts.size + ' unsaved cohort ' + (this.cohortDrafts.size === 1 ? 'draft' : 'drafts') : '',
      this.hasNewCohort ? 'an uncreated cohort' : '', this.newBaselineName.trim() ? 'an uncaptured baseline name' : '',
      this.baselineImport ? 'a baseline import preview' : '', this.configurationDraft() ? 'unapplied summary settings' : ''].filter(Boolean).join(' and ');
  }
  request(action: DraftAction): Promise<boolean> {
    if (this.pending) return Promise.resolve(false);
    if (!this.hasChanges) return Promise.resolve(true);
    this.pending = { action };
    const result = new Promise<boolean>(resolve => this.resolve = resolve);
    this.changes.next(); return result;
  }
  decide(decision: DraftDecision): void {
    const pending = this.pending, resolve = this.resolve;
    if (!pending) return;
    this.pending = null; this.resolve = undefined;
    const allowed = decision === 'discard' && pending.action !== 'save' || decision === 'save' && pending.action === 'save';
    if (allowed && decision === 'discard') {
      this.cohortDrafts.clear(); this.newCohortName = ''; this.newCohortMethod = ''; this.newCohortDates = undefined; this.newBaselineName = '';
      this.baselineImport = undefined; this.baselineImportOwner = undefined; this.retainedConfiguration = undefined;
      if (this.editor?.owner === this.owner) this.editor.discard();
      this.discarded.next();
    }
    resolve?.(allowed); this.changes.next();
    if (decision === 'review') this.review();
  }
  review(): void { this.reviewRequested.next(this.cohortDrafts.size || this.hasNewCohort ? 'cohorts' : 'configuration'); }
  beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasChanges) return;
    event.preventDefault(); event.returnValue = '';
  }
}
