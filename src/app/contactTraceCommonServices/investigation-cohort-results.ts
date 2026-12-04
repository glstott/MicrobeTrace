import {
  InvestigationCalculation, InvestigationCalculationSummary, InvestigationOperation, InvestigationWorkspace,
  canonicalInvestigationJson, investigationOutputSummary, investigationChecksum, investigationNodeId, investigationEdgeId, investigationEndpointId,
} from './investigation-state';

type Result = InvestigationCalculation | InvestigationCalculationSummary;
/** Current view results can also be retained cohort results; count each run once. */
export function investigationResults<T extends Result>(state: { calculations: Partial<Record<InvestigationOperation, T>>; cohortResults?: T[] }): T[] {
  return [...new Map([...Object.values(state.calculations), ...(state.cohortResults || [])]
    .filter(Boolean).map((run: T) => [run.id, run])).values()];
}

export async function summarizeCohortResults(runs: InvestigationCalculation[]): Promise<InvestigationCalculationSummary[]> {
  return Promise.all(runs.map(async run => {
    const { inputs, output, ...metadata } = run;
    return { ...metadata, outputChecksum: await investigationChecksum(output), outputSummary: investigationOutputSummary(run.operation, output) };
  }));
}

export function validateCohortResults(state: Pick<InvestigationWorkspace, 'calculationCohorts' | 'cohortResults' | 'calculations'>,
  operations: Set<string>, availableCohorts?: Set<string>): void {
  if (state.calculationCohorts !== undefined && (!state.calculationCohorts || typeof state.calculationCohorts !== 'object'
    || Array.isArray(state.calculationCohorts) || Object.entries(state.calculationCohorts).some(([operation, id]) =>
      !operations.has(operation) || typeof id !== 'string' || !id || (availableCohorts && !availableCohorts.has(id))))) {
    throw new Error('A calculation refers to an unavailable cohort.');
  }
  if (state.cohortResults === undefined) return;
  if (!Array.isArray(state.cohortResults)) throw new Error('The saved cohort results are invalid.');
  const keys = new Set<string>(), ids = new Set<string>();
  for (const run of state.cohortResults) {
    const key = JSON.stringify([run?.operation, run?.cohortIds]);
    if (!run || !operations.has(run.operation) || run.scope !== 'cohort' || !Array.isArray(run.cohortIds)
      || run.cohortIds.length !== 1 || typeof run.cohortIds[0] !== 'string' || !run.cohortIds[0]
      || run.parameters?.__scopeOptions?.cohortId !== run.cohortIds[0] || keys.has(key) || !run.id || ids.has(run.id)
      || (run.cohortNames !== undefined && (!Array.isArray(run.cohortNames) || run.cohortNames.length !== 1 || typeof run.cohortNames[0] !== 'string'))) {
      throw new Error('A saved independent cohort result is invalid.');
    }
    const active = state.calculations[run.operation];
    if (!Array.isArray(run.inputs?.nodes) || !Array.isArray(run.inputs?.links)
      || !Array.isArray(run.nodeIds) || !Array.isArray(run.edgeIds)
      || canonicalInvestigationJson(run.nodeIds) !== canonicalInvestigationJson(run.inputs.nodes.map(investigationNodeId))
      || canonicalInvestigationJson(run.edgeIds) !== canonicalInvestigationJson(run.inputs.links.map(investigationEdgeId))) {
      throw new Error('A cohort result has invalid recorded input references.');
    }
    const nodes = new Set(run.nodeIds), edges = new Set(run.edgeIds);
    if (nodes.has('') || nodes.size !== run.nodeIds.length || edges.has('') || edges.size !== run.edgeIds.length
      || run.inputs.links.some(link => !nodes.has(investigationEndpointId(link.source)) || !nodes.has(investigationEndpointId(link.target)))) {
      throw new Error('A cohort result has invalid recorded input references.');
    }
    if (Object.values(state.calculations).some(item => item?.id === run.id && item.operation !== run.operation)) {
      throw new Error('A cohort result reuses another calculation ID.');
    }
    if (active?.id === run.id && canonicalInvestigationJson(active) !== canonicalInvestigationJson(run)) {
      throw new Error('The active calculation does not match its retained cohort result.');
    }
    keys.add(key); ids.add(run.id);
  }
}

/** Plain, comparable saved values. Never calculates or substitutes current analytical results. */
export function cohortResultMetrics(run: InvestigationCalculation): Array<[string, string]> {
  const value = run.output?.value ?? run.output;
  const rows: Array<[string, string]> = [];
  const add = (label: string, item: unknown) => {
    if (typeof item === 'number') rows.push([label, Number.isFinite(item) ? String(Number(item.toPrecision(6))) : 'Not available']);
    else if (typeof item === 'string' || typeof item === 'boolean') rows.push([label, String(item)]);
  };
  if (run.operation === 'network-statistics') {
    const summary = value?.summary || {};
    for (const [key, label] of [['nodeCount','Nodes'],['linkCount','Relationships'],['componentCount','Components'],
      ['clusterCount','Clusters'],['singletonCount','Singletons'],['density','Density'],['averageDegree','Mean degree'],
      ['averagePathLength','Mean path length'],['diameter','Diameter']]) add(label, summary[key]);
    if (summary.approximatePathMetrics !== undefined) add('Path metrics approximate', summary.approximatePathMetrics);
  } else if (run.operation === 'threshold-analysis' && Array.isArray(value?.thresholds)) {
    add('Sweep points', value.thresholds.length); add('Saved recommended threshold', value.thresholds[value.recommendedIndex]);
  } else if (typeof value === 'string' || typeof value === 'number') add('Result', value);
  else if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) add(key, item);
  }
  const summary = investigationOutputSummary(run.operation, run.output);
  if (!rows.length) for (const [key, count] of Object.entries(summary.counts)) add(key, count);
  if (summary.completedReplicates !== undefined) add('Completed bootstrap replicates', summary.completedReplicates);
  return rows;
}
