import { AnalyticalHullsService } from './analytical-hulls.service';
import { CommonStoreService } from './common-store.services';
import { HullProvider, HullSelectionMode, normalizeHullState } from './analytical-hulls.model';
import { fakeAsync, tick } from '@angular/core/testing';

describe('analytical hull state transitions', () => {
  let common: any, service: AnalyticalHullsService;
  const setup = (providers: HullProvider[] = []) => {
    const nodes = [{ id: 'A', category: 'G', x: 10, y: 20, selected: false },
      { id: 'B', category: 'G', x: 30, y: 40, selected: false },
      { id: 'C', category: 'H', x: 50, y: 60, selected: false }];
    common = { session: { data: { nodes, nodeFields: ['category'], nodeFilteredValues: nodes },
      state: {}, style: { widgets: { 'polygons-foci': 'category', 'polygons-show': true } } },
      temp: { style: {} }, getVisibleNodes: () => nodes.filter(n => (n as any).visible !== false),
      getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [],
      getLinkDistanceOrigins: () => [], updateNodePosition: (id: string, p: any) => Object.assign(nodes.find(n => n.id === id), p) };
    service = new AnalyticalHullsService(common, new CommonStoreService(), providers, null);
    service.attach({ redraw: () => {}, selection: () => {}, focus: () => {},
      position: id => nodes.find(n => n.id === id), updatePosition: common.updateNodePosition });
    return service.groups.find(g => g.label === 'G')!;
  };
  afterEach(() => service?.ngOnDestroy());
  it('restyles group and cohort boundaries without changing analytical revisions, cached summaries or selections', () => {
    const group = setup();
    service.createLocalCohort('Cohort', ['B', 'C']); service.selectRecords(['A']);
    const context = service.context, summary = service.summary(group.id);
    service.setPolygonAppearance({ fillOpacity: 0, borderWidth: 4, padding: 24, colorMode: 'custom', color: '#ff0000', borderColor: '#000000' });
    const descriptors = service.descriptors(common.session.data.nodes);
    expect(descriptors.length).toBe(3); expect(descriptors.every(group => group.color === '#ff0000')).toBeTrue();
    expect(descriptors.every(group => group.appearance.fillOpacity === 0 && group.appearance.borderWidth === 4)).toBeTrue();
    expect(service.context).toBe(context); expect(service.summary(group.id)).toBe(summary);
    expect(service.selectedOriginalIds()).toEqual(['A']);
    common.session.style = JSON.parse(JSON.stringify(common.session.style));
    expect(service.polygonAppearance.padding).toBe(24);
    expect(service.polygonAppearance.borderColor).toBe('#000000');
    service.setPolygonAppearance({ colorMode: 'group' });
    expect(service.descriptors(common.session.data.nodes).every(group => group.color !== '#ff0000')).toBeTrue();
  });
  const selectionCases: { mode: HullSelectionMode; before: string[]; after: string[] }[] = [
    { mode: 'replace', before: ['A', 'C'], after: ['B'] },
    { mode: 'add', before: ['A', 'C'], after: ['A', 'B', 'C'] },
    { mode: 'remove', before: ['A', 'B', 'C'], after: ['A', 'C'] },
    { mode: 'intersect', before: ['B', 'C'], after: ['B'] },
    { mode: 'intersect', before: ['A', 'C'], after: [] },
  ];
  selectionCases.forEach(({ mode, before, after }) => it('combines shared original selections with ' + mode + ' to yield ' + after.join(','), () => {
    setup(); common.session.data.nodes[2].visible = false; service.sync();
    common.session.data.nodeFilteredValues = common.session.data.nodes.map(node => ({ ...node }));
    service.selectRecords(before);
    const selection = jasmine.createSpy('renderer selection'), changed = jasmine.createSpy('shared selection event');
    const detach = service.attach({ redraw: () => {}, selection, focus: () => {}, position: () => undefined, updatePosition: () => {} });
    const context = service.context;
    window.addEventListener('node-selected', changed);
    try {
      service.selectRecords(['B', 'B', 'not loaded'], mode);
      expect(service.selectedOriginalIds()).toEqual(after);
      expect(common.session.data.nodeFilteredValues.filter(node => node.selected).map(node => node.id)).toEqual(after);
      expect(selection).toHaveBeenCalledOnceWith(new Set(after)); expect(changed).toHaveBeenCalledTimes(1);
      expect(service.context).toBe(context);
    } finally { window.removeEventListener('node-selected', changed); detach(); }
  }));
  it('combines selections after 2D is closed and preserves group add/replace behavior', () => {
    const group = setup();
    const detach = service.attach({ redraw: () => {}, selection: () => {}, focus: () => {}, position: () => undefined, updatePosition: () => {} }); detach();
    service.selectRecords(['C']); service.select(group, true, false);
    expect(service.selectedOriginalIds()).toEqual(['A', 'B', 'C']);
    service.selectRecords(['A'], 'remove'); expect(service.selectedOriginalIds()).toEqual(['B', 'C']);
    service.selectRecords(['B'], 'intersect'); expect(service.selectedOriginalIds()).toEqual(['B']);
    service.select(group, false, false); expect(service.selectedOriginalIds()).toEqual(['A', 'B']);
  });
  it('indexes all saved overlapping memberships by exact original ID regardless of filters or drafts', () => {
    setup();
    service.createLocalCohort('First', ['A', 'B', 'not loaded']);
    service.createLocalCohort('Second', ['A']);
    const names = (id: string) => service.cohortsForRecord(id).map(cohort => cohort.label);
    expect(names('A')).toEqual(['First', 'Second']); expect(names('B')).toEqual(['First']);
    expect(names('C')).toEqual([]); expect(names(' A')).toEqual([]); expect(names('not loaded')).toEqual([]);
    const revision = service.cohortMembershipRevision, original = service.cohortsForRecord('A');
    common.session.data.nodes[0].visible = false; common.session.data.nodes[0].selected = true;
    service.drafts.newCohortName = 'Unapplied'; service.sync();
    expect(names('A')).toEqual(['First', 'Second']); expect(service.cohortMembershipRevision).toBe(revision);
    expect(service.cohortsForRecord('A')).toBe(original);
    service.cohortsForRecord('A').forEach(cohort => expect(cohort.color).toBe(service.byId.get(cohort.id).color));
    expect(common.session.data.nodes[0].Cohorts).toBeUndefined();
  });
  it('refreshes record labels after rename, membership edits, deletion, undo and session replacement', () => {
    setup(); const id = service.createLocalCohort('Before', ['A']);
    const before = service.state.cohorts.find(cohort => cohort.id === id);
    service.updateLocalCohort({ ...before, name: 'After', nodeIds: ['B'] }, before);
    expect(service.cohortsForRecord('A')).toEqual([]);
    expect(service.cohortsForRecord('B').map(cohort => cohort.label)).toEqual(['After']);
    service.deleteLocalCohort(service.state.cohorts[0]); expect(service.cohortsForRecord('B')).toEqual([]);
    service.undoCohortChange(); expect(service.cohortsForRecord('B').map(cohort => cohort.label)).toEqual(['After']);
    common.session.state.analyticalHulls = normalizeHullState(null); service.sync();
    expect(service.cohortsForRecord('B')).toEqual([]);
  });
  it('includes shared investigation cohorts even when their names match a local cohort', () => {
    setup(); service.createLocalCohort('Same name', ['A']);
    common.session.investigation = { cohorts: [{ id: 'external', name: 'Same name', nodeIds: ['A'] }] };
    service.sync(); const memberships = service.cohortsForRecord('A');
    expect(memberships.map(cohort => cohort.label)).toEqual(['Same name', 'Same name']);
    expect(new Set(memberships.map(cohort => cohort.id)).size).toBe(2);
  });
  it('opens the selection cohort form without changing selection, saved cohorts, or retained drafts', () => {
    setup(); const requested = jasmine.createSpy('workspace requested'); service.workspaceRequested.subscribe(requested);
    expect(service.openSelectionCohort()).toBeFalse(); expect(requested).not.toHaveBeenCalled();
    common.session.data.nodes[0].selected = true;
    common.session.data.nodes[2].selected = true; common.session.data.nodes[2].visible = false;
    service.drafts.newCohortName = 'Retained name';
    const saved = JSON.stringify(service.state.cohorts);
    expect(service.openSelectionCohort()).toBeTrue();
    expect(service.takeWorkspaceRequest()).toEqual({ task: 'cohorts', createFromSelection: true });
    expect(service.selectedOriginalIds()).toEqual(['A', 'C']);
    expect(service.context.includedIds.has('C')).toBeFalse();
    expect(service.drafts.newCohortName).toBe('Retained name'); expect(JSON.stringify(service.state.cohorts)).toBe(saved);
    expect(requested).toHaveBeenCalledTimes(1);
  });
  it('captures all loaded original IDs, persists snapshots and invalidates newly observed counts on edits', () => {
    const group = setup(); common.session.data.nodes[2].visible = false; service.sync();
    const baseline = service.captureBaseline('Investigation start');
    expect(baseline.recordIds).toEqual(['A', 'B', 'C']);
    service.state.config.baselineId = baseline.id; service.configure();
    const before = service.summary(group.id);
    expect(before.metrics.growthObserved.value).toBe(0);
    common.session.data.nodes.push({ id: 'D', category: 'G' }); service.sync();
    const after = service.summary(group.id);
    expect(after).not.toBe(before); expect(after.metrics.growthObserved.value).toBe(1);
    expect(after.metrics.growthObserved.affectedIds).toEqual(['D']);
    const restored = normalizeHullState(JSON.parse(JSON.stringify(service.state)));
    expect(restored.baselines[0]).toEqual(baseline);
    service.deleteBaseline(baseline.id);
    expect(service.state.config.baselineId).toBe(baseline.id);
    expect(service.summary(group.id).metrics.growthObserved.status).toBe('unavailable');
    service.undoBaselineDelete(); expect(service.summary(group.id).metrics.growthObserved.value).toBe(1);
  });
  it('rejects conflicting baseline IDs and baseline imports from an earlier session', () => {
    setup(); const baseline = service.captureBaseline('Before'), owner = service.state;
    expect(service.addBaseline({ ...baseline, recordIds: [...baseline.recordIds].reverse() })).toEqual(baseline);
    expect(service.state.baselines.length).toBe(1);
    expect(() => service.addBaseline({ ...baseline, recordIds: ['different'] })).toThrowError(/different baseline/);
    common.session.state.analyticalHulls = normalizeHullState(null); service.sync();
    expect(() => service.addBaseline(baseline, owner)).toThrowError(/session changed/);
    expect(service.state.baselines).toEqual([]);
  });
  it('recomputes built-in sequence checks after sequence edits and remains usable without a renderer', () => {
    const group = setup();
    service.state.config.quality.sequenceField = 'sequence';
    service.state.config.quality.maximumAmbiguityPercent = 0;
    common.session.data.nodes[0].sequence = 'ACGN'; common.session.data.nodes[1].sequence = 'ACGT'; service.configure();
    const before = service.summary(group.id);
    expect(before.metrics.qc.affectedIds).toEqual(['A']);
    common.session.data.nodes[0].sequence = 'ACGT'; service.sync();
    expect(service.summary(group.id).metrics.qc.value).toBe(0);
    const release = service.attach({ redraw: () => {}, selection: () => {}, focus: () => {}, position: () => undefined, updatePosition: () => {} });
    release(); expect(service.hasRenderer).toBeFalse(); expect(service.summary(group.id).metrics.qc.value).toBe(0);
  });
  it('retains navigation until a workspace can consume it and reveals hull inspection through that workspace', () => {
    const group = setup();
    service.openWorkspace({ task: 'cohorts', review: true });
    expect(service.takeWorkspaceRequest()).toEqual({ task: 'cohorts', review: true });
    expect(service.takeWorkspaceRequest()).toBeUndefined();
    service.inspectGroup(group.id, true);
    expect(service.takeWorkspaceRequest()).toEqual({ task: 'groups' });
    expect(service.inspectedId).toBe(group.id);
  });
  it('retains previous comparison labels across changed clusters and saved-session reloads without matching by name', () => {
    setup(); common.session.style.widgets['polygons-foci'] = 'cluster'; service.configure();
    const previous = service.groups[0]; service.toggleCompare(previous.id);
    common.session.style.widgets['link-threshold'] = 5; service.configure();
    expect(service.byId.has(previous.id)).toBeFalse();
    expect(service.groups.some(group => group.label === previous.label)).toBeTrue();
    expect(service.state.compared).toEqual([previous.id]);
    expect(service.comparisonLabel(previous.id)).toBe(previous.label);
    common.session.state.analyticalHulls = JSON.parse(JSON.stringify(service.state)); service.sync();
    expect(service.comparisonLabel(previous.id)).toBe(previous.label);
    expect(service.state.compared).toEqual([previous.id]);
  });
  it('replaces only the chosen unresolved comparison in place and keeps other analysis and presentation choices', () => {
    const previous = setup(), other = service.groups.find(group => group.label === 'H')!;
    service.toggleCompare(other.id); service.toggleCompare(previous.id); service.inspectGroup(other.id);
    service.toggleLock(other); service.toggleCollapse(other);
    common.session.data.nodes[0].selected = true;
    common.session.style.widgets['polygons-foci'] = 'cluster'; service.configure();
    const replacement = service.groups[0];
    const before = JSON.stringify({ config: service.state.config, collapsed: service.state.collapsed,
      locked: service.state.locked, nodes: common.session.data.nodes, inspected: service.inspectedId });
    expect(service.replaceComparison(previous.id, replacement.id)).toBeTrue();
    expect(service.state.compared).toEqual([other.id, replacement.id]);
    expect(service.state.comparisonLabels[previous.id]).toBeUndefined();
    expect(service.comparisonLabel(other.id)).toBe('H');
    expect(service.comparisonLabel(replacement.id)).toBe(replacement.label);
    expect(JSON.stringify({ config: service.state.config, collapsed: service.state.collapsed,
      locked: service.state.locked, nodes: common.session.data.nodes, inspected: service.inspectedId })).toBe(before);
  });
  it('rejects unavailable, duplicate, removed and resolved replacement targets without losing the unresolved card', () => {
    const previous = setup(); service.toggleCompare(previous.id);
    common.session.style.widgets['polygons-foci'] = 'cluster'; service.configure();
    const replacement = service.groups[0]; service.toggleCompare(replacement.id);
    expect(service.replaceComparison(previous.id, replacement.id)).toBeFalse();
    expect(service.message).toContain('already in the comparison');
    expect(service.replaceComparison(previous.id, 'missing')).toBeFalse();
    expect(service.state.compared).toEqual([previous.id, replacement.id]);
    expect(service.replaceComparison(replacement.id, service.groups[1].id)).toBeFalse();
    service.toggleCompare(previous.id);
    expect(service.replaceComparison(previous.id, service.groups[1].id)).toBeFalse();
    expect(service.state.compared).toEqual([replacement.id]);
  });
  it('rejects a replacement picker from another session even when group IDs are unchanged', () => {
    const previous = setup(); service.toggleCompare(previous.id);
    common.session.style.widgets['polygons-foci'] = 'cluster'; service.configure();
    const owner = service.state, replacement = service.groups[0];
    common.session.state.analyticalHulls = JSON.parse(JSON.stringify(service.state));
    expect(service.replaceComparison(previous.id, replacement.id, owner)).toBeFalse();
    expect(service.message).toContain('session changed');
    expect(service.state.compared).toEqual([previous.id]);
  });
  it('refreshes a retained label after a stable cohort is renamed and removes labels with comparisons', () => {
    setup(); const id = service.createLocalCohort('Original', ['A']);
    const groupId = service.localCohortGroupId(id); service.toggleCompare(groupId);
    const original = service.state.cohorts[0];
    service.updateLocalCohort({ ...original, name: 'Renamed' }, original);
    expect(service.state.comparisonLabels[groupId]).toBe('Renamed');
    service.toggleCompare(groupId); expect(Object.keys(service.state.comparisonLabels)).toEqual([]);
    service.toggleCompare('unknown'); expect(service.state.compared).toEqual([]);
  });
  it('keeps usable saved settings and cohorts, preserving the damaged original through later edits and reloads', () => {
    setup();
    const raw = { ...service.state, config: { ...service.state.config, unit: 'cases', idFields: { cases: 'category' }, lookbackDays: 14 },
      cohorts: [{ id: 'valid', name: 'Valid', nodeIds: ['A', 'B'] }, { id: 'bad', name: 'Damaged', nodeIds: null }] };
    common.session.state.analyticalHulls = raw; service.sync();
    expect(service.state.config.unit).toBe('cases'); expect(service.state.config.lookbackDays).toBe(14);
    expect(service.state.cohorts.map(cohort => cohort.id)).toEqual(['valid']);
    const valid = service.localCohortGroupId('valid');
    expect(service.summary(valid).metrics.size.value).toBe(1);
    const original = JSON.stringify(service.state.recovery[0].originalState);
    service.createLocalCohort('New cohort', ['C']);
    const saved = JSON.parse(JSON.stringify(common.session.state.analyticalHulls));
    common.session.state.analyticalHulls = saved; service.sync(); service.configure();
    expect(service.state.cohorts.length).toBe(2); expect(service.state.recovery.length).toBe(1);
    expect(JSON.stringify(service.state.recovery[0].originalState)).toBe(original);
    const before = service.localCohortSignature;
    expect(() => service.replaceLocalCohorts([{ id: 'bad', name: 'Bad', nodeIds: null }], 'Invalid import', before)).toThrow();
    expect(service.localCohortSignature).toBe(before); expect(service.state.recovery.length).toBe(1);
  });
  it('preserves unsupported originals and rebuilds the new active dataset namespace', () => {
    setup();
    const raw = { version: 99, datasetId: 'future', config: { unit: 'cases' }, futureData: { records: ['retain'] } };
    common.session.state.analyticalHulls = raw; service.sync();
    expect(service.state.config.unit).toBe('records');
    expect(service.state.recovery[0].originalState).toEqual(raw);
    expect(service.groups.every(group => group.id.startsWith(service.state.datasetId + ':'))).toBeTrue();
    service.createLocalCohort('Current', ['A']); service.configure();
    expect(service.state.recovery.length).toBe(1);
    expect(service.state.recovery[0].kind).toBe('unsupported-version');
    expect(service.state.recovery[0].originalState).toEqual(raw);
  });
  it('keeps unannotated distances usable through filtering and recalculates edited inputs', () => {
    const group = setup();
    const links = [{ id: 'ab', source: 'A', target: 'B', distance: 2, hasDistance: true },
      { id: 'bc', source: 'B', target: 'C', distance: 4, hasDistance: true }];
    common.session.data.links = links;
    common.getAnalyticalHullDistanceLinks = () => links;
    service.state.config.distanceMetric = 'SNP';
    service.configure();
    expect(service.summary(group.id).metrics.distance.value).toBe(2);
    common.getAnalyticalHullDistanceLinks = () => links.slice(0, 1);
    service.sync();
    expect(service.summary(group.id).metrics.distance.value).toBe(2);
    links[0].distance = 7; service.sync();
    expect(service.summary(group.id).metrics.distance.value).toBe(7);
    expect(service.previewConfiguration(service.state.config).distance.metricVerification.configuredPairs).toBe(1);
  });
  it('creates from original selection and preserves identity through rename and membership edits', () => {
    setup(); common.session.data.nodes[0].selected = true; common.session.data.nodes[1].selected = true;
    common.session.data.nodes[1].visible = false; service.sync();
    const id = service.createLocalCohort('Selected', service.selectedOriginalIds());
    const original = JSON.parse(JSON.stringify(service.state.cohorts[0]));
    const groupId = service.localCohortGroupId(id);
    expect(service.byId.get(groupId)!.loadedIds).toEqual(['A', 'B']);
    expect(service.byId.get(groupId)!.includedIds).toEqual(['A']);
    service.toggleCompare(groupId); service.toggleLock(service.byId.get(groupId)!);
    service.updateLocalCohort({ ...original, name: 'Renamed', nodeIds: ['B', 'C', 'missing'] }, original);
    expect(service.byId.get(groupId)!.label).toBe('Renamed');
    expect(service.byId.get(groupId)!.unresolvedIds).toEqual(['missing']);
    expect(service.state.compared).toEqual([groupId]); expect(service.state.locked).toEqual([groupId]);
    expect(common.session.data.nodes.map(node => node.selected)).toEqual([true, true, false]);
  });
  it('undoes deletion with cohort flags, without rolling back later selection, settings, or positions', () => {
    setup(); const id = service.createLocalCohort('Saved', ['A', 'B']);
    const groupId = service.localCohortGroupId(id), original = service.state.cohorts[0];
    service.toggleCompare(groupId); service.toggleCollapse(service.byId.get(groupId)!); service.toggleLock(service.byId.get(groupId)!);
    service.deleteLocalCohort(original);
    expect(service.state.cohorts).toEqual([]); expect(service.state.compared).toEqual([]);
    common.session.data.nodes[2].selected = true; common.session.data.nodes[0].x = 900;
    service.state.config.lookbackDays = 14; service.configure();
    service.undoCohortChange();
    expect(service.state.cohorts).toEqual([original]);
    expect(service.state.collapsed).toEqual([groupId]); expect(service.state.locked).toEqual([groupId]);
    expect(service.state.compared).toEqual([groupId]); expect(service.inspectedId).toBe(groupId);
    expect(service.state.config.lookbackDays).toBe(14); expect(common.session.data.nodes[0].x).toBe(900);
    expect(common.session.data.nodes[2].selected).toBeTrue(); expect(service.cohortUndoLabel).toBe('');
  });
  it('applies imports transactionally and rejects stale previews and editor definitions', () => {
    setup(); const id = service.createLocalCohort('One', ['A']);
    const original = service.state.cohorts[0], before = service.localCohortSignature;
    expect(() => service.replaceLocalCohorts([{ id: '', name: 'Invalid', nodeIds: ['B'] }], 'Invalid', before)).toThrow();
    expect(service.localCohortSignature).toBe(before);
    service.updateLocalCohort({ ...original, name: 'Changed' }, original);
    expect(() => service.updateLocalCohort({ ...original, name: 'Stale' }, original)).toThrowError(/changed/);
    expect(() => service.deleteLocalCohort(original)).toThrowError(/changed/);
    expect(() => service.replaceLocalCohorts([], 'Stale import', before)).toThrowError(/changed/);
    expect(service.state.cohorts[0].id).toBe(id); expect(service.state.cohorts[0].name).toBe('Changed');
  });
  it('invalidates undo when external definitions or the loaded session change', () => {
    setup(); service.createLocalCohort('One', ['A']);
    service.state.cohorts = [{ id: 'external', name: 'External', nodeIds: ['C'] }]; service.sync();
    expect(service.cohortUndoLabel).toBe(''); service.undoCohortChange();
    expect(service.state.cohorts[0].id).toBe('external');
    service.createLocalCohort('Two', ['B']);
    common.session.state.analyticalHulls = normalizeHullState(null); service.sync();
    expect(service.cohortUndoLabel).toBe('');
  });
  it('rejects a draft from another session even when cohort IDs and definitions match', () => {
    setup(); service.createLocalCohort('One', ['A']);
    const original = service.state.cohorts[0], token = service.localCohortSignature, owner = service.state;
    common.session.state.analyticalHulls = JSON.parse(JSON.stringify(service.state)); service.sync();
    expect(() => service.replaceLocalCohorts([], 'Old import', token, owner)).toThrowError(/session changed/);
    expect(() => service.updateLocalCohort({ ...original, name: 'Old edit' }, original, owner)).toThrowError(/session changed/);
    expect(() => service.deleteLocalCohort(original, owner)).toThrowError(/session changed/);
    expect(service.state.cohorts[0].name).toBe('One');
  });
  it('retains unrelated comparisons and shared cohorts across local replacement and undo', () => {
    setup(); common.session.investigation = { cohorts: [{ id: 'shared', name: 'Shared', nodeIds: ['C'] }] };
    service.configure(); const shared = service.groups.find(group => group.label === 'Shared')!;
    service.toggleCompare(shared.id);
    service.createLocalCohort('Local', ['A']);
    service.replaceLocalCohorts([], 'Removed locals', service.localCohortSignature); service.undoCohortChange();
    expect(service.byId.get(shared.id)!.includedIds).toEqual(['C']); expect(service.state.compared).toContain(shared.id);
    expect(service.state.cohorts[0].name).toBe('Local');
  });
  it('keeps global analysis usable after renderer detachment and ignores a retired renderer detaching late', () => {
    const group = setup(), oldRedraw = jasmine.createSpy('old renderer'), currentRedraw = jasmine.createSpy('current renderer');
    const bridge = (redraw: () => void) => ({ redraw, selection: () => {}, focus: () => {},
      position: id => common.session.data.nodes.find(n => n.id === id), updatePosition: common.updateNodePosition });
    const detachOld = service.attach(bridge(oldRedraw)), detachCurrent = service.attach(bridge(currentRedraw));
    detachOld(); service.configure();
    expect(currentRedraw).toHaveBeenCalledTimes(1);
    expect(oldRedraw).not.toHaveBeenCalled();
    detachCurrent(); service.configure();
    expect(service.hasRenderer).toBeFalse();
    expect(service.summary(group.id)!.metrics.size.value).toBe(2);
    service.select(service.byId.get(group.id)!, false, false);
    expect(common.session.data.nodes.map(n => n.selected)).toEqual([true, true, false]);
    expect(currentRedraw).toHaveBeenCalledTimes(1);
  });
  it('restores global group choices when session state is replaced without replacing the session object', () => {
    setup();
    const saved = normalizeHullState(service.state);
    saved.config.unit = 'cases'; saved.config.idFields.cases = 'category';
    saved.cohorts = [{ id: 'saved', name: 'Saved cohort', nodeIds: ['A', 'B'] }];
    common.session.state.analyticalHulls = JSON.parse(JSON.stringify(saved));
    service.sync();
    expect(service.state.config.unit).toBe('cases');
    const cohort = service.groups.find(group => group.label === 'Saved cohort')!;
    expect(service.summary(cohort.id)!.metrics.size.value).toBe(1);
  });
  it('prevents conflicting cohort collapse while keeping overlapping groups inspectable', () => {
    setup();
    service.state.cohorts = [{ id: 'one', name: 'One', nodeIds: ['A', 'B'] },
      { id: 'two', name: 'Two', nodeIds: ['B', 'C'] }];
    service.configure();
    const one = service.groups.find(g => g.label === 'One')!, two = service.groups.find(g => g.label === 'Two')!;
    service.toggleCollapse(one); service.toggleCollapse(two);
    expect(service.state.collapsed).toEqual([one.id]);
    expect(service.message).toContain('overlapping');
    service.inspectGroup(two.id); expect(service.inspected).toBe(two);
    service.inspectGroup(1 as any); expect(service.inspected).toBe(two);
  });
  it('uses original IDs for all-loaded selection, including filtered-out members', () => {
    const g = setup(); common.session.data.nodes[1].visible = false; service.sync();
    const current = service.byId.get(g.id)!;
    service.select(current, false, false);
    expect(common.session.data.nodes.map(n => n.selected)).toEqual([true, false, false]);
    service.select(current, false, true);
    expect(common.session.data.nodes.map(n => n.selected)).toEqual([true, true, false]);
  });
  it('translates underlying original positions when a collapsed aggregate is moved', () => {
    const group = setup(); service.toggleCollapse(group);
    const graph = service.project({ nodes: common.session.data.nodes, links: [] });
    const aggregate = graph.nodes.find(n => n.rendererGroupAggregate)!;
    service.moved(aggregate.id, { x: aggregate.x + 100, y: aggregate.y + 50 });
    expect(common.session.data.nodes[0].x).toBe(110);
    expect(common.session.data.nodes[1].y).toBe(90);
    service.toggleCollapse(group);
    expect(service.project({ nodes: common.session.data.nodes, links: [] }).nodes.length).toBe(3);
  });
  it('adds and removes only group constraints as stable metadata membership changes', () => {
    const g = setup(); common.session.data.nodes[0].fixed = true;
    service.toggleLock(g); expect([...service.lockedIds()].sort()).toEqual(['A', 'B']);
    common.session.data.nodes[2].category = 'G'; service.sync();
    expect([...service.lockedIds()].sort()).toEqual(['A', 'B', 'C']);
    service.setRenderedMembership([{ id: 'distance-aggregate', collapsedMemberIds: ['A', 'C'] }]);
    expect(service.isLayoutLocked('distance-aggregate')).toBeTrue();
    service.toggleLock(service.byId.get(g.id)!); expect(service.lockedIds().size).toBe(0);
    expect(service.isLayoutLocked('distance-aggregate')).toBeFalse();
    service.setRenderedMembership([]);
    expect(common.session.data.nodes[0].fixed).toBeTrue();
  });
  it('keeps cached scientific results across position/selection changes, invalidates metadata edits', () => {
    const g = setup(), result = service.summary(g.id);
    common.session.data.nodes[0].x = 999; common.session.data.nodes[0].selected = true; service.sync();
    expect(service.summary(g.id)).toBe(result);
    common.session.data.nodes[0].category = 'H'; service.sync();
    expect(service.summary(g.id)).not.toBe(result);
    expect(service.summary(g.id)!.metrics.size.value).toBe(1);
  });
  it('rejects late asynchronous results after edits and cancels the provider signal', async () => {
    let finish: (value: any) => void, signal: AbortSignal;
    const provider: HullProvider = { id: 'qc', revision: '1', metrics: ['qc'],
      analyze: (_context, _group, cancellation) => {
        signal = cancellation; return new Promise(resolve => finish = resolve);
      } };
    const g = setup([provider]), prior = service.summary(g.id);
    common.session.data.nodes[0].category = 'H'; service.sync();
    expect(signal.aborted).toBeTrue();
    finish({ qc: { value: 0, status: 'available', unit: 'records', definition: 'Controlled fixture' } });
    await Promise.resolve(); await Promise.resolve();
    expect(prior!.metrics.qc.status).toBe('not-assessed');
  });
  it('uses shared metric outputs and preserves explicit provenance/limitations', async () => {
    const provider: HullProvider = { id: 'temporal', revision: '1', metrics: ['growthDated'],
      analyze: async () => ({ growthDated: { value: 2, status: 'partial', unit: 'records',
        definition: 'Controlled 30-day fixture result', eligible: 3, assessed: 2, reason: 'One uncertain date' } }) };
    const g = setup([provider]), summary = await service.resolvedSummary(g.id);
    expect(summary!.metrics.growthDated.value).toBe(2);
    expect(summary!.metrics.growthDated.reason).toBe('One uncertain date');
  });
  it('rejects a non-finite shared assessment instead of presenting a scientific value', async () => {
    const provider: HullProvider = { id: 'invalid-qc', revision: '1', metrics: ['qc'],
      analyze: async () => ({ qc: { value: Infinity, status: 'available', unit: 'records', definition: 'Invalid result' } }) };
    const g = setup([provider]), summary = await service.resolvedSummary(g.id);
    expect(summary!.metrics.qc.status).toBe('not-assessed');
    expect(summary!.issues.join()).toContain('invalid qc result');
  });
  it('cancels a timed-out shared assessment and explains the limitation', fakeAsync(() => {
    let signal: AbortSignal, result: any;
    const provider: HullProvider = { id: 'slow-qc', revision: '1', metrics: ['qc'],
      analyze: (_context, _group, cancellation) => { signal = cancellation; return new Promise(() => {}); } };
    const g = setup([provider]);
    service.resolvedSummary(g.id).then(summary => result = summary);
    tick(30000);
    expect(signal.aborted).toBeTrue();
    expect(result.metrics.qc.status).toBe('not-assessed');
    expect(result.issues.join()).toContain('timed out');
  }));
  it('invalidates cached provider results when a declared scientific input is edited', async () => {
    const provider: HullProvider = { id: 'quality', revision: '1', metrics: ['qc'], nodeFields: ['quality'],
      analyze: async () => ({ qc: { value: 0, status: 'available', unit: 'records', definition: 'Controlled quality assessment' } }) };
    const g = setup([provider]), summary = await service.resolvedSummary(g.id);
    common.session.data.nodes[0].quality = 'edited';
    service.sync();
    expect(service.summary(g.id)).not.toBe(summary);
  });
});
