import { ChangeDetectorRef, Component, Input, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AccordionModule } from 'primeng/accordion';
import { AnalyticalHelpComponent } from './analytical-help.component';
import { CohortViewActionsComponent } from '../shared/cohort-view-controls.component';
import { AnalyticalDateCohortBuilderComponent } from './analytical-date-cohort-builder.component';
import { Subscription } from 'rxjs';
import * as Papa from 'papaparse';
import { saveAs } from 'file-saver';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { HullCohort, HullState, validateHullCohorts } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { CohortCreationMethod, CohortImportIssue, CohortImportMode, CohortImportPlan, cohortMemberLines, inspectCohortCsv,
  inspectCohortJson, planCohortImport, unionCohortMembers } from '@app/contactTraceCommonServices/analytical-cohorts.model';
import { CohortDateDraft, CohortDateIndex, CohortDatePreview, cloneCohortDateDraft, cohortDateDraft, cohortDateDraftKey,
  indexCohortDates, previewCohortDates, suggestDateCohortName } from '@app/contactTraceCommonServices/analytical-date-cohorts.model';

@Component({
  selector: 'app-analytical-cohort-manager', standalone: true,
  imports: [CommonModule, FormsModule, AccordionModule, AnalyticalHelpComponent, AnalyticalDateCohortBuilderComponent, CohortViewActionsComponent],
  templateUrl: './analytical-cohort-manager.component.html',
  styleUrls: ['./analytical-cohort-manager.component.scss'],
})
export class AnalyticalCohortManagerComponent implements OnDestroy {
  @Input() active = true;
  mode: 'library' | 'create' | 'edit' | 'import' = 'library';
  librarySearch = '';
  libraryPage = 0;
  readonly libraryPageSize = 15;
  private libraryKey = '';
  private libraryMatches: HullCohort[] = [];
  private savedCohortIds = new Set<string>();
  get newName(): string { return this.hulls.drafts.newCohortName; }
  set newName(value: string) { this.hulls.drafts.newCohortName = value; }
  get creationMethod(): CohortCreationMethod { return this.mode === 'import' ? 'import' : this.hulls.drafts.newCohortMethod; }
  chooseCreationMethod(method: CohortCreationMethod): void {
    if (method !== 'import') this.hulls.drafts.newCohortMethod = method;
    this.mode = method === 'import' ? 'import' : 'create';
    this.cd.markForCheck();
  }
  startCreate(): void {
    this.rememberDraft();
    if (!this.hulls.drafts.hasNewCohort) this.hulls.drafts.newCohortMethod = '';
    this.mode = 'create';
    this.cd.markForCheck();
  }
  continueCreating(): void {
    if (!this.hulls.drafts.newCohortMethod) this.hulls.drafts.newCohortMethod = this.hulls.drafts.newCohortDates ? 'dates' : 'selection';
    this.mode = 'create';
  }
  private pristineDates = cohortDateDraft();
  private dateIndexes = new Map<string, { key: string; index: CohortDateIndex }>();
  get newDates(): CohortDateDraft { return this.hulls.drafts.newCohortDates ?? this.pristineDates; }
  newDateIndex!: CohortDateIndex;
  newDatePreview!: CohortDatePreview;
  editorDates?: CohortDateDraft;
  editorDateIndex?: CohortDateIndex;
  editorDatePreview?: CohortDatePreview;
  dateAdded: string[] = [];
  dateRemoved: string[] = [];
  managePanels: string[] = [];
  selectedIds: string[] = [];
  selectedOutsideScope = 0;
  editingId = '';
  draftName = '';
  memberText = '';
  memberFormat: 'lines' | 'json' = 'lines';
  mergeSourceId = '';
  editorIds: string[] = [];
  savedMemberJson = '';
  unresolvedEditorIds: string[] = [];
  editorLoaded = 0;
  editorIncluded = 0;
  editorError = '';
  editorStale = false;
  importName = '';
  importMode: CohortImportMode = 'merge';
  importIssues: CohortImportIssue[] = [];
  importPreview: HullCohort[] | null = null;
  importPlan: CohortImportPlan | null = null;
  importTotals = { add: 0, update: 0, unchanged: 0, remove: 0 };
  reading = false;
  notice = '';
  error = '';
  private original: HullCohort | null = null;
  private originalMemberText = '';
  private owner: HullState;
  private signature = '';
  private inputRevision = '';
  private readNumber = 0;
  private alive = true;
  private subscription: Subscription;

  constructor(public hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {
    this.refresh();
    this.subscription = hulls.changes.subscribe(() => { this.refresh(); this.cd.markForCheck(); });
    this.subscription.add(hulls.drafts.discarded.subscribe(() => {
      const id = this.editingId; this.original = null; this.loadEditor(id); this.updateDatePreviews(); this.cd.markForCheck();
    }));
  }
  reviewDrafts(): void {
    this.managePanels = ['manage-cohorts'];
    const id = this.hasDraft(this.editingId) ? this.editingId : this.hulls.cohortDrafts.keys().next().value;
    if (id) this.editCohort(id); else this.continueCreating();
    this.cd.markForCheck();
  }
  get localCohorts(): HullCohort[] { return this.hulls.state?.cohorts || []; }
  private filteredCohorts(): HullCohort[] {
    const key = JSON.stringify([this.signature, this.librarySearch, [...this.hulls.cohortDrafts.keys()]]);
    if (key !== this.libraryKey) {
      this.libraryKey = key;
      const query = this.librarySearch.trim().toLocaleLowerCase();
      this.libraryMatches = [...this.localCohorts, ...this.removedDrafts.map(draft => ({ ...draft.original, name: draft.name || draft.original.name }))]
        .filter(cohort => !query || (cohort.name + ' ' + cohort.id).toLocaleLowerCase().includes(query));
    }
    return this.libraryMatches;
  }
  get libraryCount(): number { return this.filteredCohorts().length; }
  get libraryFirst(): number { return this.libraryCount ? this.currentLibraryPage * this.libraryPageSize + 1 : 0; }
  get libraryRows(): HullCohort[] {
    return this.filteredCohorts().slice(this.currentLibraryPage * this.libraryPageSize, (this.currentLibraryPage + 1) * this.libraryPageSize);
  }
  private get currentLibraryPage(): number { return Math.min(this.libraryPage, Math.max(0, Math.ceil(this.libraryCount / this.libraryPageSize) - 1)); }
  changeLibraryPage(offset: number): void { this.libraryPage = Math.max(0, this.currentLibraryPage + offset); }
  showLibrary(): void { this.rememberDraft(); this.mode = 'library'; }
  shortReference(id: string): string { return id.length > 22 ? id.slice(0, 12) + '…' + id.slice(-6) : id; }
  isRemoved(id: string): boolean { return !this.savedCohortIds.has(id); }
  async copyReference(): Promise<void> {
    try { await navigator.clipboard.writeText(this.editingId); if (this.alive) this.notice = 'Reference ID copied.'; }
    catch { if (this.alive) this.error = 'Could not copy. Select and copy the reference ID shown above.'; }
    this.cd.markForCheck();
  }
  createEmpty(): void {
    this.action(() => { const id = this.hulls.createLocalCohort(this.newName, []); this.discardNew(); this.editCohort(id); });
  }
  get editable(): boolean { return !!this.original; }
  get dateRecipeDirty(): boolean {
    return !!this.editorDates && cohortDateDraftKey(this.editorDates) !== cohortDateDraftKey(cohortDateDraft(this.original?.dateCriteria));
  }
  get canUpdateFromDates(): boolean {
    return !!this.editorDates && !!this.editorDatePreview?.criteria && !this.editorDatePreview.error && !!this.draftName.trim()
      && !this.editorStale && (this.dateRecipeDirty || this.draftName !== this.original?.name || !!this.dateAdded.length || !!this.dateRemoved.length);
  }
  get canSaveDateName(): boolean {
    return !!this.editorDates && !this.dateRecipeDirty && !!this.draftName.trim() && this.draftName !== this.original?.name && !this.editorStale;
  }
  get hasMultilineIds(): boolean { return this.editorIds.some(id => /[\r\n]/.test(id)); }
  get editorDirty(): boolean {
    return !!this.original && (this.editorStale || !!this.editorError || this.draftName !== this.original.name
      || this.memberText !== this.originalMemberText || this.dateRecipeDirty);
  }
  get removedDrafts() {
    const saved = new Set(this.localCohorts.map(cohort => cohort.id));
    return [...this.hulls.cohortDrafts.values()].filter(draft => !saved.has(draft.original.id));
  }
  get unsavedDraftCount(): number {
    const ids = new Set(this.hulls.cohortDrafts.keys());
    if (this.editingId) this.editorDirty ? ids.add(this.editingId) : ids.delete(this.editingId);
    return ids.size;
  }
  hasDraft(id: string): boolean { return id === this.editingId ? this.editorDirty : this.hulls.cohortDrafts.has(id); }
  get editorRemoved(): boolean { return !!this.original && !this.localCohorts.some(cohort => cohort.id === this.editingId); }
  get importChanges(): number { return this.importPlan?.changes.filter(change => change.action !== 'unchanged').length || 0; }
  private refresh(): void {
    if (this.owner !== this.hulls.state) {
      this.libraryKey = '';
      this.mode = 'library';
      this.owner = this.hulls.state; this.original = null; this.editingId = '';
      this.dateIndexes.clear(); this.pristineDates = cohortDateDraft(undefined, this.hulls.state?.config.dateField || '');
      this.cancelImport(); this.notice = ''; this.error = '';
      this.loadEditor(this.hulls.cohortEditingId);
    }
    this.selectedIds = this.hulls.selectedOriginalIds();
    this.selectedOutsideScope = this.selectedIds.filter(id => !this.hulls.context?.includedIds.has(id)).length;
    const signature = this.hulls.localCohortSignature, revision = this.hulls.context?.revision || '';
    if (signature !== this.signature || revision !== this.inputRevision) {
      this.savedCohortIds = new Set(this.localCohorts.map(cohort => cohort.id));
      this.signature = signature; this.inputRevision = revision;
      if (this.original) {
        const current = this.localCohorts.find(cohort => cohort.id === this.original!.id);
        const changed = JSON.stringify(current) !== JSON.stringify(this.original);
        if (changed && !this.editorDirty) this.loadEditor(current?.id || '');
        else { this.editorStale = changed; this.updateEditorPreview(); }
      }
      this.refreshImport();
    }
    this.updateDatePreviews(true);
  }
  private dateIndex(field: string, refresh: boolean): CohortDateIndex {
    const cached = this.dateIndexes.get(field);
    if (cached && !refresh) return cached.index;
    const included = this.hulls.context?.includedIds || new Set<string>();
    const key = field && this.hulls.fields.includes(field)
      ? JSON.stringify([...this.hulls.nodes].map(([id, node]) => [id, String(node[field] ?? ''), included.has(id)])) : 'unavailable';
    if (cached?.key === key) return cached.index;
    const index = indexCohortDates(this.hulls.nodes, included, this.hulls.fields, field);
    for (const key of this.dateIndexes.keys()) {
      if (key !== this.newDates.field && key !== this.editorDates?.field) this.dateIndexes.delete(key);
    }
    this.dateIndexes.set(field, { key, index });
    return index;
  }
  private updateDatePreviews(refresh = false): void {
    if (!this.hulls.drafts.newCohortDates && this.pristineDates.field !== (this.hulls.state?.config.dateField || ''))
      this.pristineDates = cohortDateDraft(undefined, this.hulls.state?.config.dateField || '');
    this.newDateIndex = this.dateIndex(this.newDates.field, refresh);
    this.newDatePreview = previewCohortDates(this.newDates, this.newDateIndex);
    this.dateAdded = []; this.dateRemoved = [];
    if (!this.editorDates || !this.original) { this.editorDateIndex = undefined; this.editorDatePreview = undefined; return; }
    this.editorDateIndex = this.editorDates.field === this.newDates.field ? this.newDateIndex : this.dateIndex(this.editorDates.field, refresh);
    this.editorDatePreview = previewCohortDates(this.editorDates, this.editorDateIndex);
    const saved = new Set(this.original.nodeIds), matched = new Set(this.editorDatePreview.ids);
    this.dateAdded = this.editorDatePreview.ids.filter(id => !saved.has(id));
    this.dateRemoved = this.original.nodeIds.filter(id => !matched.has(id));
  }
  changeNewDates(draft: CohortDateDraft): void {
    this.hulls.drafts.newCohortMethod = 'dates';
    const suggestion = suggestDateCohortName(this.newDates);
    this.hulls.drafts.newCohortDates = cloneCohortDateDraft(draft);
    if (!this.newName.trim() || this.newName === suggestion) this.newName = suggestDateCohortName(draft);
    this.updateDatePreviews();
  }
  discardNew(): void {
    this.newName = ''; this.hulls.drafts.newCohortMethod = ''; this.hulls.drafts.newCohortDates = undefined; this.updateDatePreviews();
  }
  changeEditorDates(draft: CohortDateDraft): void {
    this.editorDates = cloneCohortDateDraft(draft); this.updateDatePreviews(); this.rememberDraft();
  }
  createFromDates(): void {
    this.action(() => {
      const owner = this.owner;
      this.hulls.sync();
      if (owner !== this.hulls.state) throw new Error('The session changed. Review the current records before creating a cohort.');
      this.updateDatePreviews(true);
      const preview = this.newDatePreview;
      if (preview.error || !preview.criteria) throw new Error(preview.error);
      if (!preview.ids.length) throw new Error('Choose dates matching at least one loaded record.');
      const id = this.hulls.createLocalCohort(this.newName || suggestDateCohortName(this.newDates), preview.ids, preview.criteria);
      this.discardNew(); this.editCohort(id);
    });
  }
  updateFromDates(): void {
    this.action(() => {
      this.hulls.sync(); this.updateDatePreviews(true);
      if (!this.canUpdateFromDates || !this.original) return;
      this.hulls.updateLocalCohort({ ...this.original, name: this.draftName,
        nodeIds: this.editorDatePreview!.ids, dateCriteria: this.editorDatePreview!.criteria }, this.original, this.owner);
      const id = this.editingId;
      this.hulls.cohortDrafts.delete(id); this.original = null; this.loadEditor(id);
    });
  }
  private action(work: () => void): void {
    try { this.error = ''; work(); this.notice = this.hulls.message; }
    catch (error) { this.error = (error as Error).message; }
  }
  createFromSelection(): void {
    this.action(() => {
      this.hulls.sync();
      const ids = this.hulls.selectedOriginalIds();
      if (!ids.length) throw new Error('Select original records before creating a cohort.');
      const id = this.hulls.createLocalCohort(this.newName, ids);
      this.discardNew(); this.editCohort(id);
    });
  }
  copyInspected(): void {
    this.action(() => {
      this.hulls.sync();
      const group = this.hulls.inspected;
      if (!group) throw new Error('Inspect a group before copying it.');
      const id = this.hulls.createLocalCohort(this.newName.trim() || group.label + ' (copy)', [...group.loadedIds, ...group.unresolvedIds]);
      this.discardNew(); this.editCohort(id);
    });
  }
  editCohort(id: string): void {
    this.mode = id ? 'edit' : 'library';
    if (id === this.editingId && this.original) return;
    this.rememberDraft(); this.loadEditor(id);
  }
  private rememberDraft(): void {
    if (!this.original || this.owner !== this.hulls.state) return;
    if (!this.editorDirty) { this.hulls.cohortDrafts.delete(this.editingId); return; }
    this.hulls.cohortDrafts.set(this.editingId, {
      original: { ...this.original, nodeIds: [...this.original.nodeIds] }, name: this.draftName,
      memberText: this.memberText, memberFormat: this.memberFormat, originalMemberText: this.originalMemberText,
      mergeSourceId: this.mergeSourceId,
      ...(this.editorDates ? { dates: cloneCohortDateDraft(this.editorDates) } : {}),
    });
  }
  private loadEditor(id: string): void {
    const saved = this.localCohorts.find(value => value.id === id), draft = this.hulls.cohortDrafts.get(id);
    const cohort = draft?.original || saved;
    this.editingId = cohort?.id || ''; this.hulls.cohortEditingId = this.editingId;
    this.original = cohort ? validateHullCohorts([cohort])[0] : null;
    this.editorDates = draft?.dates ? cloneCohortDateDraft(draft.dates) : cohort?.dateCriteria ? cohortDateDraft(cohort.dateCriteria) : undefined;
    this.editorStale = false; this.editorError = ''; this.mergeSourceId = '';
    if (!cohort) {
      this.draftName = ''; this.memberText = ''; this.originalMemberText = ''; this.editorIds = [];
      this.unresolvedEditorIds = []; this.editorLoaded = 0; this.editorIncluded = 0; this.updateDatePreviews(); return;
    }
    if (draft) {
      this.draftName = draft.name; this.memberText = draft.memberText; this.memberFormat = draft.memberFormat;
      this.originalMemberText = draft.originalMemberText; this.mergeSourceId = draft.mergeSourceId;
    } else {
      this.draftName = cohort.name; this.writeMembers(cohort.nodeIds); this.originalMemberText = this.memberText;
    }
    this.editorStale = JSON.stringify(saved) !== JSON.stringify(this.original);
    this.updateEditorPreview();
  }
  discardEditor(): void {
    const id = this.editingId;
    this.hulls.cohortDrafts.delete(id); this.original = null; this.loadEditor(id);
  }
  private writeMembers(ids: string[]): void {
    this.memberFormat = ids.some(id => /[\r\n]/.test(id)) ? 'json' : this.memberFormat;
    this.memberText = this.memberFormat === 'json' ? JSON.stringify(ids, null, 2) : ids.join('\n');
  }
  changeFormat(format: 'lines' | 'json'): void {
    if (this.editorError) return;
    if (format === 'lines' && this.editorIds.some(id => /[\r\n]/.test(id))) {
      this.error = 'These IDs contain line breaks. Keep JSON format to preserve their exact values.'; return;
    }
    this.error = ''; this.memberFormat = format; this.writeMembers(this.editorIds);
  }
  updateEditorPreview(): void {
    this.editorError = '';
    try {
      const ids = this.memberFormat === 'json' ? JSON.parse(this.memberText) : cohortMemberLines(this.memberText);
      this.editorIds = validateHullCohorts([{ id: this.editingId, name: this.draftName, nodeIds: ids }])[0].nodeIds;
    } catch (error) { this.editorError = (error as Error).message; this.editorIds = []; }
    this.unresolvedEditorIds = this.editorIds.filter(id => !this.hulls.nodes.has(id));
    this.editorLoaded = this.editorIds.length - this.unresolvedEditorIds.length;
    this.savedMemberJson = this.editorDates ? JSON.stringify(this.editorIds, null, 2) : '';
    this.editorIncluded = this.editorIds.filter(id => this.hulls.context?.includedIds.has(id)).length;
    this.updateDatePreviews();
    this.rememberDraft();
  }
  useSelection(replace: boolean): void {
    if (this.editorError && !replace) return;
    this.writeMembers(replace ? this.hulls.selectedOriginalIds() : unionCohortMembers(this.editorIds, this.hulls.selectedOriginalIds()));
    this.updateEditorPreview();
  }
  mergeIntoDraft(): void {
    const source = this.localCohorts.find(cohort => cohort.id === this.mergeSourceId && cohort.id !== this.editingId);
    if (!source || this.editorError) return;
    this.writeMembers(unionCohortMembers(this.editorIds, source.nodeIds)); this.updateEditorPreview();
  }
  saveEditor(): void {
    this.updateEditorPreview();
    if (!this.original || this.editorError || this.editorStale || this.editorDates && !this.canSaveDateName) return;
    this.action(() => {
      this.hulls.updateLocalCohort({ ...this.original!, name: this.draftName, nodeIds: this.editorIds }, this.original!, this.owner);
      const id = this.editingId;
      this.hulls.cohortDrafts.delete(id); this.original = null; this.loadEditor(id);
    });
  }
  saveAsNew(): void {
    this.updateEditorPreview();
    if (!this.original || !this.editorStale || this.editorError) return;
    const owner = this.owner, priorId = this.editingId, name = this.draftName, ids = [...this.editorIds];
    this.action(() => {
      this.hulls.sync();
      if (owner !== this.hulls.state) throw new Error('The session changed. Review the current cohorts before creating one.');
      this.updateDatePreviews(true);
      if (this.editorDates && this.editorDatePreview?.error) throw new Error(this.editorDatePreview.error);
      const id = this.hulls.createLocalCohort(name, this.editorDates ? this.editorDatePreview!.ids : ids, this.editorDatePreview?.criteria);
      this.hulls.cohortDrafts.delete(priorId); this.original = null; this.loadEditor(id);
    });
  }
  deleteCohort(): void {
    if (!this.original || this.editorStale) return;
    this.action(() => { this.hulls.deleteLocalCohort(this.original!, this.owner); this.editCohort(''); });
  }
  undo(): void { this.action(() => { this.hulls.undoCohortChange(); this.editCohort(''); }); }

  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    if (!file) return;
    this.cancelImport(); this.importName = file.name; this.reading = true;
    const read = this.readNumber, owner = this.hulls.state;
    try {
      const text = await file.text();
      if (!this.alive || read !== this.readNumber || owner !== this.hulls.state) return;
      if (/\.json$/i.test(file.name)) {
        const result = inspectCohortJson(JSON.parse(text)); this.importIssues = result.issues;
        this.importPreview = result.issues.length ? null : result.cohorts;
      } else {
        const parsed = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', dynamicTyping: false });
        const result = inspectCohortCsv(parsed.data as Record<string, unknown>[], parsed.meta.fields || []);
        this.importIssues = [...parsed.errors.map(issue => ({ row: issue.row === undefined ? undefined : issue.row + 2, message: issue.message })), ...result.issues];
        if (Object.keys((parsed.meta as any).renamedHeaders || {}).length)
          this.importIssues.push({ row: 1, message: 'CSV column names must be unique.' });
        this.importPreview = this.importIssues.length ? null : result.cohorts;
      }
      this.refreshImport();
    } catch (error) {
      if (this.alive && read === this.readNumber && owner === this.hulls.state)
        this.importIssues = [{ message: (error as Error).message }];
    } finally {
      input.value = '';
      if (this.alive && read === this.readNumber) { this.reading = false; this.cd.markForCheck(); }
    }
  }
  cancelImport(): void {
    this.readNumber++; this.reading = false; this.importName = ''; this.importIssues = [];
    this.importPreview = null; this.importPlan = null;
  }
  refreshImport(): void {
    this.importPlan = this.importPreview ? planCohortImport(this.localCohorts, this.importPreview, this.importMode, new Set(this.hulls.nodes.keys())) : null;
    this.importTotals = { add: 0, update: 0, unchanged: 0, remove: 0 };
    this.importPlan?.changes.forEach(change => this.importTotals[change.action]++);
  }
  applyImport(): void {
    if (!this.importPlan || this.importIssues.length || this.reading) return;
    this.action(() => {
      this.hulls.replaceLocalCohorts(this.importPlan!.cohorts,
        this.importMode === 'replace' ? 'Replaced local cohorts' : 'Added or updated local cohorts', this.signature, this.owner);
      this.cancelImport();
      this.mode = 'library';
    });
  }
  private downloadCsv(rows: Record<string, any>[], name: string): void {
    saveAs(new Blob([Papa.unparse(rows, { escapeFormulae: true })], { type: 'text/csv;charset=utf-8' }), name);
  }
  downloadIssues(): void { this.downloadCsv(this.importIssues.map(issue => ({ row_or_entry: issue.row ?? '', message: issue.message })), 'cohort-import-issues.csv'); }
  downloadChangeReport(): void {
    if (!this.importPlan) return;
    this.downloadCsv(this.importPlan.changes.map(change => ({ cohort_id: change.cohort.id, cohort_name: change.cohort.name,
      previous_name: change.previousName || '', action: change.action, matched: change.matched,
      added_ids: JSON.stringify(change.addedIds), removed_ids: JSON.stringify(change.removedIds),
      unresolved_ids: JSON.stringify(change.unresolvedIds) })), 'cohort-import-changes.csv');
  }
  downloadTemplate(): void {
    this.downloadCsv([{ cohort_id: 'example-cohort', cohort_name: 'Example cohort', member_id: 'replace-with-original-record-id' }], 'analytical-cohort-template.csv');
  }
  downloadDefinitions(): void {
    saveAs(new Blob([JSON.stringify({ cohorts: validateHullCohorts(this.localCohorts) }, null, 2)], { type: 'application/json' }), 'analytical-cohorts.json');
  }
  ngOnDestroy(): void { this.rememberDraft(); this.alive = false; this.readNumber++; this.subscription.unsubscribe(); }
}
