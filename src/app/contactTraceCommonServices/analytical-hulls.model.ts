import { buildVisibleClusterSummary } from './threshold-analysis';

/** Serializable contracts shared by hull consumers, optional analyses, and reports. */
export type HullStatus = 'available' | 'partial' | 'unavailable' | 'not-assessed';
export type HullWorkspaceTask = 'results' | 'groups' | 'cohorts' | 'configuration';
export interface HullWorkspaceRequest { task: HullWorkspaceTask; section?: string; review?: boolean; createFromSelection?: boolean; }
export type HullUnit = 'records' | 'sequences' | 'specimens' | 'cases';
export type HullSelectionMode = 'replace' | 'add' | 'remove' | 'intersect';
export interface HullMetric {
  status: HullStatus;
  value?: any;
  unit: string;
  definition: string;
  reason?: string;
  eligible?: number;
  assessed?: number;
  populationUnit?: string;
  provenance?: { providerId: string; providerRevision: string; inputRevision: string };
  affectedIds?: string[];
  metricVerification?: { annotatedPairs: number; configuredPairs: number };
  dateInterpretation?: { policy: 'calendar-utc-v2'; dateOnlyRecords: number; assumedUtcRecords: number; monthFirstRecords?: number };
  breakdown?: HullAssessmentRow[];
  parameters?: Record<string, any>;
}
export interface HullAssessmentRow {
  label: string;
  value: number | null;
  detail: string;
  unit?: string;
  status?: HullStatus;
  eligible?: number;
  assessed?: number;
  affectedIds?: string[];
}
export interface HullQualityConfig {
  sequenceField: string;
  sequenceKinds: string[];
  minimumSequenceLength: number;
  maximumAmbiguityPercent: number | null;
}
export interface HullCohortDateRange { start: string; end: string; }
export interface HullCohortDateCriteria {
  version: 1;
  policy: 'calendar-utc-v2';
  field: string;
  scope: 'loaded' | 'included';
  ranges: HullCohortDateRange[];
}
export interface HullCohort { id: string; name: string; nodeIds: string[]; dateCriteria?: HullCohortDateCriteria; }
export interface HullBaseline {
  id: string;
  name: string;
  capturedAt: string;
  datasetId?: string;
  recordIds: string[];
}
export interface HullField { field: string; kinds: string[]; missingTokens: string[]; }
export interface HullStateRecovery {
  kind: 'damaged-state' | 'unsupported-version';
  issues: string[];
  originalState: unknown;
}
export interface HullConfig {
  unit: HullUnit;
  mapping: 'fields' | 'hierarchy';
  idFields: Partial<Record<HullUnit, string>>;
  kindField: string;
  parentField: string;
  kindValues: Record<Exclude<HullUnit, 'records'>, string>;
  dateField: string;
  locationField: string;
  locationLevel: string;
  distanceField: string;
  distanceMetric: string;
  /** Units for a custom metric; recognized metrics retain their established units. */
  distanceUnits?: string;
  distanceKinds: string[];
  referenceDate: string;
  lookbackDays: number;
  baselineId: string;
  missingFields: HullField[];
  quality?: HullQualityConfig;
}
export interface HullState {
  version: 1;
  datasetId: string;
  config: HullConfig;
  cohorts: HullCohort[];
  baselines?: HullBaseline[];
  compared: string[];
  /** Display context only; labels never resolve or match a comparison identity. */
  comparisonLabels?: Record<string, string>;
  collapsed: string[];
  locked: string[];
  showCohorts: boolean;
  positions: Record<string, { x: number; y: number }>;
  /** Preserved originals are separate from the definitions used for analysis. */
  recovery?: HullStateRecovery[];
}
export interface AnalyticalHullGroup {
  id: string;
  label: string;
  source: 'metadata' | 'cluster' | 'cohort';
  field: string;
  loadedIds: string[];
  includedIds: string[];
  unresolvedIds: string[];
  color: string;
  sourceId?: string;
}
export type HullCohortMembership = Readonly<Pick<AnalyticalHullGroup, 'id' | 'label' | 'color'>>;
export interface HullAnalysisContext {
  revision: string;
  /** All loaded distance inputs, independent of current analytical/display filters. */
  distanceInputRevision?: string;
  nodes: readonly any[];
  includedIds: ReadonlySet<string>;
  links: readonly any[];
  config: HullConfig;
  scope: Record<string, any>;
  datasetId?: string;
  baseline?: HullBaseline;
  nodeFields?: readonly string[];
}
export interface HullSummary {
  groupId: string;
  revision: string;
  metrics: Record<string, HullMetric>;
  issues: string[];
}
export interface HullProvider {
  id: string;
  revision: string;
  metrics: string[];
  /** Additional scientific inputs used by this provider, beyond configured hull fields. */
  nodeFields?: readonly string[];
  linkFields?: readonly string[];
  analyze(context: HullAnalysisContext, group: AnalyticalHullGroup, signal: AbortSignal):
    Promise<Record<string, HullMetric>>;
}
export interface HullCohortSource {
  id: string;
  cohorts(session: any): readonly HullCohort[];
}
export interface HullRendererGroup {
  id: string; label: string; nodeIds: string[]; color: string; opacity: number;
  appearance?: import('./analytical-hulls-appearance.model').HullPolygonAppearance;
}

export const hullNodeId = (node: any): string => String(
  node && typeof node === 'object' ? node._id ?? node.id ?? '' : node ?? '');
export const hullMissing = (value: any): boolean =>
  value === null || value === undefined || (typeof value === 'string' && ['', 'null'].includes(value.trim().toLowerCase()))
  || (Array.isArray(value) && value.every(hullMissing));
const scalar = (value: any): string | null => hullMissing(value) ? null : String(value).trim();
const identity = (value: any): string | null => Array.isArray(value)
  ? value.length === 1 ? identity(value[0]) : null
  : (hullMissing(value) || typeof value === 'object' || (typeof value === 'number' && !Number.isFinite(value))) ? null : String(value);
export function normalizeHullMetric(metric: unknown): string {
  if (typeof metric !== 'string' || hullMissing(metric)) return '';
  const name = metric.trim().toLowerCase();
  if (/^snps?$/.test(name)) return 'snp';
  if (/^(allelic|alleles)$/.test(name)) return 'allelic';
  if (name === 'tn93') return name;
  // Custom names retain their exact spelling apart from case.
  return metric.toLowerCase();
}
export function hullDistanceUnit(metric: string, customUnits = ''): string {
  const name = normalizeHullMetric(metric);
  if (name === 'tn93') return 'TN93 substitutions/site';
  if (name === 'snp') return 'SNP differences';
  if (name === 'allelic') return 'allelic differences';
  return customUnits || metric || 'unspecified';
}
export function hullDistanceInputRevision(links: readonly any[], field: string): string {
  return hullKey([field, links.filter(link => link.hasDistance === true).map(link => [
    link.id, hullNodeId(link.source), hullNodeId(link.target), link[field],
    link.distanceMetric, link._investigationDistanceMetric, link.distanceOrigins, link.distanceOrigin,
  ])]);
}
export function normalizeHullCategory(value: any): string | null {
  const result = scalar(Array.isArray(value) ? value[0] : value);
  return result?.toLowerCase() === 'null' ? null : result;
}
export function hullKey(value: unknown): string {
  // Two independent hashes keep persisted membership keys compact. Store/verify
  // memberships separately; labels and numerical cluster IDs are never keys.
  const text = JSON.stringify(value);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ text.charCodeAt(i);
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
}
export function defaultHullConfig(widgets: any = {}): HullConfig {
  const field = (v: any) => v && v !== 'None' ? String(v) : '';
  return {
    unit: 'records', mapping: 'fields', idFields: {}, kindField: '', parentField: '',
    kindValues: { cases: 'case', specimens: 'specimen', sequences: 'sequence' },
    dateField: field(widgets['timeline-date-field']),
    locationField: field(widgets['map-geography-variable'] || widgets['map-node-location-variable']
      || ['map-field-tract', 'map-field-zipcode', 'map-field-county', 'map-field-state', 'map-field-country']
        .map(key => widgets[key]).find(value => value && value !== 'None')),
    locationLevel: '', distanceField: 'distance',
    distanceMetric: String(widgets['default-distance-metric'] || '').toUpperCase(), distanceUnits: '',
    distanceKinds: [], referenceDate: '', lookbackDays: 30, baselineId: '', missingFields: [],
    quality: { sequenceField: '', sequenceKinds: [], minimumSequenceLength: 0, maximumAmbiguityPercent: null },
  };
}
export function normalizeHullState(input: any, widgets: any = {}): HullState {
  const record = (value: any): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
  const owns = (value: any, key: string) => Object.prototype.hasOwnProperty.call(value, key);
  const snapshot = (value: any): any => value === undefined ? null : JSON.parse(JSON.stringify(value));
  const original = record(input) && input.version === 1 ? input : {};
  const issues: string[] = [], recovery: HullStateRecovery[] = [];
  const unsupported = input != null && original !== input;
  if (unsupported) issues.push('analyticalHulls: unsupported or unreadable saved version; original data was not applied.');
  const knownFields = new Set(['version', 'datasetId', 'config', 'cohorts', 'baselines', 'compared', 'comparisonLabels', 'collapsed', 'locked', 'showCohorts', 'positions', 'recovery']);
  Object.keys(original).forEach(key => { if (!knownFields.has(key)) issues.push(key + ': unrecognized saved data was preserved for recovery.'); });
  let unreadableHistory = false;
  if (original.recovery != null) {
    if (Array.isArray(original.recovery) && original.recovery.every(entry => record(entry)
      && ['damaged-state', 'unsupported-version'].includes(entry.kind)
      && Array.isArray(entry.issues) && entry.issues.every(issue => typeof issue === 'string') && owns(entry, 'originalState'))) {
      recovery.push(...snapshot(original.recovery));
    } else {
      unreadableHistory = true; issues.push('recovery: unreadable recovery history was preserved in the original state.');
    }
  }
  const invalid = (path: string, reason: string) => issues.push(path + ': ' + reason);
  const strings = (value: any, path: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) { invalid(path, 'expected a list; used an empty list.'); return []; }
    if (value.some(item => typeof item !== 'string')) invalid(path, 'non-text entries were not applied.');
    return [...new Set(value.filter(item => typeof item === 'string'))];
  };
  const dictionary = (value: any, path: string): Record<string, any> => {
    if (value === undefined) return {};
    if (record(value)) return value;
    invalid(path, 'expected an object; kept other valid settings.'); return {};
  };
  const defaults = defaultHullConfig(widgets);
  const config = dictionary(original.config, 'config'), c = { ...defaults, ...config };
  if (!['records', 'sequences', 'specimens', 'cases'].includes(c.unit)) {
    invalid('config.unit', 'invalid counting unit; used records.'); c.unit = 'records';
  }
  if (!['hierarchy', 'fields'].includes(c.mapping)) {
    invalid('config.mapping', 'invalid mapping method; used ID fields.'); c.mapping = 'fields';
  }
  c.idFields = Object.fromEntries(Object.entries(dictionary(c.idFields, 'config.idFields')).filter(([key, value]) => {
    if (typeof value === 'string') return true;
    invalid('config.idFields.' + key, 'invalid field name was not applied.'); return false;
  }));
  c.kindValues = { ...defaults.kindValues, ...dictionary(c.kindValues, 'config.kindValues') };
  (['cases', 'specimens', 'sequences'] as const).forEach(unit => {
    if (typeof c.kindValues[unit] !== 'string' || !c.kindValues[unit].trim()) {
      invalid('config.kindValues.' + unit, 'invalid record-type value; used the default.');
      c.kindValues[unit] = defaults.kindValues[unit];
    }
  });
  for (const k of ['kindField', 'parentField', 'dateField', 'locationField', 'locationLevel',
    'distanceField', 'distanceMetric', 'distanceUnits', 'referenceDate', 'baselineId']) {
    if (typeof c[k] !== 'string') { invalid('config.' + k, 'invalid text value; used the default.'); c[k] = defaults[k]; }
  }
  // Older sessions required a separate declaration. The selected metric now suffices.
  Reflect.deleteProperty(c, 'unannotatedDistanceDeclaration');
  const lookback = ['string', 'number'].includes(typeof c.lookbackDays) ? Number(c.lookbackDays) : NaN;
  if (!['string', 'number'].includes(typeof c.lookbackDays) || !Number.isInteger(lookback) || lookback < 1 || lookback > 36500) {
    invalid('config.lookbackDays', 'invalid growth window; used the default.'); c.lookbackDays = defaults.lookbackDays;
  } else c.lookbackDays = lookback;
  c.distanceKinds = strings(c.distanceKinds, 'config.distanceKinds');
  const missingFields = Array.isArray(c.missingFields) ? c.missingFields : [];
  if (!Array.isArray(c.missingFields)) invalid('config.missingFields', 'invalid missingness field list was not applied.');
  const missingNames = new Map<string, number>();
  missingFields.forEach(field => { if (typeof field?.field === 'string') missingNames.set(field.field, (missingNames.get(field.field) || 0) + 1); });
  c.missingFields = missingFields.flatMap((field, index) => {
    const path = 'config.missingFields[' + index + ']';
    if (!record(field) || typeof field.field !== 'string' || !field.field || missingNames.get(field.field)! > 1) {
      invalid(path, 'invalid or duplicate missingness definition was not applied.'); return [];
    }
    return [{ field: field.field, kinds: strings(field.kinds, path + '.kinds'), missingTokens: strings(field.missingTokens, path + '.missingTokens') }];
  });
  const quality = dictionary(c.quality, 'config.quality');
  c.quality = { ...defaults.quality, ...quality };
  if (typeof c.quality.sequenceField !== 'string') {
    invalid('config.quality.sequenceField', 'invalid sequence field; left unconfigured.'); c.quality.sequenceField = '';
  }
  c.quality.sequenceKinds = strings(quality.sequenceKinds, 'config.quality.sequenceKinds');
  if (!Number.isInteger(c.quality.minimumSequenceLength) || c.quality.minimumSequenceLength < 0) {
    invalid('config.quality.minimumSequenceLength', 'invalid sequence length; no minimum applied.'); c.quality.minimumSequenceLength = 0;
  }
  if (c.quality.maximumAmbiguityPercent !== null && (!Number.isFinite(c.quality.maximumAmbiguityPercent)
    || c.quality.maximumAmbiguityPercent < 0 || c.quality.maximumAmbiguityPercent > 100)) {
    invalid('config.quality.maximumAmbiguityPercent', 'invalid ambiguity limit; no cutoff applied.'); c.quality.maximumAmbiguityPercent = null;
  }
  const positions = Object.create(null);
  Object.entries(dictionary(original.positions, 'positions')).forEach(([id, p]: [string, any]) => {
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) positions[id] = { x: p.x, y: p.y };
    else invalid('positions[' + JSON.stringify(id) + ']', 'invalid coordinates were not applied.');
  });
  const rows = Array.isArray(original.cohorts) ? original.cohorts
    : Array.isArray(original.cohorts?.cohorts) ? original.cohorts.cohorts : [];
  if (original.cohorts !== undefined && !Array.isArray(original.cohorts))
    invalid('cohorts', 'invalid cohort collection; usable definitions were recovered where possible.');
  const cohortIds = new Map<string, number>();
  rows.forEach(row => { if (typeof row?.id === 'string') cohortIds.set(row.id, (cohortIds.get(row.id) || 0) + 1); });
  const cohorts: HullCohort[] = [];
  rows.forEach((row, index) => {
    try {
      if (cohortIds.get(row?.id)! > 1) throw new Error('Duplicate cohort ID; conflicting definitions were not applied.');
      // A damaged optional recipe must not discard a usable membership snapshot.
      const { dateCriteria, ...snapshot } = row;
      const cohort = validateHullCohorts([snapshot])[0];
      if (dateCriteria !== undefined) {
        try { cohort.dateCriteria = validateHullCohortDates(dateCriteria); }
        catch (error) { invalid('cohorts[' + index + '].dateCriteria', (error as Error).message); }
      }
      cohorts.push(cohort);
    } catch (error) { invalid('cohorts[' + index + ']', (error as Error).message); }
  });
  const baselines: HullBaseline[] = [];
  const baselineRows = Array.isArray(original.baselines) ? original.baselines : [];
  if (original.baselines !== undefined && !Array.isArray(original.baselines)) invalid('baselines', 'invalid collection; originals preserved.');
  const baselineIds = new Map<string, number>();
  baselineRows.forEach(row => { if (typeof row?.id === 'string') baselineIds.set(row.id, (baselineIds.get(row.id) || 0) + 1); });
  baselineRows.forEach((row, index) => {
    try {
      if (baselineIds.get(row?.id)! > 1) throw new Error('Duplicate baseline ID; neither snapshot was applied.');
      baselines.push(validateHullBaseline(row));
    } catch (error) { invalid('baselines[' + index + ']', (error as Error).message); }
  });
  const validDataset = typeof original.datasetId === 'string' && !!original.datasetId.trim();
  if (original.datasetId !== undefined && !validDataset) invalid('datasetId', 'invalid dataset reference; assigned a new reference.');
  if (original.showCohorts !== undefined && typeof original.showCohorts !== 'boolean') invalid('showCohorts', 'invalid visibility setting; used the default.');
  const compared = strings(original.compared, 'compared');
  const comparedIds = new Set(compared);
  const comparisonLabels = Object.create(null);
  Object.entries(dictionary(original.comparisonLabels, 'comparisonLabels')).forEach(([id, label]) => {
    if (typeof label !== 'string' || !label.trim()) {
      invalid('comparisonLabels[' + JSON.stringify(id) + ']', 'invalid previous group label was not applied.');
    } else if (comparedIds.has(id)) comparisonLabels[id] = label;
  });
  const state: HullState = {
    version: 1, datasetId: validDataset ? original.datasetId : crypto.randomUUID(),
    config: c, cohorts, baselines,
    compared, comparisonLabels, collapsed: strings(original.collapsed, 'collapsed'), locked: strings(original.locked, 'locked'),
    showCohorts: original.showCohorts !== false, positions, recovery: undefined,
  };
  if (issues.length) {
    // Keep previous originals separately so repeated loads/edits do not nest backups.
    const captured = !unsupported && !unreadableHistory ? { ...original } : input;
    if (!unsupported && !unreadableHistory) delete captured.recovery;
    recovery.push({ kind: unsupported ? 'unsupported-version' : 'damaged-state', issues, originalState: snapshot(captured) });
  }
  if (recovery.length) state.recovery = recovery;
  return state;
}

/** A baseline is an immutable set of previously loaded original IDs, not group membership. */
export function validateHullBaseline(value: any): HullBaseline {
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !value.id.trim()
    || typeof value.name !== 'string' || !value.name.trim() || !Array.isArray(value.recordIds))
    throw new Error('Each baseline needs an ID, a name, capture timestamp and original record IDs.');
  const timestamp = typeof value.capturedAt === 'string' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.capturedAt)
    ? parseExactHullDate(value.capturedAt) : null;
  if (!timestamp || timestamp.dateOnly) throw new Error('The baseline capture timestamp must include a timezone.');
  if (value.recordIds.some(id => !(typeof id === 'string' || typeof id === 'number' && Number.isFinite(id)) || !String(id).trim()))
    throw new Error('Baseline members must be nonblank original record IDs.');
  if (value.datasetId !== undefined && (typeof value.datasetId !== 'string' || !value.datasetId.trim()))
    throw new Error('Invalid baseline dataset reference.');
  return { id: value.id, name: value.name.trim(), capturedAt: timestamp.iso,
    ...(value.datasetId ? { datasetId: value.datasetId } : {}), recordIds: [...new Set<string>(value.recordIds.map(String))] };
}

export function parseHullBaselineImport(value: any): HullBaseline {
  if (value?.format !== 'microbetrace-analytical-baseline' || value.version !== 1)
    throw new Error('Choose a supported Analytical Groups baseline JSON file (version 1).');
  return validateHullBaseline(value.baseline);
}

export function hullBaselinesEqual(a: HullBaseline, b: HullBaseline): boolean {
  if (a.id !== b.id || a.name !== b.name || a.capturedAt !== b.capturedAt || a.datasetId !== b.datasetId || a.recordIds.length !== b.recordIds.length) return false;
  const ids = new Set(a.recordIds);
  return b.recordIds.every(id => ids.has(id));
}

/** Import is transactional. Do not silently match or replace cohorts by name. */
export function validateHullCohorts(value: any): HullCohort[] {
  const rows = Array.isArray(value) ? value : value?.cohorts;
  if (!Array.isArray(rows)) throw new Error('Expected a cohort array or a cohorts collection.');
  const ids = new Set<string>();
  return rows.map(row => {
    if (typeof row?.id !== 'string' || !row.id.trim() || typeof row.name !== 'string'
      || !row.name.trim() || !Array.isArray(row.nodeIds)) throw new Error('Each cohort needs id, name, and nodeIds.');
    if (ids.has(row.id)) throw new Error('Duplicate cohort ID: ' + row.id);
    ids.add(row.id);
    if (row.nodeIds.some(id => !['string', 'number'].includes(typeof id) || String(id).trim() === ''))
      throw new Error('Member IDs must be nonblank original node IDs.');
    return { id: row.id, name: row.name.trim(), nodeIds: Array.from(new Set(row.nodeIds.map(String))) as string[],
      ...(row.dateCriteria === undefined ? {} : { dateCriteria: validateHullCohortDates(row.dateCriteria) }) };
  });
}

/** Date criteria describe an explicit refresh; nodeIds remain the saved membership. */
export function validateHullCohortDates(value: any): HullCohortDateCriteria {
  if (value?.version !== 1 || value.policy !== 'calendar-utc-v2' || typeof value.field !== 'string' || !value.field.trim()
    || !['loaded', 'included'].includes(value.scope) || !Array.isArray(value.ranges) || !value.ranges.length)
    throw new Error('Date criteria need a date field, matching scope, and at least one date or range (calendar-utc-v2, version 1).');
  const ranges: HullCohortDateRange[] = value.ranges.map(range => {
    const valid = (day: any) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !!parseExactHullDate(day);
    if (!valid(range?.start) || !valid(range?.end) || range.start > range.end)
      throw new Error('Date ranges require valid inclusive YYYY-MM-DD bounds, with the start on or before the end.');
    return { start: range.start, end: range.end };
  }).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const merged: HullCohortDateRange[] = [];
  ranges.forEach(range => {
    const last = merged[merged.length - 1];
    if (last && Date.parse(range.start + 'T00:00:00Z') - Date.parse(last.end + 'T00:00:00Z') <= 86400000) {
      if (range.end > last.end) last.end = range.end;
    } else merged.push({ ...range });
  });
  return { version: 1, policy: 'calendar-utc-v2', field: value.field, scope: value.scope, ranges: merged };
}
export function hullCohortsFromCsv(rows: Record<string, any>[]): HullCohort[] {
  const groups = new Map<string, HullCohort>();
  rows.forEach(row => {
    if (Object.values(row).every(hullMissing)) return;
    const id = identity(row.cohort_id), name = scalar(row.cohort_name), member = identity(row.member_id);
    if (!id || !name || !member) throw new Error('CSV requires cohort_id, cohort_name, and member_id on each row.');
    const group = groups.get(id) || { id, name, nodeIds: [] };
    if (group.name !== name) throw new Error('Conflicting names for cohort ID: ' + id);
    group.nodeIds.push(member);
    groups.set(id, group);
  });
  if (!groups.size) throw new Error('No cohort memberships were found.');
  return validateHullCohorts(Array.from(groups.values()));
}

export function buildAnalyticalHullGroups(context: HullAnalysisContext, field: string,
  cohorts: readonly HullCohort[], namespace: string): AnalyticalHullGroup[] {
  const byId = new Map(context.nodes.map(n => [hullNodeId(n), n]));
  const groups: AnalyticalHullGroup[] = [];
  const add = (id: string, label: string, source: AnalyticalHullGroup['source'], ids: string[]) => {
    const unique = Array.from(new Set(ids));
    groups.push({ id: namespace + ':' + id, label, source, field: source === 'cohort' ? 'Cohort' : field,
      loadedIds: unique.filter(id => byId.has(id)), includedIds: unique.filter(id => context.includedIds.has(id)),
      unresolvedIds: unique.filter(id => !byId.has(id)), color: '#2563eb' });
  };
  if (field && field !== 'None') {
    if (field === 'cluster') {
      const nodes = context.nodes.filter(n => context.includedIds.has(hullNodeId(n)));
      const summary = buildVisibleClusterSummary(nodes, context.links as any[], 'distance');
      const membership = new Map<number, string[]>();
      nodes.forEach((n, i) => {
        const key = summary.nodeClusterByIndex[i];
        if (!membership.has(key)) membership.set(key, []);
        membership.get(key)!.push(hullNodeId(n));
      });
      const definition = { ...context.scope };
      delete definition.selected;
      membership.forEach((ids, index) => add('cluster:' + hullKey([definition, [...ids].sort()]),
        'Cluster ' + (index + 1), 'cluster', ids));
    } else {
      const membership = new Map<string, string[]>();
      context.nodes.forEach(n => {
        const label = normalizeHullCategory(n[field]);
        if (label !== null) {
          if (!membership.has(label)) membership.set(label, []);
          membership.get(label)!.push(hullNodeId(n));
        }
      });
      membership.forEach((ids, label) => add('field:' + encodeURIComponent(field) + ':' + encodeURIComponent(label),
        label, 'metadata', ids));
    }
  }
  cohorts.forEach(c => {
    add('cohort:' + encodeURIComponent(c.id), c.name, 'cohort', c.nodeIds);
    groups[groups.length - 1].sourceId = c.id;
  });
  return groups.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}

export function hullEntityCount(ids: string[], nodes: ReadonlyMap<string, any>, config: HullConfig):
  { count: number | null; unresolved: number; issues: string[] } {
  const { identities, unresolved, issues } = hullEntityMapping(ids, nodes, config);
  const configured = config.unit === 'records' || (config.mapping === 'fields' ? !!config.idFields[config.unit]
    : !!config.kindField && !!config.parentField);
  return { count: !configured || ids.length && unresolved === ids.length ? null : new Set(identities.values()).size, unresolved, issues };
}

/** The same verified record-to-entity mapping is used for counts and first-date growth. */
export function hullEntityMapping(ids: string[], nodes: ReadonlyMap<string, any>, config: HullConfig):
  { identities: Map<string, string>; unresolved: number; issues: string[] } {
  const identities = new Map<string, string>();
  if (config.unit === 'records') return { identities: new Map(ids.map(id => [id, id])), unresolved: 0, issues: [] };
  const issues = new Set<string>();
  let unresolved = 0;
  if (config.mapping === 'fields' && !config.idFields[config.unit])
    return { identities, unresolved: ids.length, issues: ['Configure an ID field for ' + config.unit + '.'] };
  if (config.mapping === 'hierarchy' && (!config.kindField || !config.parentField))
    return { identities, unresolved: ids.length, issues: ['Configure record type and parent ID fields.'] };
  ids.forEach(id => {
    let node = nodes.get(id), value: string | null = null;
    if (config.mapping === 'fields') value = identity(node?.[config.idFields[config.unit]!]);
    else {
      const visited = new Set<string>();
      const ancestry: any[] = [];
      while (node) {
        const nodeId = hullNodeId(node);
        if (visited.has(nodeId)) { issues.add('Cycle in parent references.'); break; }
        visited.add(nodeId);
        ancestry.push(node);
        const parent = identity(node[config.parentField]);
        if (!parent) {
          // Only accept an ancestry after proving that it contains no cycle.
          const owner = ancestry.find(n => identity(n[config.kindField]) === config.kindValues[config.unit]);
          value = owner ? hullNodeId(owner) : null;
          break;
        }
        if (!nodes.has(parent)) { issues.add('Missing parent records.'); break; }
        node = nodes.get(parent);
      }
    }
    if (value !== null) identities.set(id, value); else unresolved++;
  });
  if (ids.length && unresolved === ids.length) {
    issues.add('No original records have a verified ' + config.unit + ' identity.');
    return { identities, unresolved, issues: [...issues] };
  }
  return { identities, unresolved, issues: [...issues] };
}

export const HULL_DATE_POLICY = 'Full ISO dates, year-first dates, month/day/year slash dates and English month-name dates are recognized. '
  + 'Calendar dates retain their day; supplied timestamp offsets are honored; timestamps without a timezone use UTC automatically.';
export interface ParsedHullDate { iso: string; time: number; dateOnly: boolean; assumedUtc: boolean; monthFirst?: boolean; }
const hullDateMonths = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Accept complete calendar values explicitly; never use locale-dependent Date.parse fallbacks. */
export function parseExactHullDate(value: any): ParsedHullDate | null {
  if (value instanceof Date) return Number.isFinite(value.getTime())
    ? { iso: value.toISOString(), time: value.getTime(), dateOnly: false, assumedUtc: false } : null;
  if (typeof value !== 'string') return null;
  // CSV dynamic typing creates Date objects; the import sanitizer serializes them
  // as JSON string literals. Accept that exact stored representation too.
  const stored = value.trim();
  const text = /^"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z"$/.test(stored) ? stored.slice(1, -1) : stored;
  let year: string, month: string, date: string, suffix: string, monthFirst = false;
  const yearFirst = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})(.*)$/.exec(text);
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)$/.exec(text);
  const monthName = /^([a-z]+)\s+(\d{1,2})(?:,\s*|\s+)(\d{4})(.*)$/i.exec(text);
  const dayName = /^(\d{1,2})[ -]([a-z]+)[ ,\-]+(\d{4})(.*)$/i.exec(text);
  if (yearFirst) [, year, , month, date, suffix] = yearFirst;
  else if (slash) { [, month, date, year, suffix] = slash; monthFirst = true; }
  else if (monthName || dayName) {
    const named = (monthName || dayName)!;
    const name = named[monthName ? 1 : 2].toLowerCase();
    const index = hullDateMonths.findIndex(candidate => candidate === name || candidate.slice(0, 3) === name || candidate === 'september' && name === 'sept');
    if (index < 0) return null;
    month = String(index + 1); date = named[monthName ? 2 : 1]; year = named[3]; suffix = named[4];
  } else return null;
  const day = year + '-' + month.padStart(2, '0') + '-' + date.padStart(2, '0');
  const check = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== day) return null;
  if (!suffix.trim()) return { iso: check.toISOString(), time: check.getTime(), dateOnly: true, assumedUtc: false, monthFirst };
  const time = /^(?:T|\s+)(\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,9})?)?\s*(AM|PM)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(suffix);
  if (!time) return null;
  let hour = Number(time[1]);
  if (time[5]) { if (hour < 1 || hour > 12) return null; hour = hour % 12 + (time[5].toUpperCase() === 'PM' ? 12 : 0); }
  if (hour > 23 || Number(time[2]) > 59 || Number(time[3] || 0) > 59) return null;
  const assumedUtc = !time[6];
  const normalized = day + 'T' + String(hour).padStart(2, '0') + ':' + time[2] + ':' + (time[3] || '00')
    + (time[4] || '') + (time[6]?.toUpperCase() || 'Z');
  const timestamp = new Date(normalized);
  return Number.isFinite(timestamp.getTime()) ? { iso: timestamp.toISOString(), time: timestamp.getTime(), dateOnly: false, assumedUtc, monthFirst } : null;
}
/** UTC normalization for consumers; date-only inputs keep their original calendar day. */
export function exactHullDate(value: any): string | null { return parseExactHullDate(value)?.iso ?? null; }
export function unavailableHullMetric(unit: string, definition: string, reason: string,
  status: HullStatus = 'unavailable'): HullMetric { return { status, unit, definition, reason }; }
const median = (values: number[]) => {
  values.sort((a, b) => a - b);
  const m = Math.floor(values.length / 2);
  return values.length % 2 ? values[m] : (values[m - 1] + values[m]) / 2;
};

/** The same observed, distinct pair population is used by summary medians and result plots. */
export function hullComparableDistances(nodes: readonly any[], distanceLinks: readonly any[], c: HullConfig) {
  const eligible = nodes.filter(n => !c.distanceKinds.length || c.distanceKinds.includes(String(n[c.kindField])));
  const ids = new Set(eligible.map(hullNodeId)), pairs = new Map<string, number>(), conflicts = new Set<string>();
  const annotatedPairs = new Set<string>(), issues: string[] = [], limitations: string[] = [];
  const selectedMetric = normalizeHullMetric(c.distanceMetric);
  let invalidAnnotations = 0, invalidValues = 0;
  const affectedIds = new Set<string>();
  const affected = (a: string, b: string) => { affectedIds.add(a); affectedIds.add(b); };
  distanceLinks.forEach(link => {
    const a = hullNodeId(link.source), b = hullNodeId(link.target), raw = link[c.distanceField];
    if (!selectedMetric || !ids.has(a) || !ids.has(b) || a === b || link.hasDistance !== true || hullMissing(raw)) return;
    const key = JSON.stringify(a < b ? [a, b] : [b, a]);
    // Canonical annotations do not describe an alternative numeric field.
    const annotations = c.distanceField === 'distance'
      ? [link._investigationDistanceMetric, link.distanceMetric].filter(value => !hullMissing(value)) : [];
    const metrics = new Set(annotations.map(normalizeHullMetric));
    if (metrics.size > 1 || metrics.has('')) { invalidAnnotations++; affected(a, b); return; }
    if (annotations.length) {
      if (!metrics.has(selectedMetric)) return;
      annotatedPairs.add(key);
    }
    const value = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
    if (!Number.isFinite(value) || value < 0) { invalidValues++; affected(a, b); return; }
    if (pairs.has(key) && pairs.get(key) !== value) conflicts.add(key);
    else pairs.set(key, value);
  });
  conflicts.forEach(key => { pairs.delete(key); const [a, b] = JSON.parse(key); affected(a, b); });
  if (conflicts.size) issues.push(conflicts.size + ' conflicting distance pairs excluded.');
  if (invalidAnnotations) limitations.push(invalidAnnotations + ' distance inputs with invalid or conflicting metric annotations were excluded.');
  if (invalidValues) limitations.push(invalidValues + ' nonnumeric, negative or nonfinite distance inputs were excluded.');
  return { values: [...pairs.values()], possible: eligible.length * (eligible.length - 1) / 2,
    eligibleRecords: eligible.length, issues, limitations,
    quality: { conflictingPairs: conflicts.size, invalidAnnotations, invalidValues, affectedIds: [...affectedIds] }, verification: {
      annotatedPairs: [...pairs.keys()].filter(key => annotatedPairs.has(key)).length,
      configuredPairs: [...pairs.keys()].filter(key => !annotatedPairs.has(key)).length,
    } };
}

export function computeHullSummary(context: HullAnalysisContext, group: AnalyticalHullGroup,
  allNodes: ReadonlyMap<string, any>, distanceLinks: readonly any[]): HullSummary {
  const c = context.config;
  const nodes = group.includedIds.map(id => allNodes.get(id)).filter(Boolean);
  const count = hullEntityCount(group.includedIds, allNodes, c);
  const metrics: Record<string, HullMetric> = {};
  const issues = [...count.issues];
  if (count.unresolved) issues.push(count.unresolved + ' included records have no verified ' + c.unit + ' mapping.');
  if (group.unresolvedIds.length) issues.push(group.unresolvedIds.length + ' cohort references are not loaded.');
  metrics.size = { status: count.count === null ? 'unavailable' : count.unresolved ? 'partial' : 'available',
    value: count.count === null ? undefined : count.count, unit: c.unit,
    eligible: nodes.length, assessed: nodes.length - count.unresolved, populationUnit: 'input records',
    definition: 'Distinct represented identities in the included population.', reason: count.issues.join(' ') || undefined };
  // The application service replaces these defaults with built-in assessments using shared loaded-record indexes.
  metrics.growthDated = unavailableHullMetric(c.unit, 'First-dated entities in the saved reference/window.',
    'Configure dates and the saved window for the built-in growth assessment.', 'not-assessed');
  metrics.growthObserved = unavailableHullMetric('original records', 'Newly observed original IDs relative to the selected saved baseline.',
    'Capture or import a saved baseline for the built-in surveillance comparison.', 'not-assessed');
  const dates = nodes.map(n => parseExactHullDate(n[c.dateField])).filter((d): d is ParsedHullDate => !!d)
    .sort((a, b) => a.time - b.time);
  const dateMissing = nodes.filter(n => hullMissing(n[c.dateField])).length;
  const dateInterpretation: NonNullable<HullMetric['dateInterpretation']> = { policy: 'calendar-utc-v2', dateOnlyRecords: dates.filter(d => d.dateOnly).length,
    assumedUtcRecords: dates.filter(d => d.assumedUtc).length };
  const monthFirstRecords = dates.filter(date => date.monthFirst).length;
  if (monthFirstRecords) dateInterpretation.monthFirstRecords = monthFirstRecords;
  const dateDefinition = 'Earliest/latest recognized exact date in ' + (c.dateField || 'the configured field') + '. ' + HULL_DATE_POLICY;
  const dateLabel = (date: ParsedHullDate) => date.dateOnly ? date.iso.slice(0, 10) : date.iso;
  const utcNote = dateInterpretation.assumedUtcRecords ? ' ' + dateInterpretation.assumedUtcRecords
    + ' timestamp' + (dateInterpretation.assumedUtcRecords === 1 ? '' : 's') + ' without a timezone '
    + (dateInterpretation.assumedUtcRecords === 1 ? 'was' : 'were') + ' interpreted as UTC automatically.' : '';
  const formatNote = monthFirstRecords ? ' ' + monthFirstRecords + ' slash-formatted '
    + (monthFirstRecords === 1 ? 'date uses' : 'dates use') + ' month/day/year.' : '';
  metrics.dates = !c.dateField ? unavailableHullMetric('dates', dateDefinition, 'Choose a date field.')
    : !dates.length ? unavailableHullMetric('dates', dateDefinition, 'No recognized exact dates; ' + dateMissing
      + ' missing and ' + (nodes.length - dateMissing) + ' uninterpreted. Partial or unsupported dates are not converted to exact dates.')
    : { status: dates.length === nodes.length && !dateInterpretation.assumedUtcRecords ? 'available' : 'partial',
      value: dateLabel(dates[0]) + ' — ' + dateLabel(dates[dates.length - 1]),
      unit: 'dates', definition: dateDefinition,
      assessed: dates.length, eligible: nodes.length, populationUnit: 'records',
      reason: dateMissing + ' missing; ' + (nodes.length - dateMissing - dates.length)
        + ' uninterpreted.' + utcNote + formatNote + ' Partial or unsupported dates remain uninterpreted; data-quality checks identify affected records.' };
  metrics.dates.dateInterpretation = dateInterpretation;
  const locations = new Map<string, number>();
  let unknown = 0;
  if (c.locationField) nodes.forEach(n => {
    const raw = n[c.locationField];
    const values = Array.from(new Set((Array.isArray(raw) ? raw : [raw])
      .map(v => typeof v === 'object' ? null : normalizeHullCategory(v)).filter(v => v !== null)));
    if (!values.length) unknown++;
    values.forEach(v => locations.set(v!, (locations.get(v!) || 0) + 1));
  });
  metrics.locations = c.locationField ? { status: !nodes.length ? 'unavailable' : unknown ? 'partial' : 'available',
    value: { counts: Object.fromEntries([...locations].sort()), unknown }, unit: 'records per location (nonexclusive)',
    definition: 'Each record counts once per distinct ' + c.locationField + ' value; level: ' + (c.locationLevel || 'unspecified') + '.',
    eligible: nodes.length, assessed: nodes.length - unknown, populationUnit: 'records',
    reason: !nodes.length ? 'No included records.' : unknown ? unknown + ' records have no usable location.' : undefined }
    : unavailableHullMetric('records', 'Location composition.', 'Choose a location field and level.');
  const { values: known, possible, eligibleRecords, verification, issues: pairIssues, limitations, quality }
    = hullComparableDistances(nodes, distanceLinks, c);
  issues.push(...pairIssues, ...limitations);
  const distance: HullMetric = { status: possible && known.length === possible ? 'available' : 'partial',
    value: known.length ? median(known) : undefined, unit: hullDistanceUnit(c.distanceMetric, c.distanceUnits),
    eligible: possible, assessed: known.length, populationUnit: 'pairs',
    metricVerification: verification, parameters: { quality }, reason: limitations.join(' ') || undefined,
    definition: 'Median over distinct comparable original-record pairs using ' + c.distanceField
      + '; ' + eligibleRecords + ' of ' + nodes.length + ' records eligible. Unannotated values use the selected metric and units.'
      + ' Threshold/nearest-neighbor display pruning is ignored.' };
  metrics.distance = c.distanceMetric && possible && known.length === possible ? distance
    : unavailableHullMetric(distance.unit, distance.definition, !c.distanceMetric ? 'Choose a genetic metric and units.'
      : !possible ? 'Fewer than two eligible records.' : 'Complete-pair distances unavailable (' + known.length + '/' + possible + ' pairs).');
  if (metrics.distance !== distance && limitations.length) metrics.distance.reason += ' ' + limitations.join(' ');
  metrics.distance.eligible = possible; metrics.distance.assessed = known.length;
  metrics.distance.populationUnit = 'pairs';
  metrics.distance.metricVerification = verification;
  metrics.knownDistance = c.distanceMetric && known.length
    ? { ...distance, definition: 'Median of available comparable pairs. ' + distance.definition }
    : { ...unavailableHullMetric(distance.unit, 'Median of available comparable pairs.',
      ['No usable comparable pairs.', ...limitations].join(' ')), eligible: possible, assessed: known.length,
      populationUnit: 'pairs', metricVerification: verification, parameters: { quality } };
  const rates = c.missingFields.map(f => {
    const population = nodes.filter(n => !f.kinds.length || f.kinds.includes(String(n[c.kindField])));
    const affectedIds = population.filter(n => hullMissing(n[f.field]) || f.missingTokens.includes(String(n[f.field]))).map(hullNodeId);
    return { field: f.field, missing: affectedIds.length, eligible: population.length,
      rate: population.length ? affectedIds.length / population.length : null, affectedIds };
  });
  const fieldsWithPopulation = rates.filter(rate => rate.eligible > 0).length;
  metrics.missingness = rates.length ? { status: !fieldsWithPopulation ? 'unavailable'
    : fieldsWithPopulation === rates.length ? 'available' : 'partial', value: rates,
    unit: 'missing / eligible records per field', definition: 'Per-field applicability and configured missing tokens; zero/false are valid by default.',
    reason: !nodes.length ? 'No included records.' : fieldsWithPopulation < rates.length ? 'Some fields have no eligible records.' : undefined }
    : unavailableHullMetric('records per field', 'Per-field missingness.', 'Choose fields to assess.');
  metrics.qc = unavailableHullMetric('checks with findings', 'Built-in completeness and input-quality checks on loaded fields.',
    'Configure inputs for the built-in completeness and data-quality checks.', 'not-assessed');
  return { groupId: group.id, revision: context.revision, metrics, issues };
}

export interface HullConfigurationPreview {
  total: number;
  mapped: number;
  entities: number | null;
  dates: { exact: number; missing: number; uninterpreted: number; assumedUtc: number };
  locations: { usable: number; unknown: number };
  distance: HullMetric;
  missingness: HullMetric;
  errors: string[];
  warnings: string[];
}

/** Preview a draft against the same included originals and pair rules as live summaries. */
export function previewHullConfiguration(context: HullAnalysisContext, allNodes: ReadonlyMap<string, any>,
  distanceLinks: readonly any[]): HullConfigurationPreview {
  const config = context.config, ids = [...context.includedIds];
  const nodes = ids.map(id => allNodes.get(id)).filter(Boolean);
  const mapping = hullEntityCount(ids, allNodes, config);
  const summary = computeHullSummary(context, { id: 'preview', label: '', source: 'cohort', field: '',
    loadedIds: ids, includedIds: ids, unresolvedIds: [], color: '' }, allNodes, distanceLinks);
  const errors: string[] = [], warnings = [...summary.issues];
  const exists = (field: string) => context.nodes.some(node => Object.prototype.hasOwnProperty.call(node, field));
  const check = (label: string, field: string) => {
    if (field && context.nodes.length && !exists(field)) errors.push(label + ': field “' + field + '” is not loaded.');
  };
  check('Record type', config.kindField); check('Date', config.dateField); check('Location', config.locationField);
  if (config.unit !== 'records') {
    if (config.mapping === 'fields') {
      if (!config.idFields[config.unit]) errors.push('Choose an ID field for ' + config.unit + '.');
      else check('Entity ID', config.idFields[config.unit]!);
    } else {
      if (!config.kindField || !config.parentField) errors.push('Choose record-type and parent record ID fields.');
      check('Parent record ID', config.parentField);
      if (!config.kindValues[config.unit]?.trim()) errors.push('Enter the exact record-type value for ' + config.unit + '.');
    }
  }
  if (config.distanceKinds.length && !config.kindField) errors.push('Choose a record-type field to restrict distance-eligible types.');
  if (config.missingFields.some(field => field.kinds.length) && !config.kindField)
    errors.push('Choose a record-type field for missingness eligibility.');
  config.missingFields.forEach(field => check('Missingness', field.field));
  const quality = config.quality;
  if (quality) {
    check('Sequence QC', quality.sequenceField);
    if (quality.sequenceKinds.length && !config.kindField) errors.push('Choose a record-type field for sequence QC eligibility.');
    if (!Number.isInteger(quality.minimumSequenceLength) || quality.minimumSequenceLength < 0)
      errors.push('Minimum sequence length must be a whole number of zero or more bases.');
    if (quality.maximumAmbiguityPercent !== null && (!Number.isFinite(quality.maximumAmbiguityPercent)
      || quality.maximumAmbiguityPercent < 0 || quality.maximumAmbiguityPercent > 100))
      errors.push('Maximum ambiguous bases must be between 0 and 100 percent, or left blank.');
  }
  if (config.distanceMetric && !['tn93', 'snp', 'allelic'].includes(normalizeHullMetric(config.distanceMetric)) && !config.distanceUnits?.trim())
    errors.push('Enter units for the custom genetic metric.');
  if (config.distanceMetric && !config.distanceField) errors.push('Choose a genetic distance field.');
  if (config.distanceMetric && distanceLinks.length && !distanceLinks.some(link => Object.prototype.hasOwnProperty.call(link, config.distanceField)))
    errors.push('Genetic distance: field “' + config.distanceField + '” is not loaded on distance inputs.');
  if (config.referenceDate && !exactHullDate(config.referenceDate)) errors.push('Choose a valid exact growth reference date.');
  if (!Number.isInteger(Number(config.lookbackDays)) || Number(config.lookbackDays) < 1 || Number(config.lookbackDays) > 36500)
    errors.push('Lookback must be a whole number from 1 to 36500 calendar days.');
  const exact = config.dateField ? nodes.filter(node => exactHullDate(node[config.dateField])).length : 0;
  const missing = nodes.filter(node => hullMissing(node[config.dateField])).length;
  const usable = config.locationField ? nodes.filter(node => {
    const value = node[config.locationField];
    return (Array.isArray(value) ? value : [value]).some(v => typeof v !== 'object' && normalizeHullCategory(v) !== null);
  }).length : 0;
  if (config.dateField && nodes.length && !exact) warnings.push('No included records have recognized complete dates in this field. Use a full year-first, month/day/year or English month-name date.');
  if (config.locationField && nodes.length && !usable) warnings.push('No included records have usable locations in this field.');
  if (config.distanceMetric && !summary.metrics.distance.assessed)
    warnings.push('No comparable pairs match this distance field, metric, eligible types and enabled sources. Verify these choices.');
  return { total: nodes.length, mapped: ids.length - mapping.unresolved, entities: mapping.count,
    dates: { exact, missing, uninterpreted: nodes.length - missing - exact,
      assumedUtc: summary.metrics.dates.dateInterpretation.assumedUtcRecords },
    locations: { usable, unknown: nodes.length - usable }, distance: summary.metrics.distance,
    missingness: summary.metrics.missingness, errors, warnings };
}

export function hullMetricText(metric: HullMetric): string {
  if (!metric || metric.value === undefined) return metric?.status === 'not-assessed' ? 'Not assessed' : 'Unavailable';
  if (typeof metric.value !== 'object') return String(metric.value);
  if (Array.isArray(metric.value) && metric.value.every(row => typeof row?.field === 'string' && typeof row?.eligible === 'number')) {
    return metric.value.map(row => row.field + ': ' + row.missing + '/' + row.eligible
      + ' (' + (row.rate == null ? 'no eligible records' : Math.round(row.rate * 10000) / 100 + '%') + ')').join('\n');
  }
  if (metric.value?.counts && typeof metric.value.counts === 'object') {
    return [...Object.entries(metric.value.counts).map(([location, count]) => location + ': ' + count),
      'Unknown: ' + metric.value.unknown].join('\n');
  }
  return JSON.stringify(metric.value);
}
