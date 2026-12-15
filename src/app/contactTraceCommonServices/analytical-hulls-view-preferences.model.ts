import type { HullDateInterval } from './analytical-hulls-results.model';
import type { HullMetadataKind, HullResultValueMode } from './analytical-hulls-comparison.model';
import { HULL_OVERVIEW_COLUMNS, type HullOverviewKey, type HullOverviewSort } from './analytical-hulls-overview.model';
import { HullTrendOptions, normalizeHullTrendOptions } from './analytical-hulls-trends.model';

export interface HullHistoryViewPreferences extends HullTrendOptions {
  beforeSnapshotId: string; afterSnapshotId: string; beforeGroupId: string; afterGroupId: string;
}
export function normalizeHullHistoryViewPreferences(value: any = {}): HullHistoryViewPreferences {
  const saved = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return { ...normalizeHullTrendOptions(saved), ...Object.fromEntries(['beforeSnapshotId', 'afterSnapshotId', 'beforeGroupId', 'afterGroupId']
    .map(key => [key, typeof saved[key] === 'string' ? saved[key] : ''])) } as HullHistoryViewPreferences;
}

export const HULL_RESULTS_VIEW_PREFERENCES_KEY = 'analyticalGroupsView';

export interface HullResultsViewPreferences {
  version: 1;
  displayMode: 'tables' | 'visualizations';
  scope: 'all' | 'comparison';
  sortBy: HullOverviewSort;
  sortDirection: 'asc' | 'desc';
  overviewMeasure: HullOverviewKey;
  dateInterval: HullDateInterval;
  comparisonPlotId: 'dates' | 'locations' | 'distances' | 'missingness' | 'growth' | 'surveillance' | 'metadata' | 'reference' | 'overlaps' | 'trends' | 'snapshots';
  history: HullHistoryViewPreferences;
  comparisonValueMode: HullResultValueMode;
  metadataField: string;
  metadataKind: HullMetadataKind;
  referenceTargetId: string;
  referenceMode: 'remaining' | 'group';
  referenceGroupId: string;
  overlapView: 'pairs' | 'combinations';
}

export const DEFAULT_HULL_RESULTS_VIEW_PREFERENCES: Readonly<HullResultsViewPreferences> = Object.freeze({
  version: 1, displayMode: 'visualizations', scope: 'all', sortBy: 'name', sortDirection: 'asc',
  overviewMeasure: 'size', dateInterval: 'auto', comparisonPlotId: 'dates',
  comparisonValueMode: 'counts', metadataField: '', metadataKind: 'auto',
  referenceTargetId: '', referenceMode: 'remaining', referenceGroupId: '', overlapView: 'pairs',
  history: normalizeHullHistoryViewPreferences(),
});

function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === 'string' && options.includes(value as T) ? value as T : fallback;
}

/** Presentation preferences are independent of the applied analytical inputs. */
export function normalizeHullResultsViewPreferences(value: unknown): HullResultsViewPreferences {
  const saved = value && typeof value === 'object' && !Array.isArray(value)
    && (value as Record<string, unknown>).version === 1 ? value as Record<string, unknown> : {};
  const defaults = DEFAULT_HULL_RESULTS_VIEW_PREFERENCES;
  const measures = HULL_OVERVIEW_COLUMNS.map(column => column.key);
  return {
    version: 1,
    displayMode: choice(saved.displayMode, ['tables', 'visualizations'] as const, defaults.displayMode),
    scope: choice(saved.scope, ['all', 'comparison'] as const, defaults.scope),
    sortBy: choice(saved.sortBy, ['name', ...measures] as const, defaults.sortBy),
    sortDirection: choice(saved.sortDirection, ['asc', 'desc'] as const, defaults.sortDirection),
    overviewMeasure: choice(saved.overviewMeasure, measures, defaults.overviewMeasure),
    dateInterval: choice(saved.dateInterval, ['auto', 'day', 'week', 'month', 'year'] as const, defaults.dateInterval),
    comparisonPlotId: choice(saved.comparisonPlotId,
      ['dates', 'locations', 'distances', 'missingness', 'growth', 'surveillance', 'metadata', 'reference', 'overlaps', 'trends', 'snapshots'] as const, defaults.comparisonPlotId),
    history: normalizeHullHistoryViewPreferences(saved.history),
    comparisonValueMode: choice(saved.comparisonValueMode, ['counts', 'percentages'] as const, defaults.comparisonValueMode),
    metadataField: typeof saved.metadataField === 'string' ? saved.metadataField : defaults.metadataField,
    metadataKind: choice(saved.metadataKind, ['auto', 'categorical', 'numeric'] as const, defaults.metadataKind),
    referenceTargetId: typeof saved.referenceTargetId === 'string' ? saved.referenceTargetId : '',
    referenceMode: choice(saved.referenceMode, ['remaining', 'group'] as const, defaults.referenceMode),
    referenceGroupId: typeof saved.referenceGroupId === 'string' ? saved.referenceGroupId : '',
    overlapView: choice(saved.overlapView, ['pairs', 'combinations'] as const, defaults.overlapView),
  };
}
