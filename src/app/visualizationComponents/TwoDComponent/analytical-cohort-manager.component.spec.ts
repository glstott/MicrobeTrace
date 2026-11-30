import { ChangeDetectorRef } from '@angular/core';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { normalizeHullState } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { AnalyticalCohortManagerComponent } from './analytical-cohort-manager.component';

describe('cohort editor draft protection', () => {
  let manager: AnalyticalCohortManagerComponent, hulls: AnalyticalHullsService, common: any;
  const detector = () => ({ markForCheck: jasmine.createSpy('markForCheck') } as unknown as ChangeDetectorRef);
  beforeEach(() => {
    const nodes = [{ id: 'A', selected: true }, { id: 'B', selected: false }, { id: 'C', selected: false }];
    const state = normalizeHullState(null);
    state.cohorts = [{ id: 'one', name: 'One', nodeIds: ['A'] }, { id: 'two', name: 'Two', nodeIds: ['B'] },
      { id: 'empty', name: 'Empty', nodeIds: [] }];
    common = { session: { data: { nodes, links: [], nodeFields: ['id'] }, state: { analyticalHulls: state },
      style: { widgets: { 'polygons-foci': 'None' } } }, temp: { style: {} },
      getVisibleNodes: () => nodes, getVisibleLinksForCurrentTimeline: () => [],
      getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null);
    hulls.initialize(); manager = new AnalyticalCohortManagerComponent(hulls, detector());
  });
  afterEach(() => { manager?.ngOnDestroy(); hulls?.ngOnDestroy(); });
  const edit = (id: string, name: string, text?: string) => {
    manager.editCohort(id); manager.draftName = name;
    if (text !== undefined) manager.memberText = text;
    manager.updateEditorPreview();
  };
  it('clears all live editors only after explicit discard and leaves saved definitions unchanged', async () => {
    edit('one', 'Unsaved one', '[invalid'); edit('two', 'Unsaved two');
    const saved = JSON.stringify(hulls.state.cohorts);
    const cancelled = hulls.drafts.request('replace'); hulls.drafts.decide('cancel'); await cancelled;
    expect(manager.draftName).toBe('Unsaved two'); expect(manager.unsavedDraftCount).toBe(2);
    const discarded = hulls.drafts.request('replace'); hulls.drafts.decide('discard'); await discarded;
    expect(manager.editorDirty).toBeFalse(); expect(manager.draftName).toBe('Two');
    expect(manager.unsavedDraftCount).toBe(0); expect(JSON.stringify(hulls.state.cohorts)).toBe(saved);
  });
  it('retains a new cohort name across closing Settings and offers its editor for review', () => {
    manager.newName = 'New investigation'; manager.ngOnDestroy();
    manager = new AnalyticalCohortManagerComponent(hulls, detector());
    expect(manager.newName).toBe('New investigation'); expect(hulls.drafts.hasChanges).toBeTrue();
    manager.reviewDrafts(); expect(manager.managePanels).toEqual(['manage-cohorts']);
  });

  it('retains separate exact drafts, including invalid text, without changing applied definitions', () => {
    const saved = JSON.stringify(hulls.state);
    edit('one', 'One draft', ' A \nC');
    manager.editCohort('two'); manager.memberFormat = 'json'; manager.draftName = ''; manager.memberText = '["B",';
    manager.updateEditorPreview();
    manager.editCohort('one');
    expect(manager.draftName).toBe('One draft'); expect(manager.memberText).toBe(' A \nC');
    expect(manager.memberFormat).toBe('lines'); expect(manager.unsavedDraftCount).toBe(2);
    manager.editCohort('two');
    expect(manager.draftName).toBe(''); expect(manager.memberText).toBe('["B",');
    expect(manager.memberFormat).toBe('json'); expect(manager.editorError).toBeTruthy();
    expect(JSON.stringify(hulls.state)).toBe(saved);
  });
  it('treats invalid membership input on an empty cohort as an unsaved draft', () => {
    manager.editCohort('empty'); manager.memberFormat = 'json'; manager.memberText = '['; manager.updateEditorPreview();
    expect(manager.editorDirty).toBeTrue();
    manager.editCohort('one'); manager.editCohort('empty');
    expect(manager.memberText).toBe('['); expect(manager.editorError).toBeTruthy();
    expect(manager.unsavedDraftCount).toBe(1);
  });
  it('saves only the active draft and keeps other cohorts unapplied', () => {
    edit('one', 'One draft', 'C'); edit('two', 'Two draft'); manager.saveEditor();
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'two').name).toBe('Two draft');
    expect(manager.editorDirty).toBeFalse(); expect(manager.unsavedDraftCount).toBe(1);
    manager.editCohort('one');
    expect(manager.draftName).toBe('One draft'); expect(manager.memberText).toBe('C');
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').nodeIds).toEqual(['A']);
  });
  it('discards only the explicitly chosen draft', () => {
    edit('one', 'One draft'); edit('two', 'Two draft'); manager.discardEditor();
    expect(manager.draftName).toBe('Two'); expect(manager.editorDirty).toBeFalse();
    expect(manager.unsavedDraftCount).toBe(1);
    manager.editCohort('one'); expect(manager.draftName).toBe('One draft');
    manager.editCohort('one'); expect(manager.draftName).toBe('One draft');
  });
  it('keeps the original draft through create-from-selection and copy-inspected actions', () => {
    edit('one', 'One draft', 'C'); manager.newName = 'Selected'; manager.createFromSelection();
    expect(manager.draftName).toBe('Selected'); expect(manager.unsavedDraftCount).toBe(1);
    manager.editCohort('one'); expect(manager.memberText).toBe('C');
    hulls.inspectGroup(hulls.localCohortGroupId('two')); manager.copyInspected();
    expect(manager.draftName).toBe('Two (copy)');
    manager.editCohort('one'); expect(manager.draftName).toBe('One draft'); expect(manager.memberText).toBe('C');
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').name).toBe('One');
  });
  it('restores the active draft if the settings component is recreated', () => {
    edit('one', 'One draft', 'C'); manager.ngOnDestroy();
    manager = new AnalyticalCohortManagerComponent(hulls, detector());
    expect(manager.editingId).toBe('one'); expect(manager.draftName).toBe('One draft');
    expect(manager.memberText).toBe('C'); expect(manager.editorDirty).toBeTrue();
  });
  it('retains a stale draft and can save it separately without overwriting external changes', () => {
    edit('one', 'One draft', 'C'); manager.editCohort('two');
    const original = hulls.state.cohorts.find(cohort => cohort.id === 'one');
    hulls.updateLocalCohort({ ...original, name: 'External', nodeIds: ['B'] }, original);
    manager.editCohort('one'); expect(manager.editorStale).toBeTrue(); expect(manager.draftName).toBe('One draft');
    manager.saveEditor(); expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').name).toBe('External');
    manager.saveAsNew();
    expect(manager.editingId).not.toBe('one'); expect(manager.editorDirty).toBeFalse();
    expect(hulls.state.cohorts.find(cohort => cohort.id === manager.editingId).nodeIds).toEqual(['C']);
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').name).toBe('External');
    expect(manager.unsavedDraftCount).toBe(0);
  });
  it('retains drafts removed by an import and permits saving them under a new ID', () => {
    edit('one', 'One draft', 'C');
    manager.importPreview = [{ id: 'two', name: 'Imported', nodeIds: ['B'] }]; manager.importMode = 'replace';
    manager.refreshImport(); manager.applyImport();
    expect(manager.editorStale).toBeTrue(); expect(manager.editorRemoved).toBeTrue();
    expect(manager.removedDrafts.map(draft => draft.original.id)).toEqual(['one']);
    manager.editCohort('two'); manager.editCohort('one'); expect(manager.memberText).toBe('C');
    manager.saveAsNew();
    expect(manager.editingId).not.toBe('one'); expect(manager.draftName).toBe('One draft');
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'two').name).toBe('Imported');
  });
  it('retains a stale draft even if its text is reverted to the older saved version', () => {
    edit('one', 'One draft');
    const original = hulls.state.cohorts.find(cohort => cohort.id === 'one');
    hulls.updateLocalCohort({ ...original, name: 'External' }, original);
    manager.draftName = 'One'; manager.updateEditorPreview();
    manager.editCohort('two'); manager.editCohort('one');
    expect(manager.draftName).toBe('One'); expect(manager.editorStale).toBeTrue(); expect(manager.editorDirty).toBeTrue();
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').name).toBe('External');
  });
  it('only removes an orphaned draft when it is explicitly discarded', () => {
    edit('one', 'One draft'); manager.editCohort('two');
    hulls.deleteLocalCohort(hulls.state.cohorts.find(cohort => cohort.id === 'one'));
    manager.editCohort('one'); expect(manager.editorRemoved).toBeTrue();
    manager.discardEditor();
    expect(manager.editable).toBeFalse(); expect(manager.removedDrafts).toEqual([]); expect(manager.unsavedDraftCount).toBe(0);
  });
  it('returns to the library without losing a draft and opens that draft for review', () => {
    edit('one', 'Library draft'); manager.showLibrary();
    expect(manager.mode).toBe('library'); expect(manager.hasDraft('one')).toBeTrue();
    manager.reviewDrafts();
    expect(manager.mode).toBe('edit'); expect(manager.draftName).toBe('Library draft');
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').name).toBe('One');
  });
  it('shows a bounded cohort library with name and exact-reference searches', () => {
    hulls.state.cohorts = Array.from({ length: 38 }, (_, index) => ({ id: 'cohort-' + index, name: 'Repeated name', nodeIds: ['A'] }));
    hulls.configure();
    expect(manager.libraryRows.length).toBe(15); manager.changeLibraryPage(1);
    expect(manager.libraryFirst).toBe(16);
    manager.librarySearch = 'cohort-37'; manager.libraryPage = 0;
    expect(manager.libraryRows.map(cohort => cohort.id)).toEqual(['cohort-37']);
  });
  it('retains unsaved work through deleting and undoing a saved cohort', () => {
    edit('one', 'One draft'); manager.deleteCohort();
    expect(manager.removedDrafts.length).toBe(1);
    manager.undo(); manager.editCohort('one');
    expect(manager.draftName).toBe('One draft'); expect(manager.editorStale).toBeFalse();
    expect(hulls.state.cohorts.find(cohort => cohort.id === 'one').name).toBe('One');
  });
  it('refreshes a clean editor when its saved definition changes', () => {
    manager.editCohort('one');
    const original = hulls.state.cohorts.find(cohort => cohort.id === 'one');
    hulls.updateLocalCohort({ ...original, name: 'External' }, original);
    expect(manager.draftName).toBe('External'); expect(manager.editorStale).toBeFalse(); expect(manager.unsavedDraftCount).toBe(0);
  });
  it('clears temporary drafts on session replacement and never applies them to the new session', () => {
    edit('one', 'One draft');
    const original = hulls.state.cohorts.find(cohort => cohort.id === 'one');
    hulls.updateLocalCohort({ ...original, name: 'External' }, original);
    const replacement = normalizeHullState(null);
    common.session.state.analyticalHulls = replacement;
    manager.saveAsNew();
    expect(hulls.state.cohorts).toEqual([]); expect(manager.editable).toBeFalse(); expect(manager.unsavedDraftCount).toBe(0);
    expect(manager.error).toContain('session changed');
  });
});
