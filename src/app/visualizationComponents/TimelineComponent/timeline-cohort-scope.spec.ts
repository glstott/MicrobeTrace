import { ElementRef } from '@angular/core';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { CohortViewScopeService } from '@app/contactTraceCommonServices/cohort-view-scope.service';
import { CommonStoreService } from '@app/contactTraceCommonServices/common-store.services';
import { TimelineComponent } from './timeline-component.component';

describe('Epi Curve cohort input', () => {
  it('uses the cohort for date domains, bin records and stack categories without changing source records', () => {
    const nodes = [{ id: 'A', Date: '2026-01-01', Category: 'One', visible: true },
      { id: 'B', Date: '2026-01-02', Category: 'Two', visible: true },
      { id: 'C', Date: '2030-12-31', Category: 'Outside', visible: true }];
    const common: any = { visuals: {}, session: { data: { nodes, nodeFields: ['id', 'Date', 'Category'], links: [] }, state: {},
      style: { widgets: { 'polygons-foci': 'None', 'epiCurve-date-fields': ['Date', 'None', 'None'], 'epiCurve-stackColorBy': 'Category' } } },
      temp: { style: {} }, thirtyColorPalette: ['red', 'blue'],
      getVisibleNodes: () => nodes.filter(node => node.visible), getVisibleLinksForCurrentTimeline: () => [], getAnalyticalHullDistanceLinks: () => [], getLinkDistanceOrigins: () => [] };
    const hulls = new AnalyticalHullsService(common, new CommonStoreService(), null, null); hulls.initialize();
    const scope = new CohortViewScopeService(hulls), id = hulls.createLocalCohort('Pair', ['A', 'B']);
    scope.open('Epi Curve', hulls.localCohortGroupId(id));
    const curve = new TimelineComponent(common, {} as any, new ElementRef(document.createElement('div')),
      {} as any, new CommonStoreService(), {} as any, scope);
    const times = curve.getTimes(['Date']);
    expect(times.length).toBe(2); expect(times.every(date => date.getFullYear() === 2026)).toBeTrue();
    expect((curve as any).vnodes.map(node => node.id)).toEqual(['A', 'B']);
    expect(curve.updateLocalColorMap()).toEqual(['One', 'Two']); expect(nodes[0].Date).toBe('2026-01-01');
    nodes[1].visible = false; expect(curve.getTimes(['Date']).length).toBe(1); nodes[1].visible = true;
    const cohort = hulls.state.cohorts.find(value => value.id === id);
    hulls.updateLocalCohort({ ...cohort, nodeIds: ['A'] }, cohort);
    const single = curve.getTimes(['Date']); expect(single.length).toBe(1);
    ['Day', 'Week', 'Month', 'Quarter', 'Year'].forEach(interval => {
      common.session.style.widgets['epiCurve-binSize'] = interval;
      expect(curve.calculateBinInterval(single).length).toBeGreaterThan(0);
      expect(+(curve as any).timeDomainEnd).toBeGreaterThan(+(curve as any).timeDomainStart);
      expect(+single[0] - +(curve as any).timeDomainStart).toBeLessThan(7 * 86400000);
    });
    nodes[0].Date = undefined;
    expect(curve.getTimes(['Date'])).toEqual([]);
    nodes[0].Date = '2026-01-01';
    hulls.deleteLocalCohort(hulls.state.cohorts.find(value => value.id === id)); curve.refresh();
    expect((curve as any).vnodes).toEqual([]);
    scope.clear('Epi Curve'); expect(curve.getTimes(['Date']).length).toBe(3);
    common.isCohortFilterActive = () => true;
    nodes[2].visible = false;
    expect(curve.getTimes(['Date']).length).toBe(2); expect(curve.updateLocalColorMap()).toEqual(['One', 'Two']);
    nodes[0].visible = false; nodes[1].visible = false; curve.refresh();
    expect((curve as any).vnodes).toEqual([]);
    common.isCohortFilterActive = () => false;
    expect(curve.getTimes(['Date']).length).toBe(3);
    curve.ngOnDestroy(); scope.ngOnDestroy(); hulls.ngOnDestroy();
  });
});
