import { InvestigationSessionService } from './investigation-session.service';
import { InvestigationCalculationService } from './investigation-calculation.service';
import { InvestigationFigureService } from './investigation-figure.service';
import { createInvestigationWorkspace, investigationCopy, resolveInvestigationInputs } from './investigation-state';
import { cohortResultMetrics, investigationResults } from './investigation-cohort-results';
import { computeNetworkStatistics } from './network-statistics';
import { buildInvestigationReportModel, investigationPdfModel } from './investigation-report-model';

describe('Independent cohort calculations', () => {
  let session: any, snapshots: InvestigationSessionService, calculations: InvestigationCalculationService;
  beforeEach(() => {
    snapshots = new InvestigationSessionService(); calculations = new InvestigationCalculationService(snapshots);
    const investigation = createInvestigationWorkspace();
    investigation.cohorts = [{ id: 'north', name: 'North <review>', nodeIds: ['A', 'B'] },
      { id: 'south', name: 'South', nodeIds: ['B', 'C', 'D'] }];
    investigation.selectedCohortIds = ['north', 'south'];
    investigation.scopes = { 'network-statistics': 'cohort', consensus: 'cohort', 'distance-matrix': 'cohort' };
    investigation.calculationCohorts = { 'network-statistics': 'north' };
    session = { data: { nodes: ['A', 'B', 'C', 'D'].map((id, index) => ({ _id: id, index, visible: id === 'A', selected: id === 'A', seq: id === 'D' ? '' : 'ACGT' })),
      links: [{ id: 'AB', source: 'A', target: 'B', origin: ['Contacts'], visible: false },
        { id: 'BC', source: 'B', target: 'C', origin: ['Contacts'], visible: false },
        { id: 'CD', source: 'C', target: 'D', origin: ['Contacts'], visible: false }] },
      style: { widgets: { 'link-threshold': 3 } }, files: [], state: {}, meta: {}, network: {}, investigation };
  });
  const statistics = async (input: any) => computeNetworkStatistics({ nodes: input.nodes, links: input.links });
  async function both() {
    await calculations.run(session, 'network-statistics', statistics);
    session.investigation.calculationCohorts['network-statistics'] = 'south';
    await calculations.run(session, 'network-statistics', statistics);
    return session.investigation.cohortResults;
  }
  it('resolves named targets per operation without changing union selection, hidden members or sequence eligibility', () => {
    const before = JSON.stringify(session), state = session.investigation;
    expect(calculations.resolve(session, 'network-statistics').nodes.map(node => node._id)).toEqual(['A', 'B']);
    expect(calculations.resolve(session, 'consensus', { sequence: true }).nodes.map(node => node._id)).toEqual(['A', 'B', 'C']);
    expect(resolveInvestigationInputs(session, state, 'consensus', { cohortId: 'south', sequence: true }).nodes.map(node => node._id)).toEqual(['B', 'C']);
    expect(JSON.stringify(session)).toBe(before);
    state.calculationCohorts.consensus = 'missing';
    expect(() => calculations.resolve(session, 'consensus')).toThrowError(/unavailable/);
    state.cohorts[0].nodeIds = [];
    expect(() => calculations.resolve(session, 'network-statistics')).toThrowError(/no eligible/);
  });
  it('retains different completed outputs and independently evaluates staleness when cohorts or the active scope change', async () => {
    const runs = await both(), first = runs[0], firstOutput = JSON.stringify(first.output);
    expect(runs.map(run => run.output.summary.nodeCount)).toEqual([2, 3]);
    expect(runs.map(run => run.output.summary.linkCount)).toEqual([1, 2]);
    session.investigation.selectedCohortIds = []; session.investigation.scopes['network-statistics'] = 'visible';
    calculations.refreshStatus(session);
    expect(runs.map(run => run.status)).toEqual(['completed', 'completed']);
    session.investigation.cohorts[0].nodeIds = ['A']; calculations.refreshStatus(session);
    expect(runs.map(run => run.status)).toEqual(['stale', 'completed']);
    expect(first.staleReasons).toContain('Eligible cohort membership changed.');
    expect(JSON.stringify(first.output)).toBe(firstOutput);
    expect(investigationResults(session.investigation).length).toBe(2);
  });
  it('keeps other cohorts and previous results on failure, skipped work, cancellation and a successful replacement', async () => {
    await both(); const before = investigationCopy(session.investigation.cohortResults);
    session.investigation.calculationCohorts['network-statistics'] = 'north';
    await expectAsync(calculations.run(session, 'network-statistics', async () => { throw new Error('Worker failed'); })).toBeRejected();
    await calculations.run(session, 'network-statistics', async () => ({ skipped: 'No replacement' }));
    expect(session.investigation.cohortResults).toEqual(before);
    let finish: (value: any) => void;
    const pending = calculations.run(session, 'network-statistics', () => new Promise(resolve => finish = resolve));
    session.investigation.calculationCohorts['network-statistics'] = 'south'; finish({ late: true });
    await expectAsync(pending).toBeRejectedWithError(/inputs changed/);
    expect(session.investigation.cohortResults).toEqual(before);
    session.investigation.calculationCohorts['network-statistics'] = 'north';
    await calculations.run(session, 'network-statistics', statistics);
    expect(session.investigation.cohortResults.length).toBe(2);
    expect(session.investigation.cohortResults.find(run => run.cohortIds[0] === 'south')).toEqual(before[1]);
    expect(session.investigation.cohortResults.find(run => run.cohortIds[0] === 'north').id).not.toBe(before[0].id);
  });
  it('keys cached results by the independently resolved cohort and restores the corresponding active record', async () => {
    const state = session.investigation; state.calculationCohorts['distance-matrix'] = 'north';
    await calculations.run(session, 'distance-matrix', async input => ({ value: { labels: input.nodes.map(node => node._id), dm: [] } }), undefined, { unpruned: true });
    state.calculationCohorts['distance-matrix'] = 'south';
    expect(calculations.savedOutput(session, 'distance-matrix', { unpruned: true })).toBeUndefined();
    await calculations.run(session, 'distance-matrix', async input => ({ value: { labels: input.nodes.map(node => node._id), dm: [] } }), undefined, { unpruned: true });
    state.calculationCohorts['distance-matrix'] = 'north';
    expect(calculations.savedOutput(session, 'distance-matrix', { unpruned: true }).value.labels).toEqual(['A', 'B']);
    expect(state.calculations['distance-matrix'].cohortIds).toEqual(['north']);
    expect(state.cohortResults.length).toBe(2);
    state.scopes['distance-matrix'] = 'full';
    expect(calculations.savedOutput(session, 'distance-matrix', { unpruned: true })).toBeUndefined();
    expect(state.cohortResults.every(run => run.status === 'completed')).toBeTrue();
  });
  it('round-trips all independent results, targets, exact inputs and manifest summaries without changing the live investigation', async () => {
    await both(); const before = JSON.stringify(session);
    const saved = await snapshots.capture({ session, tabs: [] });
    expect(JSON.stringify(session)).toBe(before);
    expect(saved.provenance.investigation.cohortResults.length).toBe(2);
    expect(saved.provenance.investigation.cohortResults.every(run => !!run.outputChecksum && !('output' in run))).toBeTrue();
    const restored = await snapshots.prepare(saved);
    expect(restored.session.investigation.cohortResults).toEqual(session.investigation.cohortResults);
    expect(restored.session.investigation.calculationCohorts).toEqual(session.investigation.calculationCohorts);
    expect(restored.session.investigation.calculations).toEqual(session.investigation.calculations);
  });
  it('rejects invalid target references, duplicate results, changed inputs and changed manifest outputs', async () => {
    await both(); const saved = await snapshots.capture({ session, tabs: [] }), before = JSON.stringify(session);
    const target = investigationCopy(saved); target.investigation.calculationCohorts.consensus = 'missing';
    await expectAsync(snapshots.prepare(target)).toBeRejectedWithError(/unavailable cohort/);
    const duplicate = investigationCopy(saved); duplicate.investigation.cohortResults.push(duplicate.investigation.cohortResults[0]);
    await expectAsync(snapshots.prepare(duplicate)).toBeRejectedWithError(/cohort result/);
    const references = investigationCopy(saved); references.investigation.cohortResults[0].inputs.links[0].target = 'missing';
    await expectAsync(snapshots.prepare(references)).toBeRejectedWithError(/input references/);
    const inputs = investigationCopy(saved); inputs.investigation.cohortResults[0].inputs.nodes[0].seq = 'TTTT';
    await expectAsync(snapshots.prepare(inputs)).toBeRejectedWithError(/checksum/);
    const output = investigationCopy(saved); output.investigation.cohortResults[0].output.summary.nodeCount = 999;
    await expectAsync(snapshots.prepare(output)).toBeRejectedWithError(/manifest/);
    expect(JSON.stringify(session)).toBe(before);
  });
  it('retains a deleted cohort as stale history and preserves its recorded name and inputs', async () => {
    await both(); session.investigation.cohorts.splice(0, 1); session.investigation.selectedCohortIds = ['south'];
    calculations.refreshStatus(session);
    expect(session.investigation.cohortResults[0].status).toBe('stale');
    expect(session.investigation.cohortResults[0].cohortNames).toEqual(['North <review>']);
    const saved = await snapshots.capture({ session, tabs: [] });
    expect((await snapshots.prepare(saved)).investigation.cohortResults[0].nodeIds).toEqual(['A', 'B']);
  });
  it('includes accessible side-by-side saved values and audit records in the shared HTML/PDF content', async () => {
    await both(); const snapshot = await snapshots.capture({ session, tabs: [] });
    const html = snapshots.readableRecord(snapshot.provenance, [], snapshot.investigation), doc = new DOMParser().parseFromString(html, 'text/html');
    const comparison = doc.querySelector('[data-cohort-operation="network-statistics"]');
    expect(comparison.querySelectorAll('thead th').length).toBe(3);
    expect(comparison.textContent).toContain('North <review>'); expect(comparison.textContent).toContain('South');
    const row = Array.from(comparison.querySelectorAll('tbody tr')).find(row => row.querySelector('th').textContent === 'Input nodes');
    expect(Array.from(row.querySelectorAll('td')).map(cell => cell.textContent)).toEqual(['2', '3']);
    expect(html).toContain('North &lt;review&gt;'); expect(doc.querySelector('review')).toBeNull();
    const model = investigationPdfModel(buildInvestigationReportModel(snapshot.provenance, [], snapshot.investigation));
    expect(JSON.stringify(model)).toContain('cohort comparison');
    for (const run of session.investigation.cohortResults) expect(html).toContain(run.inputChecksum);
  });
  it('freezes every cohort result with exported images and verifies the resulting supporting-record archive', async () => {
    await both(); const common: any = { session, investigationSessions: snapshots, investigationCalculations: calculations };
    const figures = new InvestigationFigureService(common);
    await figures.begin('2D Network').record(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="32" height="20"><rect width="32" height="20"/></svg>'], { type: 'image/svg+xml' }), 'cohort-comparison.svg');
    const figure = session.investigation.figures[0], evidence = session.investigation.figureEvidence[figure.evidenceId];
    expect(figure.context.calculationIds.length).toBe(2);
    expect(evidence.cohortResults).toEqual(session.investigation.cohortResults);
    session.investigation.cohortResults[0].output.summary.nodeCount = 999;
    expect(evidence.cohortResults[0].output.summary.nodeCount).toBe(2);
    // Restore the changed live value; the independent historical archive stays untouched.
    session.investigation.cohortResults[0].output.summary.nodeCount = 2;
    const saved = await snapshots.capture({ session, tabs: [] });
    expect((await snapshots.prepare(saved)).investigation.figures[0].context.calculationIds).toEqual(figure.context.calculationIds);
    expect(saved.provenance.investigation.figureEvidence[figure.evidenceId].cohortResults.length).toBe(2);
  });
  it('leaves older version-five snapshots without new cohort fields unchanged and does not infer missing results', async () => {
    delete session.investigation.calculationCohorts;
    const snapshot = await snapshots.capture({ session, tabs: [] });
    expect(snapshot.investigation.cohortResults).toBeUndefined(); expect(snapshot.investigation.calculationCohorts).toBeUndefined();
    const restored = await snapshots.prepare(snapshot);
    expect(restored.session.investigation.cohortResults).toBeUndefined();
    expect(restored.session.investigation.calculationCohorts).toBeUndefined();
    expect(cohortResultMetrics({ operation: 'consensus', output: { value: 'ACGT' } } as any)).toEqual([['Result', 'ACGT']]);
  });
});
