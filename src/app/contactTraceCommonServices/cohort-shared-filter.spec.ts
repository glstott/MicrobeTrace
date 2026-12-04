import { CommonService } from './common.service';
import { CommonStoreService } from './common-store.services';
import { AnalyticalHullsService } from './analytical-hulls.service';
import { CohortViewScopeService } from './cohort-view-scope.service';
import { hullNodeId } from './analytical-hulls.model';

describe('shared cohort filtering', () => {
  let common: any, hulls: AnalyticalHullsService, views: CohortViewScopeService, groupId: string, updates: jasmine.Spy;
  const visible = () => common.getVisibleNodes().map(hullNodeId);
  const rule = (field: string, value: string) => ({ enabled: true, field, operator: 'equals', value });
  beforeEach(() => {
    common = Object.create(CommonService.prototype);
    const nodes = [{ _id: 'A', id: 'display A', type: 'Person', selected: true },
      { _id: 'B', type: 'Person' }, { _id: 'C', type: 'Place', selected: true },
      { _id: ' A ', type: 'Person' }, { _id: 'a', type: 'Person' }];
    common.session = { state: {}, data: { nodes, nodeFilteredValues: nodes, nodeFields: ['id', 'type'],
      links: [{ id: 'AB', source: { _id: 'A' }, target: { data: { id: 'B' } }, contact: 'one' },
        { id: 'BC', source: 'B', target: 'C', contact: 'two' },
        { id: 'AC', source: 'A', target: 'C', contact: 'two' }], clusters: [] },
      style: { widgets: { 'polygons-foci': 'None' } } };
    common.visuals = {}; common.temp = { style: {} };
    common.getVisibleLinksForCurrentTimeline = () => common.session.data.links.filter(link => link.visible);
    common.getAnalyticalHullDistanceLinks = () => []; common.getLinkDistanceOrigins = () => [];
    updates = common.updateNetworkVisuals = jasmine.createSpy('updateNetworkVisuals').and.callFake(() => {
      const subset = common.resolveNetworkSubsetFilter();
      common.session.data.nodes.forEach(node => node.visible = !subset.active || subset.visibleNodeIds.has(hullNodeId(node)));
      common.session.data.links.forEach((link, index) => link.visible = common.linkPassesNetworkSubset(link, index, subset));
    });
    updates();
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    groupId = hulls.localCohortGroupId(hulls.createLocalCohort('Saved', ['A', 'B', 'C', 'Missing']));
    views = new CohortViewScopeService(hulls); views.initialize(); updates.calls.reset();
  });
  afterEach(() => { views.ngOnDestroy(); hulls.ngOnDestroy(); });

  it('intersects saved membership with node and link filters without changing settings or selection', () => {
    common.setNetworkSubsetFilterState({ node: rule('type', 'Person'), link: rule('contact', 'one') });
    const settings = JSON.stringify(common.session.state.networkSubsetFilter);
    const selection = common.session.data.nodes.map(node => node.selected);
    expect(hulls.showOnlyCohort(groupId)).toBeTrue();
    expect(visible()).toEqual(['A', 'B']); expect(common.session.data.links.filter(link => link.visible).map(link => link.id)).toEqual(['AB']);
    expect(JSON.stringify(common.session.state.networkSubsetFilter)).toBe(settings);
    expect(common.session.data.nodes.map(node => node.selected)).toEqual(selection);
    common.clearNetworkSubsetFilter(); expect(visible()).toEqual(['A', 'B', 'C']);
    expect(common.isCohortFilterActive()).toBeTrue();
    hulls.clearCohortFilter(); expect(visible()).toEqual(['A', 'B', 'C', ' A ', 'a']);
  });

  it('uses exact original IDs and keeps isolated cohort members when no link filter is active', () => {
    const cohort = hulls.state.cohorts[0];
    hulls.updateLocalCohort({ ...cohort, nodeIds: [' A ', 'a', 'Missing'] }, cohort);
    hulls.showOnlyCohort(groupId);
    expect(visible()).toEqual([' A ', 'a']); expect(common.session.data.links.some(link => link.visible)).toBeFalse();
    expect(hulls.context.includedIds.size).toBe(2);
  });

  it('combines independent destination scopes and removes only the shared cohort filter', () => {
    const id = hulls.localCohortGroupId(hulls.createLocalCohort('Other', ['B', 'C', 'a']));
    views.open('Table', id); common.setNetworkSubsetFilterState({ node: rule('type', 'Person') });
    hulls.showOnlyCohort(groupId);
    expect(views.nodes('Table', common.getVisibleNodes()).map(hullNodeId)).toEqual(['B']);
    hulls.clearCohortFilter();
    expect(common.isNetworkSubsetFilterActive()).toBeTrue(); expect(views.scope('Table').groupId).toBe(id);
    expect(views.nodes('Table', common.getVisibleNodes()).map(hullNodeId)).toEqual(['B', 'a']);
  });

  it('follows saved edits and Undo, retains drafts, and stays empty when the cohort is deleted', () => {
    hulls.showOnlyCohort(groupId); hulls.drafts.newCohortName = 'Unapplied';
    const cohort = hulls.state.cohorts[0];
    hulls.cohortDrafts.set(cohort.id, { name: 'Draft', nodeIds: ['a'] } as any); hulls.sync();
    expect(visible()).toEqual(['A', 'B', 'C']);
    hulls.updateLocalCohort({ ...cohort, name: 'Renamed', nodeIds: ['B'] }, cohort);
    expect(visible()).toEqual(['B']); expect(common.getCohortFilterScope().label).toBe('Renamed');
    expect(hulls.drafts.newCohortName).toBe('Unapplied'); expect(hulls.cohortDrafts.has(cohort.id)).toBeTrue();
    hulls.deleteLocalCohort(hulls.state.cohorts[0]); expect(visible()).toEqual([]);
    expect(common.getCohortFilterScope().available).toBeFalse();
    expect(common.getCohortFilterScope().label).toBe('Renamed');
    hulls.undoCohortChange(); expect(visible()).toEqual(['B']);
  });

  it('resolves restored membership before Hulls sync and never uses the previous session definitions', () => {
    hulls.showOnlyCohort(groupId);
    common.session = JSON.parse(JSON.stringify(common.session));
    common.session.data.nodeFilteredValues = common.session.data.nodes;
    common.session.state.analyticalHulls.cohorts[0].nodeIds = ['C'];
    updates(); expect(visible()).toEqual(['C']); hulls.sync(); expect(visible()).toEqual(['C']);
    common.session.state.analyticalHulls.datasetId = 'another-dataset'; updates(); expect(visible()).toEqual([]);
    delete common.session.state.analyticalCohortFilter; updates(); expect(visible().length).toBe(5);
  });

  it('keeps damaged or missing saved references restrictive and can explicitly clear them', () => {
    [false, [], {}, { groupId: 'missing', label: 'Old' }, { groupId: 1, label: 'Bad' }].forEach(saved => {
      common.session.state.analyticalCohortFilter = saved; updates();
      expect(common.isCohortFilterActive()).toBeTrue(); expect(visible()).toEqual([]);
      expect(common.getCohortFilterScope().available).toBeFalse();
    });
    hulls.clearCohortFilter(); expect(visible().length).toBe(5);
    expect(hulls.showOnlyCohort('missing')).toBeFalse(); expect(common.isCohortFilterActive()).toBeFalse();
  });

  it('supports shared read-only cohorts and source changes without widening on source failure', () => {
    let cohorts = [{ id: 'source-one', name: 'Shared', nodeIds: ['A'] }];
    const source = { id: 'provider', cohorts: () => { if (!cohorts) throw Error('Unavailable'); return cohorts; } };
    hulls.ngOnDestroy(); hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, [source]); hulls.initialize();
    const group = hulls.groups.find(value => value.label === 'Shared');
    hulls.showOnlyCohort(group.id); expect(visible()).toEqual(['A']);
    cohorts = [{ ...cohorts[0], name: 'Updated', nodeIds: ['B'] }]; hulls.sync(); expect(visible()).toEqual(['B']);
    cohorts = null; hulls.sync(); expect(visible()).toEqual([]); expect(common.getCohortFilterScope().available).toBeFalse();
  });

  it('does not repeat network updates for unchanged membership and records scope in evidence', () => {
    hulls.showOnlyCohort(groupId); const count = updates.calls.count();
    hulls.sync(); hulls.sync(); expect(updates.calls.count()).toBe(count);
    expect(hulls.evidence(false).scope.cohortFilter).toEqual({ groupId, label: 'Saved' });
  });

  it('notifies Epi Curve when a shared filter is applied and cleared without a destination scope', () => {
    const changed = jasmine.createSpy('changed'); views.changes.subscribe(changed);
    hulls.showOnlyCohort(groupId); expect(changed).toHaveBeenCalledWith('Epi Curve');
    changed.calls.reset(); hulls.clearCohortFilter(); expect(changed).toHaveBeenCalledWith('Epi Curve');
    expect(views.scope('Epi Curve')).toBeUndefined();
  });

  it('recomputes shared cluster membership from scoped endpoints', async () => {
    hulls.showOnlyCohort(groupId);
    const cohort = hulls.state.cohorts[0]; hulls.updateLocalCohort({ ...cohort, nodeIds: ['A', 'B'] }, cohort);
    common.recordPerformanceTiming = () => {};
    await common.tagClusters();
    expect(common.session.data.clusters.length).toBe(1); expect(common.session.data.clusters[0].nodes).toBe(2);
    expect(common.session.data.nodes.find(node => node._id === 'C').cluster).toBeNull();
  });
});
