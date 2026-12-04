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
  it('opens creation without choosing a method and treats navigation alone as clean', () => {
    expect(manager.mode).toBe('library'); manager.startCreate();
    expect(manager.mode).toBe('create'); expect(manager.creationMethod).toBe('');
    manager.chooseCreationMethod('dates'); expect(hulls.drafts.hasChanges).toBeFalse();
    manager.chooseCreationMethod('selection'); expect(hulls.drafts.hasChanges).toBeFalse();
    manager.showLibrary(); manager.startCreate(); expect(manager.creationMethod).toBe('');
  });
  it('retains date inputs while switching methods and restores the chosen method after closing', () => {
    manager.startCreate(); manager.chooseCreationMethod('dates');
    manager.changeNewDates({ ...manager.newDates, field: 'Date', start: '2026-01-01' });
    manager.chooseCreationMethod('selection');
    expect(manager.newDates.start).toBe('2026-01-01'); expect(hulls.drafts.hasChanges).toBeTrue();
    manager.ngOnDestroy(); manager = new AnalyticalCohortManagerComponent(hulls, detector());
    expect(manager.mode).toBe('library'); manager.continueCreating();
    expect(manager.creationMethod).toBe('selection');
    manager.chooseCreationMethod('dates'); expect(manager.newDates.start).toBe('2026-01-01');
    manager.discardNew(); expect(manager.creationMethod).toBe(''); expect(hulls.drafts.hasChanges).toBeFalse();
  });
  it('returns Review to the retained creation draft after visiting import', () => {
    manager.changeNewDates({ ...manager.newDates, field: 'Date', start: '2026-01-01' });
    manager.chooseCreationMethod('import'); expect(manager.mode).toBe('import');
    manager.reviewDrafts(); expect(manager.mode).toBe('create'); expect(manager.creationMethod).toBe('dates');
    expect(manager.newDates.start).toBe('2026-01-01');
  });
  it('commits the chosen creation method and clears inactive new-cohort inputs', () => {
    manager.changeNewDates({ ...manager.newDates, field: 'Date', start: '2026-01-01' });
    manager.chooseCreationMethod('selection'); manager.newName = 'Selected cohort'; manager.createFromSelection();
    const saved = hulls.state.cohorts.find(cohort => cohort.id === manager.editingId);
    expect(saved.nodeIds).toEqual(['A']); expect(saved.dateCriteria).toBeUndefined();
    expect(hulls.drafts.newCohortDates).toBeUndefined(); expect(hulls.drafts.newCohortMethod).toBe('');
    expect(hulls.drafts.hasChanges).toBeFalse(); manager.startCreate(); expect(manager.creationMethod).toBe('');
  });
  const chooseDates = () => {
    common.session.data.nodeFields.push('Collection Date');
    common.session.data.nodes.forEach((node, index) => node['Collection Date'] = ['2026-01-01', '2026-01-03', '2026-01-05'][index]);
    hulls.state.config.dateField = 'Collection Date'; hulls.sync(); hulls.changes.next();
    manager.changeNewDates({ ...manager.newDates, ranges: [{ start: '2026-01-01', end: '2026-01-03' }] });
  };
  it('defaults to the summary date field and all loaded records, with an editable suggested name', () => {
    chooseDates();
    expect(manager.newDates.field).toBe('Collection Date'); expect(manager.newDates.scope).toBe('loaded');
    expect(manager.newName).toContain('2026-01-01'); expect(manager.newDatePreview.ids).toEqual(['A', 'B']);
    manager.newName = 'Investigation';
    manager.changeNewDates({ ...manager.newDates, ranges: [{ start: '2026-01-05', end: '2026-01-05' }] });
    expect(manager.newName).toBe('Investigation'); manager.createFromDates();
    const saved = hulls.state.cohorts.find(cohort => cohort.id === manager.editingId);
    expect(saved.nodeIds).toEqual(['C']); expect(saved.dateCriteria.field).toBe('Collection Date');
    expect(manager.editorDates.ranges).toEqual(saved.dateCriteria.ranges); expect(manager.editorDirty).toBeFalse();
    expect(hulls.drafts.hasNewCohort).toBeFalse();
  });
  it('keeps snapshots unchanged on data/filter changes, previews deltas, and updates only explicitly', () => {
    chooseDates(); manager.createFromDates(); const id = manager.editingId;
    common.session.data.nodes.push({ id: 'new', 'Collection Date': '2026-01-02' });
    common.getVisibleNodes = () => common.session.data.nodes.filter(node => node.id !== 'B');
    hulls.sync(); hulls.changes.next();
    expect(hulls.state.cohorts.find(cohort => cohort.id === id).nodeIds).toEqual(['A', 'B']);
    expect(manager.dateAdded).toEqual(['new']); expect(manager.editorDirty).toBeFalse();
    manager.changeEditorDates({ ...manager.editorDates, scope: 'included' });
    expect(manager.dateRemoved).toEqual(['B']); expect(manager.dateAdded).toEqual(['new']);
    manager.updateFromDates();
    expect(hulls.state.cohorts.find(cohort => cohort.id === id).nodeIds).toEqual(['A', 'new']);
    expect(manager.editorDirty).toBeFalse(); hulls.undoCohortChange();
    expect(hulls.state.cohorts.find(cohort => cohort.id === id).nodeIds).toEqual(['A', 'B']);
    expect(hulls.state.cohorts.find(cohort => cohort.id === id).dateCriteria.scope).toBe('loaded');
  });
  it('refreshes a preview after edits to a date field that is not the summary date field', () => {
    chooseDates(); hulls.state.config.dateField = ''; hulls.sync();
    manager.createFromDates();
    common.session.data.nodes[2]['Collection Date'] = '2026-01-02'; hulls.sync(); hulls.changes.next();
    expect(manager.dateAdded).toEqual(['C']); expect(manager.editorDirty).toBeFalse();
    manager.draftName = 'Renamed'; manager.updateEditorPreview(); manager.saveEditor();
    const saved = hulls.state.cohorts.find(cohort => cohort.id === manager.editingId);
    expect(saved.name).toBe('Renamed'); expect(saved.nodeIds).toEqual(['A', 'B']); expect(saved.dateCriteria).toBeDefined();
    manager.updateFromDates(); expect(hulls.state.cohorts.find(cohort => cohort.id === manager.editingId).nodeIds).toEqual(['A', 'B', 'C']);
  });
  it('retains partial new date choices without a name and protects them across editor recreation', async () => {
    expect(hulls.drafts.hasChanges).toBeFalse();
    manager.changeNewDates({ ...manager.newDates, field: 'Collection Date', start: '2026-01-01' });
    expect(manager.newName).toBe(''); expect(hulls.drafts.hasChanges).toBeTrue();
    const review = jasmine.createSpy('review'); hulls.drafts.reviewRequested.subscribe(review); hulls.drafts.review();
    expect(review).toHaveBeenCalledWith('cohorts');
    manager.ngOnDestroy(); manager = new AnalyticalCohortManagerComponent(hulls, detector());
    expect(manager.newDates.start).toBe('2026-01-01');
    const request = hulls.drafts.request('replace'); hulls.drafts.decide('discard'); await request;
    expect(manager.newDates.start).toBe(''); expect(hulls.drafts.hasChanges).toBeFalse();
  });
  it('retains invalid pending date edits separately, blocks saving them, and restores them after switching cohorts', () => {
    chooseDates(); manager.createFromDates(); const id = manager.editingId;
    manager.changeEditorDates({ ...manager.editorDates, start: '2026-02-01' });
    expect(manager.editorDirty).toBeTrue(); expect(manager.canUpdateFromDates).toBeFalse();
    manager.draftName = 'Not applied'; manager.updateEditorPreview(); manager.saveEditor();
    expect(hulls.state.cohorts.find(cohort => cohort.id === id).name).not.toBe('Not applied');
    manager.editCohort('one'); manager.editCohort(id);
    expect(manager.editorDates.start).toBe('2026-02-01'); expect(manager.draftName).toBe('Not applied');
    manager.discardEditor(); expect(manager.editorDates.start).toBe(''); expect(manager.editorDirty).toBeFalse();
  });
  it('preserves stale date drafts without overwriting an external definition', () => {
    chooseDates(); manager.createFromDates(); const id = manager.editingId;
    manager.changeEditorDates({ ...manager.editorDates, ranges: [{ start: '2026-01-05', end: '2026-01-05' }] });
    const original = hulls.state.cohorts.find(cohort => cohort.id === id);
    hulls.updateLocalCohort({ ...original, name: 'External' }, original);
    manager.updateFromDates(); expect(manager.editorStale).toBeTrue();
    expect(hulls.state.cohorts.find(cohort => cohort.id === id).nodeIds).toEqual(['A', 'B']);
    manager.saveAsNew(); expect(manager.editingId).not.toBe(id);
    expect(hulls.state.cohorts.find(cohort => cohort.id === manager.editingId).nodeIds).toEqual(['C']);
    expect(manager.editorDirty).toBeFalse();
  });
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
