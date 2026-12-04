import { AnalyticalHullsService } from './analytical-hulls.service';
import { CommonStoreService } from './common-store.services';
import { CohortViewScopeService } from './cohort-view-scope.service';
import { hullNodeId } from './analytical-hulls.model';

describe('destination cohort scopes', () => {
  let common: any, hulls: AnalyticalHullsService, scopes: CohortViewScopeService, first: string, second: string;
  beforeEach(() => {
    common = { visuals: {}, session: { data: {
      nodes: [{ id: 'A', visible: true, selected: true, Date: '2026-01-01' },
        { id: 'B', visible: true, Date: '2026-01-02' }, { id: 'C', visible: true, Date: '2030-01-03' }],
      nodeFields: ['id', 'Date'], links: [] }, state: {}, style: { widgets: { 'polygons-foci': 'None' } } },
      temp: { style: {} }, getVisibleNodes: () => common.session.data.nodes.filter(node => node.visible),
      getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    first = hulls.localCohortGroupId(hulls.createLocalCohort('First', ['A', 'B', ' A ']));
    second = hulls.localCohortGroupId(hulls.createLocalCohort('Second', ['B', 'C']));
    scopes = new CohortViewScopeService(hulls); scopes.initialize();
  });
  afterEach(() => { scopes.ngOnDestroy(); hulls.ngOnDestroy(); });
  const ids = (view: 'Table' | 'Map' | 'Epi Curve') => scopes.nodes(view, common.getVisibleNodes()).map(hullNodeId);
  it('keeps each destination independent and intersects existing filters using exact original IDs', () => {
    const selection = JSON.stringify(common.session.data.nodes.map(node => node.selected));
    const request = jasmine.createSpy('open'); scopes.openRequested.subscribe(request);
    expect(scopes.open('Table', first)).toBeTrue(); scopes.open('Map', second);
    expect(ids('Table')).toEqual(['A', 'B']); expect(ids('Map')).toEqual(['B', 'C']); expect(ids('Epi Curve')).toEqual(['A', 'B', 'C']);
    expect(scopes.scope('Table').unresolved).toBe(1);
    common.session.data.nodes[1].visible = false; hulls.sync();
    expect(ids('Table')).toEqual(['A']); expect(ids('Map')).toEqual(['C']);
    expect(JSON.stringify(common.session.data.nodes.map(node => node.selected))).toBe(selection);
    expect(request).toHaveBeenCalledWith('Table'); expect(common.session.state.networkSubsetFilter).toBeUndefined();
    scopes.clear('Table'); expect(ids('Table')).toEqual(['A', 'C']); expect(ids('Map')).toEqual(['C']);
  });
  it('retains only links with two included cohort endpoints, including object endpoints', () => {
    const links = [{ source: 'A', target: 'B' }, { source: 'B', target: 'C' }, { source: { _id: 'A' }, target: 'B' }];
    expect(scopes.links('Table', links)).toBe(links);
    scopes.open('Table', first); expect(scopes.links('Table', links)).toEqual([links[0], links[2]]);
    common.session.data.nodes[0].visible = false; expect(scopes.links('Table', links)).toEqual([]);
  });
  it('uses saved edits, preserves drafts, stays empty for removed cohorts and recovers through Undo', () => {
    scopes.open('Table', first); const cohort = hulls.state.cohorts[0];
    hulls.drafts.newCohortName = 'Unapplied';
    expect(ids('Table')).toEqual(['A', 'B']);
    hulls.updateLocalCohort({ ...cohort, name: 'Renamed', nodeIds: ['C'] }, cohort);
    expect(scopes.scope('Table').label).toBe('Renamed'); expect(ids('Table')).toEqual(['C']);
    hulls.deleteLocalCohort(hulls.state.cohorts[0]);
    expect(scopes.scope('Table').available).toBeFalse(); expect(scopes.scope('Table').label).toBe('Renamed'); expect(ids('Table')).toEqual([]);
    hulls.undoCohortChange(); expect(scopes.scope('Table').available).toBeTrue(); expect(ids('Table')).toEqual(['C']);
  });
  it('restores exact cohort references from a saved session and clears scopes for a new session', () => {
    scopes.open('Table', first); scopes.open('Epi Curve', second);
    common.session = JSON.parse(JSON.stringify(common.session)); hulls.sync();
    expect(ids('Table')).toEqual(['A', 'B']); expect(ids('Epi Curve')).toEqual(['B', 'C']);
    delete common.session.state.analyticalCohortViews; hulls.sync();
    expect(scopes.scope('Table')).toBeUndefined(); expect(ids('Table')).toEqual(['A', 'B', 'C']);
  });
  it('keeps unavailable or damaged references explicit and rejects non-cohort navigation', () => {
    scopes.open('Table', 'missing'); expect(scopes.scope('Table')).toBeUndefined();
    common.session.state.analyticalCohortViews = { Table: { groupId: 'another-session:cohort', label: 'First' }, Map: { groupId: 10 } };
    expect(scopes.scope('Table').available).toBeFalse(); expect(ids('Table')).toEqual([]); expect(ids('Map')).toEqual([]);
    scopes.clear('Table'); expect(ids('Table')).toEqual(['A', 'B', 'C']); expect(scopes.scope('Map').available).toBeFalse();
    common.session.state.analyticalCohortViews = [];
    scopes.clear('Map'); expect(ids('Map')).toEqual(['A', 'B', 'C']); expect(ids('Table')).toEqual([]);
    expect(scopes.scope('Table').available).toBeFalse();
  });
  it('suggests an applied date field only for an available scoped cohort', () => {
    hulls.state.config.dateField = 'Date'; hulls.configure();
    expect(scopes.suggestedDateField('Epi Curve')).toBe('');
    scopes.open('Epi Curve', first); expect(scopes.suggestedDateField('Epi Curve')).toBe('Date');
  });
});
