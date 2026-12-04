import { ChangeDetectorRef } from '@angular/core';
import { fakeAsync, tick } from '@angular/core/testing';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { normalizeHullState } from '@app/contactTraceCommonServices/analytical-hulls.model';
import { AnalyticalHullInspectorComponent } from './analytical-hull-inspector.component';

describe('unresolved comparison replacement', () => {
  let inspector: AnalyticalHullInspectorComponent, hulls: AnalyticalHullsService, common: any;
  beforeEach(() => {
    const nodes = [{ id: 'A', category: 'Previous' }, { id: 'B', category: 'Other' }];
    common = { session: { data: { nodes, links: [], nodeFields: ['id', 'category'] },
      state: { analyticalHulls: normalizeHullState(null) }, style: { widgets: { 'polygons-foci': 'category' } } },
      temp: { style: {} }, getVisibleNodes: () => nodes, getVisibleLinksForCurrentTimeline: () => [],
      getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null);
    inspector = new AnalyticalHullInspectorComponent(hulls, { markForCheck: () => {} } as ChangeDetectorRef);
  });
  afterEach(() => { inspector.ngOnDestroy(); hulls.ngOnDestroy(); });
  it('captures a baseline as a saved definition and leaves its selection unapplied until confirmation', () => {
    hulls.drafts.newBaselineName = 'Before'; inspector.captureBaseline();
    expect(hulls.state.baselines[0].recordIds).toEqual(['A', 'B']);
    expect(hulls.state.config.baselineId).toBe('');
    expect(inspector.draftConfig.baselineId).toBe(hulls.state.baselines[0].id);
    expect(inspector.configurationDirty).toBeTrue();
    inspector.applyConfiguration();
    expect(hulls.summary(hulls.groups[0].id).metrics.growthObserved.value).toBe(0);
    expect(hulls.drafts.newBaselineName).toBe('');
  });
  it('distinguishes matching baseline names and counts and keeps the applied marker separate from a draft choice', () => {
    const first = hulls.addBaseline({ id: 'baseline-abc-first-middle-999999', name: 'Weekly snapshot', capturedAt: '2026-11-30T08:00:00-05:00', recordIds: ['A'] });
    const second = hulls.addBaseline({ id: 'baseline-abc-other-middle-999999', name: 'Weekly snapshot', capturedAt: '2026-11-30T13:00:00Z', recordIds: ['B'] });
    inspector.draftConfig.baselineId = first.id; inspector.applyConfiguration();
    const firstLabel = inspector.baselineChoices.find(choice => choice.id === first.id)!.label;
    const secondLabel = inspector.baselineChoices.find(choice => choice.id === second.id)!.label;
    expect(firstLabel).toContain('2026-11-30 13:00:00 UTC');
    expect(firstLabel).toContain(first.id); expect(secondLabel).toContain(second.id);
    expect(firstLabel).not.toEqual(secondLabel);
    inspector.draftConfig.baselineId = second.id; inspector.updatePreview();
    expect(inspector.selectedBaseline!.id).toBe(second.id);
    expect(inspector.appliedBaselineDescription).toContain(first.id);
    expect(inspector.baselineChoices.filter(choice => choice.label.endsWith(' · Applied')).map(choice => choice.id)).toEqual([first.id]);
    expect(hulls.state.config.baselineId).toBe(first.id);
    inspector.applyConfiguration();
    expect(inspector.baselineChoices.filter(choice => choice.label.endsWith(' · Applied')).map(choice => choice.id)).toEqual([second.id]);
  });
  it('keeps a deleted applied baseline explicit until restored instead of marking another snapshot applied', () => {
    const first = hulls.addBaseline({ id: 'baseline-first-1234567890-AAAAAA', name: 'Before', capturedAt: '2026-11-30T13:00:00Z', recordIds: ['A'] });
    const second = hulls.addBaseline({ id: 'baseline-other-1234567890-BBBBBB', name: 'Before', capturedAt: '2026-11-30T14:00:00Z', recordIds: ['B'] });
    inspector.draftConfig.baselineId = first.id; inspector.applyConfiguration();
    expect(inspector.appliedBaselineDescription).toContain('…');
    inspector.draftConfig.baselineId = second.id; inspector.updatePreview();
    hulls.deleteBaseline(first.id);
    expect(inspector.appliedBaselineDescription).toContain('Unavailable');
    expect(inspector.appliedBaselineDescription).toContain(first.id);
    expect(inspector.baselineChoices.some(choice => choice.label.endsWith(' · Applied'))).toBeFalse();
    expect(hulls.state.config.baselineId).toBe(first.id);
    hulls.undoBaselineDelete();
    expect(inspector.baselineChoices.find(choice => choice.id === first.id)!.label).toContain(' · Applied');
    expect(inspector.draftConfig.baselineId).toBe(second.id);
  });
  it('retains a baseline import preview across workspace recreation and applies only on request', async () => {
    const payload = { format: 'microbetrace-analytical-baseline', version: 1,
      baseline: { id: 'old', name: 'Earlier', capturedAt: '2026-01-01T00:00:00Z', recordIds: ['A'] } };
    await inspector.readBaseline({ target: { files: [new File([JSON.stringify(payload)], 'baseline.json')], value: '' } } as any);
    expect(hulls.state.baselines).toEqual([]); expect(hulls.drafts.hasChanges).toBeTrue();
    inspector.ngOnDestroy(); inspector = new AnalyticalHullInspectorComponent(hulls, { markForCheck: () => {} } as ChangeDetectorRef);
    expect(inspector.baselineImportMatches).toBe(1);
    inspector.applyBaselineImport(); expect(hulls.state.baselines[0].id).toBe('old');
    expect(hulls.state.config.baselineId).toBe(''); expect(inspector.draftConfig.baselineId).toBe('old');
    inspector.applyConfiguration(); expect(hulls.summary(hulls.groups.find(group => group.label === 'Other').id).metrics.growthObserved.value).toBe(1);
  });
  it('ignores a baseline file that finishes reading after the session has changed', async () => {
    let finish: (text: string) => void;
    const reading = inspector.readBaseline({ target: { files: [{ text: () => new Promise<string>(resolve => finish = resolve) }], value: '' } } as any);
    common.session.state.analyticalHulls = normalizeHullState(null); hulls.sync();
    finish(JSON.stringify({ format: 'microbetrace-analytical-baseline', version: 1,
      baseline: { id: 'old', name: 'Earlier', capturedAt: '2026-01-01T00:00:00Z', recordIds: ['A'] } }));
    await reading; expect(hulls.drafts.baselineImport).toBeUndefined(); expect(hulls.state.baselines).toEqual([]);
  });
  it('opens Results configuration links at the requested task and section', () => {
    hulls.configurationRequested.next('missingness');
    expect(inspector.activeTask).toBe('configuration'); expect(inspector.configurationSections).toEqual(['missingness']);
    hulls.configurationRequested.next('cohorts'); expect(inspector.activeTask).toBe('cohorts');
    hulls.configurationRequested.next('groups'); expect(inspector.activeTask).toBe('groups');
  });
  it('previews missingness immediately and applies the same results to group summaries', () => {
    common.session.data.nodes[1].category = null; hulls.sync();
    inspector.addField('category', true);
    expect(inspector.hasField('category')).toBeTrue();
    expect(inspector.configurationPreview.missingness.value[0]).toEqual({
      field: 'category', missing: 1, eligible: 2, rate: .5, affectedIds: ['B'],
    });
    expect(hulls.state.config.missingFields).toEqual([]);
    inspector.applyConfiguration();
    const groupId = hulls.createLocalCohort('All records', ['A', 'B']);
    const group = hulls.byId.get(hulls.localCohortGroupId(groupId))!;
    expect(hulls.summary(group.id).metrics.missingness.value[0].affectedIds).toEqual(['B']);
    inspector.addField('category', false);
    expect(inspector.configurationPreview.missingness.value).toBeUndefined();
    inspector.resetConfiguration(); expect(inspector.hasField('category')).toBeTrue();
  });
  it('offers draft inputs as missingness hints without selecting them or changing existing rules', () => {
    inspector.draftConfig.dateField = 'category';
    inspector.draftConfig.missingFields = [{ field: 'category', kinds: ['case'], missingTokens: ['unknown'] }];
    inspector.updatePreview();
    expect(inspector.missingnessSuggestions).toContain('category');
    expect(inspector.missingnessSelection).toEqual(['category']);
    expect(hulls.state.config.missingFields).toEqual([]);
    inspector.addField('id', true);
    expect(inspector.draftConfig.missingFields[0]).toEqual({ field: 'category', kinds: ['case'], missingTokens: ['unknown'] });
    inspector.resetConfiguration();
    expect(inspector.missingnessSelection).toEqual([]);
  });
  it('reveals missing original members and clears a search that would hide them', fakeAsync(() => {
    hulls.inspectGroup(hulls.groups.find(group => group.loadedIds.includes('A'))!.id);
    const heading = document.createElement('h4'); heading.id = 'hull-members-heading'; heading.tabIndex = -1;
    document.body.appendChild(heading);
    try {
      inspector.memberSearch = 'different record';
      inspector.showAffected({ affectedIds: ['A', 'not-in-group'] }, 'Missing category'); tick(32);
      expect(inspector.members).toEqual(['A']); expect(inspector.memberSearch).toBe('');
      expect(inspector.memberFilterLabel).toBe('Missing category'); expect(document.activeElement).toBe(heading);
    } finally { heading.remove(); }
  }));
  it('bounds comparison pages and keeps the last remaining page reachable after removal', () => {
    hulls.state.compared = Array.from({ length: 9 }, (_, index) => 'unresolved-' + index);
    inspector.comparisonPageSize = 2;
    inspector.changeComparisonPage(99);
    expect(inspector.comparisonIds).toEqual(['unresolved-8']);
    hulls.state.compared.pop();
    expect(inspector.comparisonIds).toEqual(['unresolved-6', 'unresolved-7']);
    expect(inspector.comparisonFirst).toBe(7);
    inspector.changeComparisonPage(0);
    expect(inspector.comparisonIds).toEqual(['unresolved-0', 'unresolved-1']);
  });
  it('retains an unapplied configuration when switching tasks and opens its requested field section', () => {
    inspector.draftConfig.dateField = 'category'; inspector.updatePreview();
    inspector.setTask('cohorts'); inspector.setTask('groups');
    expect(inspector.configurationDirty).toBeTrue(); expect(hulls.state.config.dateField).toBe('');
    inspector.configureSection('dates');
    expect(inspector.activeTask).toBe('configuration'); expect(inspector.configurationSections).toEqual(['dates']);
    expect(inspector.draftConfig.dateField).toBe('category');
  });
  it('keeps the review task selected when the settings dialog finishes opening', () => {
    inspector.reviewUnsavedChanges('cohorts'); inspector.activate();
    expect(inspector.activeTask).toBe('cohorts');
    inspector.reviewUnsavedChanges('configuration'); inspector.activate();
    expect(inspector.activeTask).toBe('configuration');
  });
  it('reveals Groups for a hull click while ordinary cohort inspection preserves the current task', () => {
    const group = hulls.groups[0];
    inspector.setTask('cohorts'); hulls.inspectGroup(group.id);
    expect(inspector.activeTask).toBe('cohorts');
    hulls.inspectGroup(group.id, true);
    expect(inspector.activeTask).toBe('groups'); expect(inspector.groupMode).toBe('browse');
  });
  const unresolved = () => {
    const previous = hulls.groups.find(group => group.label === 'Previous')!;
    hulls.toggleCompare(previous.id);
    common.session.data.nodes[0].category = 'Replacement'; hulls.sync();
    inspector.beginReplacement(previous.id);
    return previous.id;
  };
  it('requires an explicit choice, previews original membership, and changes only on apply', () => {
    const previous = unresolved(), before = [...hulls.state.compared];
    expect(inspector.replacementChoice).toBe(''); expect(inspector.replacementGroup).toBeUndefined();
    inspector.replacementSearch = 'Replacement'; inspector.filterReplacements();
    expect(inspector.replacementGroups.length).toBe(1);
    inspector.replacementChoice = inspector.replacementGroups[0].id;
    expect(inspector.replacementGroup.includedIds).toEqual(['A']);
    expect(hulls.state.compared).toEqual(before);
    inspector.cancelReplacement(); expect(hulls.state.compared).toEqual(before);
    inspector.beginReplacement(previous);
    inspector.replacementChoice = hulls.groups.find(group => group.label === 'Replacement')!.id;
    const next = inspector.replacementChoice; inspector.applyReplacement();
    expect(hulls.state.compared).toEqual([next]); expect(inspector.replacementId).toBe('');
  });
  it('retains an unapplied configuration, including an incomplete custom metric, when Settings is recreated', () => {
    inspector.setMetric('custom'); inspector.draftConfig.distanceUnits = 'unfinished units';
    expect(hulls.drafts.hasChanges).toBeTrue();
    inspector.ngOnDestroy();
    inspector = new AnalyticalHullInspectorComponent(hulls, { markForCheck: () => {} } as ChangeDetectorRef);
    expect(inspector.metricChoice).toBe('custom'); expect(inspector.draftConfig.distanceUnits).toBe('unfinished units');
    expect(inspector.configurationDirty).toBeTrue(); expect(hulls.state.config.distanceUnits).toBe('');
    inspector.resetConfiguration(); expect(hulls.drafts.hasChanges).toBeFalse();
  });
  it('focuses summary review after the old warning dialog finishes closing', fakeAsync(() => {
    const warning = document.createElement('div'); warning.id = 'analytical-draft-warning';
    warning.innerHTML = '<div class="p-dialog"></div>';
    const input = document.createElement('select'); input.id = 'hull-counting-unit';
    document.body.append(warning, input);
    try {
      inspector.reviewUnsavedChanges('configuration'); tick(32);
      expect(document.activeElement).not.toBe(input);
      warning.remove(); tick(32); expect(document.activeElement).toBe(input);
    } finally { warning.remove(); input.remove(); }
  }));
  it('waits until a requested setup field is visible before focusing it', fakeAsync(() => {
    const input = document.createElement('select'); input.id = 'hull-date-field';
    document.body.append(input);
    const visible = spyOn(input, 'checkVisibility').and.returnValue(false);
    try {
      inspector.configureSection('dates', input.id); tick(32);
      expect(document.activeElement).not.toBe(input);
      visible.and.returnValue(true); tick(32);
      expect(document.activeElement).toBe(input);
    } finally { input.remove(); }
  }));
  it('focuses cohort entry only after the containing dialog finishes opening', fakeAsync(() => {
    const dialog = document.createElement('div'); dialog.className = 'p-dialog';
    const input = document.createElement('input'); input.id = 'cohort-new-name';
    const firstButton = document.createElement('button'); firstButton.textContent = 'Analysis settings';
    dialog.append(firstButton, input); document.body.append(dialog);
    const animations = spyOn(dialog, 'getAnimations').and.returnValue([{ playState: 'running' } as Animation]);
    try {
      inspector.createCohortFromSelection(); tick(32);
      expect(document.activeElement).not.toBe(input);
      // The dialog applies its default focus at the end of the animation.
      firstButton.focus(); animations.and.returnValue([]); tick(32);
      expect(document.activeElement).toBe(input);
    } finally { dialog.remove(); }
  }));
  it('clears stale candidates after analytical edits and closes a picker when the old group resolves again', () => {
    const previous = unresolved();
    inspector.replacementChoice = hulls.groups.find(group => group.label === 'Replacement')!.id;
    common.session.data.nodes[0].category = 'Changed again'; hulls.sync();
    expect(inspector.replacementChoice).toBe(''); expect(inspector.replacementGroup).toBeUndefined();
    expect(hulls.state.compared).toEqual([previous]);
    common.session.data.nodes[0].category = 'Previous'; hulls.sync();
    expect(inspector.replacementId).toBe(''); expect(hulls.byId.has(previous)).toBeTrue();
  });
  it('bounds the picker to 100 options, searches all groups and excludes existing comparisons', () => {
    unresolved();
    hulls.state.cohorts = Array.from({ length: 150 }, (_, i) => ({ id: 'c-' + i, name: 'Cohort ' + i, nodeIds: ['A'] }));
    hulls.configure();
    expect(inspector.replacementCount).toBe(152); expect(inspector.replacementGroups.length).toBe(100);
    inspector.replacementSearch = 'c-149'; inspector.filterReplacements();
    expect(inspector.replacementCount).toBe(1);
    const candidate = inspector.replacementGroups[0]; inspector.replacementChoice = candidate.id;
    hulls.toggleCompare(candidate.id);
    expect(inspector.replacementCount).toBe(0); expect(inspector.replacementChoice).toBe('');
    expect(hulls.state.compared).toContain(candidate.id);
  });
  it('closes a picker on session replacement and leaves legacy unresolved references available for an explicit choice', () => {
    unresolved(); common.session.state.analyticalHulls = JSON.parse(JSON.stringify(hulls.state)); hulls.sync();
    expect(inspector.replacementId).toBe('');
    hulls.state.compared = ['legacy']; hulls.state.comparisonLabels = {}; hulls.configure();
    expect(hulls.comparisonLabel('legacy')).toBe('Unresolved group');
    inspector.beginReplacement('legacy');
    expect(inspector.replacementId).toBe('legacy'); expect(inspector.replacementChoice).toBe('');
    inspector.replacementChoice = inspector.replacementGroups[0].id;
    inspector.applyReplacement(); expect(hulls.state.compared).not.toContain('legacy');
  });
});
