import {
  AnalyticalHullGroup, defaultHullConfig, HullAnalysisContext, HullAssessmentRow, HullMetric, HullSummary,
  hullEntityMapping, hullMissing, parseExactHullDate, ParsedHullDate, unavailableHullMetric,
} from './analytical-hulls.model';

const DAY = 86400000;
export const BUILT_IN_ASSESSMENT_REVISION = '1';
const dayLabel = (time: number) => new Date(time).toISOString().slice(0, 10);

/** One index per input revision; no renderer or wall-clock dependency in calculations. */
export function createHullAssessments(context: HullAnalysisContext, nodes: ReadonlyMap<string, any>) {
  const config = context.config;
  const availableFields = new Set(context.nodeFields || []);
  context.nodes.forEach(node => Object.keys(node).forEach(field => availableFields.add(field)));
  const parsed = new Map<string, ParsedHullDate | null>();
  const date = (id: string) => {
    if (!parsed.has(id)) parsed.set(id, parseExactHullDate(nodes.get(id)?.[config.dateField]));
    return parsed.get(id);
  };
  let mapping: ReturnType<typeof hullEntityMapping>;
  let firstDates: Map<string, number>;
  const recordsByEntity = new Map<string, string[]>();
  const indexDates = () => {
    if (firstDates) return;
    mapping = hullEntityMapping([...nodes.keys()], nodes, config);
    firstDates = new Map();
    mapping.identities.forEach((entity, id) => {
      if (!recordsByEntity.has(entity)) recordsByEntity.set(entity, []);
      recordsByEntity.get(entity).push(id);
      const value = date(id);
      if (value && (!firstDates.has(entity) || value.time < firstDates.get(entity))) firstDates.set(entity, value.time);
    });
  };
  const growth = (group: AnalyticalHullGroup): HullMetric => {
    const definition = 'Distinct included ' + config.unit + ' whose first known exact date across all loaded records falls in the saved UTC window. '
      + 'Each entity counts once. Earlier observations outside the current filters still establish its first known date.';
    if (!config.dateField || !config.referenceDate)
      return unavailableHullMetric(config.unit, definition, 'Choose a date field and an explicit growth reference date.');
    if (!availableFields.has(config.dateField)) return unavailableHullMetric(config.unit, definition, 'The configured date field is not loaded.');
    const reference = parseExactHullDate(config.referenceDate);
    if (!reference || !Number.isInteger(config.lookbackDays) || config.lookbackDays < 1 || config.lookbackDays > 36500)
      return unavailableHullMetric(config.unit, definition, 'Choose a valid reference date and whole-calendar-day lookback.');
    indexDates();
    const members = group.includedIds.filter(id => nodes.has(id));
    const entities = new Set(members.map(id => mapping.identities.get(id)).filter(id => id !== undefined));
    const mappedRecords = members.filter(id => mapping.identities.has(id));
    const dated = [...entities].filter(id => firstDates.has(id));
    if (!entities.size || !dated.length) return { ...unavailableHullMetric(config.unit, definition,
      !entities.size ? 'No included records have a verified entity mapping.' : 'No included entities have a recognized exact date in the loaded data.'),
      eligible: entities.size, assessed: dated.length, populationUnit: config.unit };
    const calendar = new Date(reference.time); calendar.setUTCHours(0, 0, 0, 0);
    const end = calendar.getTime() + DAY, start = end - config.lookbackDays * DAY, previousStart = start - config.lookbackDays * DAY;
    const current = dated.filter(id => firstDates.get(id) >= start && firstDates.get(id) < end);
    const previous = dated.filter(id => firstDates.get(id) >= previousStart && firstDates.get(id) < start);
    const currentSet = new Set(current), previousSet = new Set(previous);
    const originalIds = (set: Set<string>) => members.filter(id => set.has(mapping.identities.get(id)));
    const relatedRecords = [...entities].flatMap(entity => recordsByEntity.get(entity) || []);
    const missing = relatedRecords.filter(id => hullMissing(nodes.get(id)?.[config.dateField])).length;
    const uninterpreted = relatedRecords.filter(id => !hullMissing(nodes.get(id)?.[config.dateField]) && !date(id)).length;
    const assumedUtc = relatedRecords.filter(id => date(id)?.assumedUtc).length;
    const change = current.length - previous.length;
    const changePercent = previous.length ? change / previous.length * 100 : null;
    return {
      status: dated.length === entities.size && mappedRecords.length === members.length && !missing && !uninterpreted && !assumedUtc ? 'available' : 'partial',
      value: current.length, unit: config.unit, definition,
      eligible: entities.size, assessed: dated.length, populationUnit: config.unit,
      affectedIds: originalIds(currentSet),
      reason: dayLabel(start) + '–' + dayLabel(end - 1) + ': ' + current.length + '; preceding window: ' + previous.length
        + '. Change: ' + (change > 0 ? '+' : '') + change + (changePercent === null ? '; percent change unavailable because the prior count is zero.'
          : ' (' + Number(changePercent.toFixed(2)) + '%).')
        + ' ' + dated.length + '/' + entities.size + ' entities dated; ' + (members.length - mappedRecords.length) + ' included records unmapped. '
        + missing + ' missing and ' + uninterpreted + ' uninterpreted date observations; ' + assumedUtc + ' timestamps use assumed UTC. '
        + 'First known dates can move earlier when older observations are loaded; this is not a count of newly observed records.',
      breakdown: [
        { label: 'Previous window', value: previous.length, unit: config.unit,
          detail: dayLabel(previousStart) + '–' + dayLabel(start - 1), affectedIds: originalIds(previousSet) },
        { label: 'Current window', value: current.length, unit: config.unit,
          detail: dayLabel(start) + '–' + dayLabel(end - 1), affectedIds: originalIds(currentSet) },
      ],
      parameters: { policy: 'first-known-loaded-date-v1', dateField: config.dateField, referenceDate: dayLabel(calendar.getTime()),
        lookbackDays: config.lookbackDays, currentStart: new Date(start).toISOString(), endExclusive: new Date(end).toISOString(),
        previousStart: new Date(previousStart).toISOString(), current: current.length, previous: previous.length, change, changePercent,
        datedEntities: dated.length, eligibleEntities: entities.size, unmappedRecords: members.length - mappedRecords.length,
        missingDateRecords: missing, uninterpretedDateRecords: uninterpreted, assumedUtcRecords: assumedUtc },
    };
  };

  const baselineIds = new Set(context.baseline?.recordIds || []);
  const observed = (group: AnalyticalHullGroup): HullMetric => {
    const definition = 'Included original records whose exact IDs were absent from the selected saved baseline of all loaded records. '
      + 'Dates, group changes and filter changes do not turn previously known IDs into newly observed records.';
    if (!context.baseline) return unavailableHullMetric('original records', definition, config.baselineId
      ? 'The selected baseline is not available. Import it or choose another saved baseline.' : 'Capture or import a baseline, then select and apply it.');
    const members = group.includedIds.filter(id => nodes.has(id));
    const known = members.filter(id => baselineIds.has(id)), added = members.filter(id => !baselineIds.has(id));
    const foreign = !context.baseline.datasetId || context.baseline.datasetId !== context.datasetId;
    return { status: !members.length ? 'unavailable' : foreign ? 'partial' : 'available', value: members.length ? added.length : undefined,
      unit: 'original records', definition, assessed: members.length, eligible: members.length, populationUnit: 'included original records',
      affectedIds: added, reason: context.baseline.name + ' · captured ' + context.baseline.capturedAt + ' · ' + baselineIds.size + ' original IDs. '
        + (foreign ? 'Imported/different dataset: assumes original IDs identify the same records across datasets. ' : '')
        + (members.length ? known.length + ' known; ' + added.length + ' newly observed in this included group.' : 'No included original records.'),
      breakdown: members.length ? [
        { label: 'Known at baseline', value: known.length, unit: 'original records', detail: context.baseline.name, affectedIds: known },
        { label: 'New since baseline', value: added.length, unit: 'original records', detail: context.baseline.name, affectedIds: added },
      ] : [],
      parameters: { policy: 'original-id-baseline-v1', baselineId: context.baseline.id, baselineName: context.baseline.name,
        capturedAt: context.baseline.capturedAt, baselineRecordCount: baselineIds.size, sourceDatasetId: context.baseline.datasetId,
        currentDatasetId: context.datasetId, originalIdsMustBeStable: true },
    };
  };

  const quality = (group: AnalyticalHullGroup, summary: HullSummary): HullMetric => {
    const members = group.includedIds.filter(id => nodes.has(id));
    const checks: HullAssessmentRow[] = [];
    const skip = (label: string, reason: string) => checks.push({ label, value: null, status: 'not-assessed', detail: reason });
    const recordCheck = (label: string, affectedIds: string[], population: string[], detail: string) => checks.push({ label,
      value: population.length ? affectedIds.length : null, status: population.length ? 'available' : 'unavailable',
      unit: 'original records', eligible: population.length, assessed: population.length, affectedIds,
      detail: population.length ? detail : 'No eligible records.' });
    if (config.dateField && availableFields.has(config.dateField)) {
      recordCheck('Missing dates', members.filter(id => hullMissing(nodes.get(id)?.[config.dateField])), members, 'Field: ' + config.dateField + '.');
      recordCheck('Uninterpreted dates', members.filter(id => !hullMissing(nodes.get(id)?.[config.dateField]) && !date(id)), members,
        'Partial, invalid or unsupported date values; no exact-date interpretation was invented.');
      recordCheck('Timestamps using assumed UTC', members.filter(id => date(id)?.assumedUtc), members,
        'These timestamps had no supplied timezone and use the documented automatic UTC interpretation.');
    } else skip('Date checks', config.dateField ? 'The configured date field is not loaded.' : 'Choose the date field to assess.');
    if (config.locationField && availableFields.has(config.locationField)) recordCheck('Missing locations', members.filter(id => {
      const raw = nodes.get(id)?.[config.locationField];
      return (Array.isArray(raw) ? raw : [raw]).every(value => typeof value === 'object' || hullMissing(value));
    }), members, 'Field: ' + config.locationField + '. Location accuracy is not established by this check.');
    else skip('Location completeness', config.locationField ? 'The configured location field is not loaded.' : 'Choose the geographic field to assess.');
    if (config.missingFields.length) {
      for (const row of summary.metrics.missingness.value || []) {
        if (!availableFields.has(row.field)) { skip('Missing ' + row.field, 'This field is not loaded.'); continue; }
        checks.push({ label: 'Missing ' + row.field, value: row.eligible ? row.missing : null,
        status: row.eligible ? 'available' : 'unavailable', eligible: row.eligible, assessed: row.eligible, unit: 'original records',
        affectedIds: row.affectedIds, detail: 'Uses the configured field eligibility and missing tokens; zero and false are valid.' });
      }
    } else skip('Field completeness', 'Choose fields in Missingness.');
    const pairs = summary.metrics.knownDistance;
    if (config.distanceMetric && pairs.eligible) {
      checks.push({ label: 'Unassessed distance pairs', value: pairs.eligible - pairs.assessed, unit: 'pairs', status: 'available',
        eligible: pairs.eligible, assessed: pairs.eligible,
        detail: pairs.assessed + '/' + pairs.eligible + ' possible pairs have usable comparable values. Unobserved pairs are unknown, not zero.' });
      const input = pairs.parameters?.quality;
      checks.push({ label: 'Conflicting or invalid distance inputs', value: (input?.conflictingPairs || 0) + (input?.invalidAnnotations || 0) + (input?.invalidValues || 0),
        status: 'available', unit: 'input findings', affectedIds: input?.affectedIds || [],
        detail: (input?.conflictingPairs || 0) + ' conflicting pairs; ' + (input?.invalidAnnotations || 0)
          + ' inconsistent metric annotations; ' + (input?.invalidValues || 0) + ' invalid numeric values. Excluded from distance results.' });
    } else skip('Genetic distance checks', config.distanceMetric ? 'Fewer than two distance-eligible records.' : 'Choose a genetic distance metric and field.');
    const qc = { ...defaultHullConfig().quality, ...config.quality };
    const eligible = members.filter(id => !qc.sequenceKinds.length || qc.sequenceKinds.includes(String(nodes.get(id)?.[config.kindField])));
    if (qc.sequenceField && availableFields.has(qc.sequenceField)) {
      const sequences = new Map<string, string>(), invalid: string[] = [], missing: string[] = [];
      eligible.forEach(id => {
        const raw = nodes.get(id)?.[qc.sequenceField];
        if (hullMissing(raw)) { missing.push(id); return; }
        if (typeof raw !== 'string' || !/^[ACGTURYSWKMBDHVN.\-?\s]+$/i.test(raw)) { invalid.push(id); return; }
        const sequence = raw.replace(/\s/g, '').toUpperCase();
        if (!sequence.length) missing.push(id); else sequences.set(id, sequence);
      });
      recordCheck('Missing sequences', missing, eligible, 'Field: ' + qc.sequenceField + '; uses configured sequence-record eligibility.');
      recordCheck('Unsupported sequence symbols', invalid, eligible, 'Accepts IUPAC DNA/RNA symbols and gap/uncalled symbols (-, ., ?).');
      const valid = [...sequences.keys()];
      if (qc.minimumSequenceLength > 0) recordCheck('Sequences below minimum length', valid.filter(id => sequences.get(id).replace(/[-.?]/g, '').length < qc.minimumSequenceLength), valid,
        'Minimum: ' + qc.minimumSequenceLength + ' bases; gaps and uncalled symbols do not count toward length.');
      else skip('Sequence minimum length', 'No minimum length has been configured.');
      if (qc.maximumAmbiguityPercent !== null) recordCheck('Sequences above ambiguity limit', valid.filter(id => {
        const sequence = sequences.get(id), ambiguous = sequence.replace(/[ACGTU]/g, '').length;
        return 100 * ambiguous / sequence.length > qc.maximumAmbiguityPercent;
      }), valid, 'Maximum: ' + qc.maximumAmbiguityPercent + '% ambiguous, gap or uncalled symbols; a strict greater-than comparison.');
      else skip('Sequence ambiguity limit', 'No ambiguity cutoff has been configured.');
    } else skip('Sequence checks', qc.sequenceField ? 'The configured sequence field is not loaded.'
      : 'Choose a sequence field and any applicable record types. No sequence-quality claim is made without those inputs.');
    const assessed = checks.filter(check => check.value !== null), findings = assessed.filter(check => check.value > 0);
    const memberSet = new Set(members);
    const affected = [...new Set(findings.flatMap(check => check.affectedIds || []))].filter(id => memberSet.has(id));
    return {
      status: !members.length ? 'unavailable' : !assessed.length ? 'not-assessed' : assessed.length === checks.length ? 'available' : 'partial',
      value: assessed.length ? findings.length : undefined, unit: 'checks with findings', definition: 'Built-in completeness and input-quality checks on loaded fields. '
        + 'Each row states its own population. These checks do not establish laboratory quality, geographic accuracy or investigation completeness.',
      assessed: assessed.length, eligible: checks.length, populationUnit: 'checks', breakdown: checks,
      affectedIds: affected.length ? affected : undefined,
      reason: !members.length ? 'No included original records.' : assessed.length + '/' + checks.length + ' checks assessed; '
        + findings.length + ' with findings. See the QC table for unassessed checks and affected populations.',
      parameters: { policy: 'loaded-data-quality-v1', sequence: qc },
    };
  };
  return (group: AnalyticalHullGroup, summary: HullSummary): Record<string, HullMetric> => {
    const result = { growthDated: growth(group), growthObserved: observed(group), qc: quality(group, summary) };
    Object.values(result).forEach(metric => metric.provenance = { providerId: 'microbetrace-built-in-assessments', providerRevision: BUILT_IN_ASSESSMENT_REVISION, inputRevision: context.revision });
    return result;
  };
}
