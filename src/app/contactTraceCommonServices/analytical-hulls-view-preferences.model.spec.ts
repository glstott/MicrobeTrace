import { DEFAULT_HULL_RESULTS_VIEW_PREFERENCES, normalizeHullResultsViewPreferences } from './analytical-hulls-view-preferences.model';

describe('Analytical Groups saved view preferences', () => {
  it('round trips growth alignment, bounded periods and historical snapshot identities', () => {
    for (const analysis of ['trends', 'snapshots'] as const) {
      const saved = { ...DEFAULT_HULL_RESULTS_VIEW_PREFERENCES, comparisonPlotId: analysis,
        history: { period: 'month' as const, alignment: 'relative' as const, periods: 24,
          beforeSnapshotId: 'before', afterSnapshotId: 'missing-after', beforeGroupId: 'old-group', afterGroupId: 'new-group' } };
      expect(normalizeHullResultsViewPreferences(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    }
    expect(normalizeHullResultsViewPreferences({ version: 1, history: { period: [], alignment: 'unknown', periods: 100000 } }).history)
      .toEqual(DEFAULT_HULL_RESULTS_VIEW_PREFERENCES.history);
  });
  it('retains reference identities and overlap choices, including unresolved saved identities', () => {
    for (const analysis of ['reference', 'overlaps'] as const) {
      const saved = { ...DEFAULT_HULL_RESULTS_VIEW_PREFERENCES, comparisonPlotId: analysis,
        referenceTargetId: 'target', referenceMode: 'group' as const, referenceGroupId: 'unresolved-saved-id', overlapView: 'combinations' as const };
      expect(normalizeHullResultsViewPreferences(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    }
  });
  it('restores all choices after JSON serialization', () => {
    const saved = { ...DEFAULT_HULL_RESULTS_VIEW_PREFERENCES, version: 1, displayMode: 'tables', scope: 'comparison', sortBy: 'qc', sortDirection: 'desc',
      overviewMeasure: 'growthObserved', dateInterval: 'month', comparisonPlotId: 'metadata',
      comparisonValueMode: 'percentages', metadataField: 'Viral loads', metadataKind: 'numeric' };
    expect(normalizeHullResultsViewPreferences(JSON.parse(JSON.stringify(saved)))).toEqual(saved as any);
  });

  it('retains valid choices and defaults malformed fields without changing the saved input', () => {
    const saved = { version: 1, displayMode: 'tables', scope: [], sortBy: '__proto__', sortDirection: 'backwards',
      overviewMeasure: null, dateInterval: 'week', comparisonPlotId: 'unknown', extra: 'preserved' };
    const original = JSON.stringify(saved);
    expect(normalizeHullResultsViewPreferences(saved)).toEqual({ ...DEFAULT_HULL_RESULTS_VIEW_PREFERENCES,
      displayMode: 'tables', dateInterval: 'week' });
    expect(JSON.stringify(saved)).toBe(original);
  });

  it('uses defaults for missing, unreadable or unsupported saved versions', () => {
    for (const saved of [undefined, null, [], 'tables', { displayMode: 'tables' }, { version: 2, displayMode: 'tables' }]) {
      const result = normalizeHullResultsViewPreferences(saved);
      expect(result).toEqual(DEFAULT_HULL_RESULTS_VIEW_PREFERENCES);
      expect(result).not.toBe(DEFAULT_HULL_RESULTS_VIEW_PREFERENCES);
    }
  });
});
