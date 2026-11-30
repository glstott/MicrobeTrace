import { HullSummary } from './analytical-hulls.model';
import { hullOverviewMetrics, sortHullOverview } from './analytical-hulls-overview.model';

describe('Analytical Hulls group overview', () => {
  const summary = (value: number | undefined, status = 'available') => ({ groupId: 'g', revision: 'r', issues: [],
    metrics: { size: { value, status, unit: 'cases', definition: 'Distinct cases', assessed: 2, eligible: 3,
      affectedIds: ['A'], reason: 'One record is unmapped.' } } }) as HullSummary;
  it('keeps scalar values, status and coverage without retaining large record arrays', () => {
    const result = hullOverviewMetrics(summary(2, 'partial'));
    expect(result.size).toEqual({ value: 2, status: 'partial', unit: 'cases', definition: 'Distinct cases',
      assessed: 2, eligible: 3, reason: 'One record is unmapped.', populationUnit: undefined, comparison: undefined });
    expect(result.growthObserved.value).toBeNull();
  });
  it('keeps assessed zero distinct from unavailable and unassessed values in both directions', () => {
    const metrics = new Map([['unknown', hullOverviewMetrics(summary(undefined, 'unavailable'))],
      ['zero', hullOverviewMetrics(summary(0))], ['high', hullOverviewMetrics(summary(7, 'partial'))],
      ['unassessed', hullOverviewMetrics(summary(0, 'not-assessed'))]]);
    const ids = ['unknown', 'high', 'zero', 'unassessed'];
    expect(sortHullOverview(ids, 'size', 'asc', id => id, metrics)).toEqual(['zero', 'high', 'unassessed', 'unknown']);
    expect(sortHullOverview(ids, 'size', 'desc', id => id, metrics)).toEqual(['high', 'zero', 'unassessed', 'unknown']);
    expect(ids).toEqual(['unknown', 'high', 'zero', 'unassessed']);
  });
  it('orders ties consistently and sorts names naturally', () => {
    const ids = ['Group 10', 'Group 2', 'Group 1'];
    const metrics = new Map(ids.map(id => [id, hullOverviewMetrics(summary(1))]));
    expect(sortHullOverview(ids, 'size', 'desc', id => id, metrics)).toEqual(['Group 1', 'Group 2', 'Group 10']);
    expect(sortHullOverview(ids, 'name', 'desc', id => id, metrics)).toEqual(['Group 10', 'Group 2', 'Group 1']);
  });
  it('shows growth context while keeping the ranked value in current-window entities', () => {
    const input = summary(1);
    input.metrics.growthDated = { value: 4, status: 'partial', unit: 'cases', definition: 'First dated',
      parameters: { previous: 1, current: 4, change: 3 }, eligible: 6, assessed: 5 };
    const metric = hullOverviewMetrics(input).growthDated;
    expect(metric.value).toBe(4); expect(metric.comparison).toBe('Previous 1 · Change +3');
    expect(metric.assessed).toBe(5); expect(metric.eligible).toBe(6);
  });
});
