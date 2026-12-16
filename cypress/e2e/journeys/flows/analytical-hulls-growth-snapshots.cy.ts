/// <reference types="cypress" />
import * as Papa from 'papaparse';
import { hullField, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { prepareDownload } from '../../../support/download-helpers';

const panel = '[data-testid="hull-history-comparisons"]';
const display = (mode: 'tables' | 'visualizations') => cy.get('[data-testid="hull-results-' + mode + '"]').click();
const picker = (label: string) => cy.get(panel).contains('label', new RegExp('^' + label)).find('select');
const growth = (name: string) => cy.get(panel).find('article[aria-label="First-observation growth · ' + name + '"]');
const selected = (ids: string[]) => cy.window().should((win: any) =>
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(ids));
const capture = (name: string) => {
  cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type(name);
  cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
  cy.get(panel).should('contain.text', 'Saved “' + name + '”');
};
const importSnapshot = (value: any) => cy.get(panel).find('input[type="file"]').selectFile({
  contents: Cypress.Buffer.from(JSON.stringify(value)), fileName: 'snapshot.json', mimeType: 'application/json',
}, { force: true });
const periodValues = (name: string, values: string[]) => growth(name).find('tbody tr').should(rows =>
  expect([...rows].map(row => row.querySelector('td')?.textContent.trim())).to.deep.equal(values));
const savedHistory = (win: any) => win.commonService.session.state.analyticalGroupSnapshots;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const pauseNextSummary = () => {
  const pending = { release: undefined as (() => void) | undefined, restore: undefined as (() => void) | undefined };
  cy.window().then((win: any) => {
    const hulls = win.commonService.visuals.microbeTrace.hulls, original = hulls.resolvedSummary.bind(hulls);
    const stub = cy.stub(hulls, 'resolvedSummary').callsFake(original);
    // Freeze a real summary before the interruption; later groups and retries use the real provider.
    stub.onFirstCall().callsFake((id: string) => original(id).then((summary: any) => new win.Promise((resolve: (summary: any) => void) => {
      pending.release = () => resolve(summary);
    })));
    pending.restore = () => stub.restore();
  });
  return pending;
};
const beginPausedCapture = (name: string, pending: ReturnType<typeof pauseNextSummary>) => {
  cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type(name);
  cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
  cy.wrap(null).should(() => expect(pending.release, 'snapshot summary is waiting').to.be.a('function'));
  cy.get(panel).contains('button', /^Working…$/).should('be.disabled');
  cy.get(panel).contains('label', /^Snapshot name/).find('input').should('be.disabled');
  cy.get(panel).find('input[type="file"]').should('be.disabled');
  cy.get(panel).contains('button', /^Cancel capture$/).should('be.visible');
};
const releaseSummary = (pending: ReturnType<typeof pauseNextSummary>) => cy.then(() => {
  pending.restore!(); pending.release!();
});
const captureReady = () => {
  cy.get(panel).contains('button', /^Save comparison snapshot$/).should('not.be.disabled');
  cy.get(panel).contains('label', /^Snapshot name/).find('input').should('not.be.disabled');
  cy.get(panel).find('input[type="file"]').should('not.be.disabled');
  cy.get(panel).contains('button', /^Cancel capture$/).should('not.be.visible');
};

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups growth and saved snapshots — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
        const dates: Record<string, string> = { A: '2026-01-01', B: '2026-01-15', C: '2026-02-01', D: '2026-04-01' };
        common.session.data.nodes.forEach((node: any) => { const id = node._id ?? node.id; node.Date = dates[id]; node.Measure = ({ A: 0, B: 10, C: 20, D: 30 } as any)[id]; });
        if (!common.session.data.nodeFields.includes('Measure')) common.session.data.nodeFields.push('Measure');
        Object.assign(hulls.state.config, { dateField: 'Date', referenceDate: '2026-03-31', locationField: 'Location', unit: 'records' });
        const definitions: [string, string[]][] = [['Left', ['A', 'B']], ['Right', ['B', 'C']], ['Future', ['D']]];
        const ids = definitions.map(([name, members]) => hulls.localCohortGroupId(hulls.createLocalCohort(name, members)));
        ids.forEach(id => hulls.toggleCompare(id)); hulls.configure();
        expect(hulls.state.compared).to.deep.equal(ids); expect(ids.every(id => hulls.byId.has(id))).to.equal(true);
        cy.wrap(ids, { log: false }).as('comparisonIds');
      });
      hullResults(); cy.get('#hull-results-scope').select('comparison');
      cy.get('#hull-comparison-analysis').select('trends'); display('tables');
      picker('Growth period').select('month');
      cy.get(panel).contains('label', /^Number of periods/).find('input').clear().type('4').blur();
    });

    it('compares calendar and relative periods, keeps future periods unavailable, exports full period data and selects records with 2D closed', () => {
      periodValues('Left', ['0', '2', '0', '0']); periodValues('Right', ['0', '1', '1', '0']);
      growth('Future').should('contain.text', 'No included entities have an exact first observation on or before the reference date');
      cy.get('#hull-comparison-values').select('percentages');
      growth('Left').contains('tbody tr', /^2026-01-01/).should('contain.text', '100%');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      growth('Left').find('button[aria-label="Select original records for 2026-01-01"]').click(); selected(['A', 'B']);
      picker('Period alignment').select('relative');
      periodValues('Left', ['2', '0', '0', 'Unavailable']);
      periodValues('Right', ['2', '0', '0', 'Unavailable']);
      growth('Right').should('contain.text', 'partial period').and('contain.text', 'not an observed zero');
      display('visualizations'); cy.get(panel).find('svg').should('have.length', 2);
      cy.get(panel).contains('label', /^Number of periods/).find('input').clear().type('24').blur();
      cy.get(panel).contains('button', /^Next periods$/).click();
      prepareDownload('analytical-groups-growth-trend.csv'); growth('Left').find('button[aria-label$="table as CSV"]').click();
      cy.get<string[]>('@comparisonIds').then(ids => cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-growth-trend.csv', 'utf8').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true, skipEmptyLines: true }).data;
        expect(rows).to.have.length(24); expect(rows[0]).to.include({ group_id: ids[0], period_id: '0', count: '2', total: '2', percentage: '100' });
        expect(rows[3].period_assessed).to.equal('no'); expect(rows[3].count).to.equal(''); expect(rows[3].result).to.equal('Unavailable');
        expect(JSON.parse(rows[0].original_ids)).to.deep.equal(['A', 'B']); expect(JSON.parse(rows[0].context).settings.periods).to.equal(24);
      }));
    });

    it('counts verified entities once using earlier observations outside filters and preserves weekly and monthly settings', () => {
      cy.window().then((win: any) => {
        const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
        hulls.state.config.unit = 'cases'; hulls.state.config.idFields.cases = 'Case ID';
        common.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'A').visible = false;
        hulls.configure();
      });
      picker('Period alignment').select('relative');
      periodValues('Left', ['1', '0', '0', 'Unavailable']); periodValues('Right', ['1', '1', '0', 'Unavailable']);
      growth('Right').contains('tbody tr', /^Month 1/).should('contain.text', '2026-01-01–2026-01-31');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      growth('Right').find('button[aria-label="Select original records for Month 1"]').click(); selected(['B']);
      picker('Growth period').select('week'); picker('Period alignment').select('calendar');
      growth('Right').find('tbody tr').first().should('contain.text', '2026-03-09');
      cy.get('.lm_tab[title="Analytical Groups"] .lm_close_tab').click(); openHullWorkspace('results');
      picker('Growth period').should('have.value', 'week'); picker('Period alignment').should('have.value', 'calendar');
      cy.get('#hull-comparison-analysis').should('have.value', 'trends');
    });

    it('cancels a pending snapshot promptly, ignores its late summary and permits a fresh capture in both results modes', () => {
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Preserved');
      (['tables', 'visualizations'] as const).forEach(mode => {
        display(mode);
        let before: any, choices: any;
        cy.window().then((win: any) => {
          before = copy(savedHistory(win)); choices = copy(win.commonService.session.state.analyticalGroupsView.history);
          win.commonService.visuals.microbeTrace.hulls.selectRecords(['D']);
        });
        const pending = pauseNextSummary(), name = 'Cancelled ' + mode;
        beginPausedCapture(name, pending);
        cy.get(panel).contains('button', /^Cancel capture$/).click();
        // Recovery must happen while the provider is still pending, not only after it finishes.
        cy.get(panel).find('[role="alert"]').should('contain.text', 'Snapshot capture cancelled'); captureReady();
        cy.get(panel).contains('label', /^Snapshot name/).find('input').should('have.value', name);
        cy.window().should((win: any) => {
          expect(savedHistory(win)).to.deep.equal(before);
          expect(win.commonService.session.state.analyticalGroupsView.history).to.deep.equal(choices);
        });
        releaseSummary(pending);
        cy.window().should((win: any) => expect(savedHistory(win)).to.deep.equal(before));
        capture('Retry after cancellation ' + mode);
        cy.window().should((win: any) => {
          const snapshots = savedHistory(win).snapshots;
          expect(snapshots.slice(0, -1)).to.deep.equal(before.snapshots);
          expect(snapshots.map((snapshot: any) => snapshot.name)).not.to.include(name);
          expect(snapshots).to.have.length(before.snapshots.length + 1);
          expect(win.commonService.session.state.analyticalGroupsView.history.beforeSnapshotId).to.equal(choices.afterSnapshotId);
        });
        selected(['D']);
      });
    });

    it('rejects a pending snapshot after applied configuration changes and retries with the new inputs in both results modes', () => {
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Preserved');
      (['tables', 'visualizations'] as const).forEach((mode, index) => {
        display(mode);
        let before: any, revision: string;
        cy.window().then((win: any) => { before = copy(savedHistory(win)); revision = win.commonService.visuals.microbeTrace.hulls.context.revision; });
        const pending = pauseNextSummary(), name = 'Superseded ' + mode, referenceDate = index ? '2026-03-29' : '2026-03-30';
        beginPausedCapture(name, pending);
        cy.window().then((win: any) => {
          // Leaving Results destroys and cancels the capture. Apply shared inputs in place
          // so this case instead exercises superseded-input detection in the mounted view.
          const hulls = win.commonService.visuals.microbeTrace.hulls;
          hulls.state.config.referenceDate = referenceDate; hulls.configure();
        });
        cy.window().should((win: any) => {
          const hulls = win.commonService.visuals.microbeTrace.hulls;
          expect(hulls.state.config.referenceDate).to.equal(referenceDate); expect(hulls.context.revision).not.to.equal(revision);
        });
        cy.get(panel).contains('button', /^Working…$/).should('be.disabled');
        releaseSummary(pending);
        cy.get(panel).find('[role="alert"]').should('contain.text', 'Analysis changed during capture'); captureReady();
        cy.window().should((win: any) => expect(savedHistory(win)).to.deep.equal(before));
        cy.get(panel).contains('label', /^Snapshot name/).find('input').should('have.value', name);
        capture('Retry after configuration change ' + mode);
        cy.window().should((win: any) => {
          const snapshots = savedHistory(win).snapshots;
          expect(snapshots).to.have.length(before.snapshots.length + 1);
          expect(snapshots.slice(0, -1)).to.deep.equal(before.snapshots);
          expect(snapshots[snapshots.length - 1].context.config.referenceDate).to.equal(referenceDate);
        });
      });
    });

    it('discards a pending capture during real session replacement without changing incoming history and permits retry in both results modes', () => {
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Preserved');
      (['tables', 'visualizations'] as const).forEach(mode => {
        display(mode);
        const path = Cypress.config('downloadsFolder') + '/pending-snapshot-session-' + renderer + '-' + mode + '-' + Date.now() + '.microbetrace';
        let outgoingState: any, before: any, incoming: any, preferences: any;
        cy.window().then((win: any) => {
          outgoingState = win.commonService.session.state; before = copy(savedHistory(win));
          const stash = copy<any>(win.commonService.visuals.microbeTrace.buildSessionStash());
          stash.session.state.analyticalGroupSnapshots.snapshots.forEach((snapshot: any, index: number) => snapshot.name = 'Incoming ' + mode + ' ' + index);
          incoming = copy(stash.session.state.analyticalGroupSnapshots); preferences = copy(stash.session.state.analyticalGroupsView);
          cy.writeFile(path, stash);
        });
        const pending = pauseNextSummary(); beginPausedCapture('Outgoing capture ' + mode, pending);
        cy.get('[data-testid="app-file-menu-button"]').click();
        cy.get('.mat-menu-panel:visible, .mat-mdc-menu-panel:visible').contains('button', /^Add Data$/).click();
        cy.get('FilesComponent').should('exist');
        cy.get('body').then(body => cy.get(body.find('#overlay:visible #fileDropRef').length ? '#fileDropRef' : '#data-files1').selectFile(path, { force: true }));
        cy.window().should((win: any) => expect(win.commonService.session.state).not.to.equal(outgoingState));
        waitForProcessingDialogToClear(); openHullWorkspace('results');
        cy.get('#hull-comparison-analysis').should('have.value', 'snapshots');
        cy.get('[data-testid="hull-results-' + mode + '"]').should('have.attr', 'aria-pressed', 'true');
        cy.get(panel).contains('button', /^Cancel capture$/).should('not.be.visible');
        releaseSummary(pending);
        cy.window().should((win: any) => {
          expect(savedHistory(win)).to.deep.equal(incoming);
          expect(outgoingState.analyticalGroupSnapshots).to.deep.equal(before);
          expect(win.commonService.session.state.analyticalGroupsView).to.deep.equal(preferences);
        });
        cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type('Retry in incoming ' + mode); captureReady();
        cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
        cy.get(panel).should('contain.text', 'Saved “Retry in incoming ' + mode + '”');
        cy.window().should((win: any) => {
          const snapshots = savedHistory(win).snapshots;
          expect(snapshots).to.have.length(incoming.snapshots.length + 1);
          expect(snapshots.slice(0, -1)).to.deep.equal(incoming.snapshots);
          expect(outgoingState.analyticalGroupSnapshots).to.deep.equal(before);
        });
      });
    });

    it('rejects omitted captured fields atomically and compares reordered historical configuration by value', () => {
      cy.get('#hull-comparison-analysis').select('snapshots'); hullField('hull-comparison-metadata-field', 'Measure');
      capture('Before');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        hulls.state.cohorts.find((cohort: any) => cohort.name === 'Left').nodeIds = ['A', 'B', 'C']; hulls.configure();
      });
      capture('After');
      cy.window().then((win: any) => {
        const snapshot = JSON.parse(JSON.stringify(win.commonService.session.state.analyticalGroupSnapshots.snapshots[1]));
        cy.wrap(JSON.parse(JSON.stringify(snapshot)), { log: false }).as('capturedAfter');
        snapshot.id = 'incomplete-fields'; delete snapshot.records[0].values.Measure;
        importSnapshot({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot });
      });
      cy.get(panel).find('[role="alert"]').should('contain.text', 'every captured field');
      cy.window().should((win: any) => expect(win.commonService.session.state.analyticalGroupSnapshots.snapshots).to.have.length(2));
      cy.get<any>('@capturedAfter').then(snapshot => {
        const reverseKeys = (value: any): any => Array.isArray(value) ? value.map(reverseKeys)
          : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reverseKeys(item)])) : value;
        const reordered = { ...snapshot, id: 'reordered-config', name: 'Reordered After',
          context: { ...snapshot.context, config: reverseKeys(snapshot.context.config), scope: reverseKeys(snapshot.context.scope) } };
        importSnapshot({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot: reordered });
      });
      cy.get(panel).should('contain.text', 'Imported “Reordered After”'); picker('After snapshot').select('reordered-config');
      cy.get(panel).find('table[aria-label="Historical summary changes"]').contains('tbody tr', /^Included size/).find('td').then(cells =>
        expect([...cells].slice(0, 3).map(cell => cell.textContent.trim())).to.deep.equal(['2', '3', '+1']));
      cy.get(panel).should('not.contain.text', 'Analytical configuration changed').and('not.contain.text', 'Included population or filters changed');
    });

    it('preserves the latest group through captures and exports accurate growth and historical SVG scope captions', () => {
      display('visualizations'); prepareDownload('analytical-groups-growth-trend.svg');
      growth('Left').find('button[aria-label$="plot as SVG"]').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-growth-trend.svg', 'utf8').then(text => {
        const svg = new DOMParser().parseFromString(String(text), 'image/svg+xml');
        expect(svg.querySelector('text[y="43"]')?.textContent).to.equal('Left · 2 included original records');
      });
      cy.get('#hull-comparison-analysis').select('snapshots'); display('tables'); capture('Before'); capture('After');
      cy.get<string[]>('@comparisonIds').then(ids => {
        picker('After group').select(ids[1]); capture('Next');
        picker('Before snapshot').find('option:selected').should('contain.text', 'After');
        picker('Before group').should('have.value', ids[1]); picker('After group').should('have.value', ids[1]);
        display('visualizations'); prepareDownload('analytical-groups-snapshot-membership.svg');
        cy.get(panel).find('button[aria-label="Download Changes in included original records plot as SVG"]').click();
        cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-snapshot-membership.svg', 'utf8').then(text => {
          const svg = new DOMParser().parseFromString(String(text), 'image/svg+xml');
          expect(svg.querySelector('text[y="43"]')?.textContent).to.equal('After (Right) → Next (Right)');
        });
        cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.toggleCompare(ids[1]));
        capture('No Right'); picker('Before group').should('have.value', ids[1]);
        picker('After group').should('have.value', ids[1]).find('option:selected').should('have.text', 'Unavailable saved group');
        cy.get(panel).should('contain.text', 'Choose two saved snapshots and a group from each');
      });
    });

    it('freezes historical field values and memberships, reports direct changes, exports complete evidence and respects all selection modes', () => {
      cy.get('#hull-comparison-analysis').select('snapshots'); hullField('hull-comparison-metadata-field', 'Measure');
      capture('Before');
      cy.window().then((win: any) => {
        const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
        hulls.state.cohorts.find((cohort: any) => cohort.name === 'Left').nodeIds = ['B', 'C'];
        common.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'A').Measure = 1000; hulls.configure();
      });
      capture('After');
      const table = () => cy.get(panel).find('table[aria-label="Historical summary changes"]');
      table().contains('tbody tr', /^Measure · Median/).find('td').then(cells =>
        expect([...cells].slice(0, 3).map(cell => cell.textContent.trim())).to.deep.equal(['5', '15', '+10']));
      cy.get(panel).should('contain.text', 'Retained: 1 historical').and('contain.text', 'Added: 1 historical').and('contain.text', 'Removed: 1 historical');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.get(panel).find('button[aria-label="Select original records for Retained"]').click(); selected(['B']);
      cy.get('#hull-comparison-selection-mode').select('add'); cy.get(panel).find('button[aria-label="Add original records for Added to selection"]').click(); selected(['B', 'C']);
      cy.get('#hull-comparison-selection-mode').select('remove'); cy.get(panel).find('button[aria-label="Remove original records for Retained from selection"]').click(); selected(['C']);
      cy.get('#hull-comparison-selection-mode').select('intersect'); cy.get(panel).find('button[aria-label="Keep only selected original records matching Retained"]').click(); selected([]);
      cy.window().then((win: any) => { win.commonService.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'A').visible = false; win.commonService.visuals.microbeTrace.hulls.configure(); });
      cy.get(panel).find('button[aria-label="Keep only selected original records matching Removed"]').should('be.disabled');
      cy.get(panel).should('contain.text', 'Removed: 1 historical; 0 currently selectable');
      prepareDownload('analytical-groups-snapshot-summary-changes.csv'); cy.get(panel).contains('button', /^Summary changes CSV$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-snapshot-summary-changes.csv', 'utf8').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true, skipEmptyLines: true }).data;
        expect(rows.find(row => row.label === 'Measure · Median')).to.include({ before_value: '5', after_value: '15', difference: '10' });
        expect(rows.find(row => row.label === 'Location composition').before_value).to.contain('X: 2');
      });
      display('visualizations'); cy.get(panel).find('svg').should('have.length', 1); cy.get(panel).find('.summary-cards').should('contain.text', 'Measure · Median');
      prepareDownload('analytical-groups-results.json'); cy.get('button[aria-label="Download displayed results (JSON)"]').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
        const history = report.historicalComparison;
        expect(history.beforeSnapshot.records.find((record: any) => record.id === 'A').values.Measure).to.equal(0);
        expect(history.difference.membership.rows.map((row: any) => row.affectedIds)).to.deep.equal([['B'], ['C'], ['A']]);
        expect(history.beforeSnapshot.context.config.dateField).to.equal('Date');
      });
    });

    it('restores snapshots and choices from a real saved session, validates imports and requires stable-ID acknowledgement across datasets', () => {
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Before'); capture('After'); display('visualizations');
      const fileBase = 'snapshot-roundtrip-' + renderer + '-' + Date.now(), path = Cypress.config('downloadsFolder') + '/' + fileBase + '.microbetrace';
      saveSessionFromFileMenu(fileBase);
      cy.readFile(path, 'utf8').then(text => {
        const state = JSON.parse(String(text)).session.state;
        expect(state.analyticalGroupSnapshots.snapshots.map((snapshot: any) => snapshot.name)).to.deep.equal(['Before', 'After']);
        expect(state.analyticalGroupsView).to.include({ comparisonPlotId: 'snapshots', displayMode: 'visualizations' });
        cy.wrap(state.analyticalGroupSnapshots.snapshots[1], { log: false }).as('afterSnapshot');
      });
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef', { timeout: 60000 }).selectFile(path, { force: true }); waitForProcessingDialogToClear(60000); openHullWorkspace('results');
      cy.get('#hull-comparison-analysis').should('have.value', 'snapshots');
      picker('Before snapshot').find('option:selected').should('contain.text', 'Before'); picker('After snapshot').find('option:selected').should('contain.text', 'After');
      cy.get(panel).should('contain.text', 'Retained: 2 historical');
      importSnapshot({ format: 'microbetrace-analytical-baseline', version: 1, baseline: { recordIds: ['A'] } });
      cy.get(panel).find('[role="alert"]').should('contain.text', 'ID-only baselines');
      cy.get<any>('@afterSnapshot').then(snapshot => {
        importSnapshot({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot: { ...snapshot, name: 'Conflicting copy' } });
      });
      cy.get(panel).find('[role="alert"]').should('contain.text', 'already has this ID');
      cy.get<any>('@afterSnapshot').then(snapshot => {
        const foreign = JSON.parse(JSON.stringify(snapshot)); foreign.id = 'foreign'; foreign.name = 'Foreign'; foreign.context.datasetId = 'foreign-data';
        foreign.groups.forEach((entry: any, index: number) => { entry.group.id = 'foreign-group-' + index; entry.summary.groupId = entry.group.id; });
        importSnapshot({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot: foreign });
      });
      cy.get(panel).should('contain.text', 'Imported “Foreign”'); picker('After snapshot').select('foreign'); picker('After group').select('foreign-group-0');
      cy.get(panel).should('contain.text', 'These snapshots use different datasets');
      cy.get(panel).contains('label', 'Original IDs identify the same records').find('input[type="checkbox"]').check();
      cy.get(panel).should('contain.text', 'Retained: 2 historical').and('contain.text', 'Different datasets: membership differences assume stable original record IDs');
      cy.get<string[]>('@comparisonIds').then(ids => picker('Before group').select(ids[1]));
      cy.get(panel).contains('label', 'Original IDs identify the same records').find('input[type="checkbox"]').should('not.be.checked');
      cy.get(panel).should('contain.text', 'These snapshots use different datasets');
    });

    it('manages the snapshot library without changing frozen evidence and restores selected identities with Undo in both results modes', () => {
      const library = '[data-testid="hull-snapshot-library"]';
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Before'); capture('After');
      cy.window().then((win: any) => {
        const before = win.commonService.session.state.analyticalGroupSnapshots.snapshots[0];
        cy.wrap(JSON.parse(JSON.stringify(before)), { log: false }).as('originalBefore');
      });
      cy.get(library).find('details.library').should('have.prop', 'open', false);
      cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).click();
      cy.get(library).find('meter').should('have.attr', 'max', '104857600');
      cy.get(library).find('[data-snapshot-id]').should('have.length', 2).first().should('contain.text', 'UTC').and('contain.text', 'Captured records').and('contain.text', 'Snapshot JSON');
      cy.get(library).find('button[aria-label="Rename snapshot Before"]').click();
      cy.get(library).contains('label', /^New snapshot name/).find('input').clear().type('Initial review{enter}');
      picker('Before snapshot').find('option:selected').should('contain.text', 'Initial review');
      cy.get<any>('@originalBefore').then(before => cy.window().should((win: any) => {
        expect(win.commonService.session.state.analyticalGroupSnapshots.snapshots[0]).to.deep.equal({ ...before, name: 'Initial review' });
      }));
      cy.get(library).find('input[type="search"]').type('initial');
      cy.get(library).find('[data-snapshot-id]').should('have.length', 1).and('contain.text', 'Initial review');
      cy.get(library).find('input[type="search"]').clear().type('Left');
      cy.get(library).find('[data-snapshot-id]').should('have.length', 2);
      cy.get(library).find('input[type="search"]').clear();
      (['visualizations', 'tables'] as const).forEach(mode => {
        display(mode); cy.get(library).find('button[aria-label="Delete snapshot Initial review"]').click();
        picker('Before snapshot').find('option:selected').should('have.text', 'Unavailable saved snapshot');
        cy.get<any>('@originalBefore').then(before => picker('Before snapshot').should('have.value', before.id));
        cy.get(library).find('[data-snapshot-id]').should('have.length', 1);
        prepareDownload('analytical-group-snapshot.json');
        cy.get(library).contains('button', /^Deleted snapshot JSON$/).click();
        cy.get<any>('@originalBefore').then(before => cy.readFile(Cypress.config('downloadsFolder') + '/analytical-group-snapshot.json').should((value: any) => {
          expect(value.snapshot).to.deep.equal({ ...before, name: 'Initial review' });
        }));
        cy.get(library).contains('button', /^Undo deletion$/).click();
        cy.get(library).find('button[aria-label="Rename snapshot Initial review"]').should('have.focus').and('be.visible');
        picker('Before snapshot').find('option:selected').should('contain.text', 'Initial review');
        cy.get(panel).should('contain.text', 'Retained: 2 historical');
        cy.get(library).find('[data-snapshot-id]').should('have.length', 2);
        cy.get(library).should('not.contain.text', 'Undo deletion');
      });
    });

    it('keeps keyboard focus visible after Undo in a collapsed library, preserving filters and comparison identities', () => {
      const library = '[data-testid="hull-snapshot-library"]';
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Before'); capture('After');
      cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).click();
      (['visualizations', 'tables'] as const).forEach(mode => {
        display(mode);
        ['', 'After'].forEach(search => {
          cy.get(library).find('input[type="search"]').clear();
          cy.get(library).find('button[aria-label="Delete snapshot Before"]').click();
          picker('Before snapshot').find('option:selected').should('have.text', 'Unavailable saved snapshot');
          if (search) cy.get(library).find('input[type="search"]').type(search);
          cy.get(library).contains('summary', /^Saved snapshots \(1\)$/).click();
          cy.get(library).find('details.library').should('have.prop', 'open', false);
          cy.get(library).contains('button', /^Undo deletion$/).focus().click();
          cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).should('have.focus').and('be.visible');
          cy.get(library).find('details.library').should('have.prop', 'open', false);
          picker('Before snapshot').find('option:selected').should('contain.text', 'Before');
          cy.get(panel).should('contain.text', 'Retained: 2 historical');
          cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).click();
          cy.get(library).find('input[type="search"]').should('have.value', search);
        });
      });
    });

    it('persists snapshot renames and deletions in a saved session without saving the temporary Undo buffer', () => {
      const library = '[data-testid="hull-snapshot-library"]';
      cy.get('#hull-comparison-analysis').select('snapshots'); capture('Before'); capture('After');
      cy.window().then((win: any) => cy.wrap(JSON.parse(JSON.stringify(win.commonService.session.state.analyticalGroupSnapshots.snapshots[1])), { log: false }).as('deletedAfter'));
      cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).click();
      cy.get(library).find('button[aria-label="Rename snapshot Before"]').click();
      cy.get(library).contains('label', /^New snapshot name/).find('input').clear().type('Initial review{enter}');
      cy.get(library).find('button[aria-label="Delete snapshot After"]').click();
      const fileBase = 'snapshot-library-' + renderer + '-' + Date.now(), path = Cypress.config('downloadsFolder') + '/' + fileBase + '.microbetrace';
      saveSessionFromFileMenu(fileBase);
      cy.readFile(path, 'utf8').then(text => {
        const state = JSON.parse(String(text)).session.state;
        expect(state.analyticalGroupSnapshots.snapshots.map((snapshot: any) => snapshot.name)).to.deep.equal(['Initial review']);
        expect(Object.keys(state.analyticalGroupSnapshots).sort()).to.deep.equal(['snapshots', 'version']);
      });
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef', { timeout: 60000 }).selectFile(path, { force: true }); waitForProcessingDialogToClear(60000); openHullWorkspace('results');
      picker('Before snapshot').find('option:selected').should('contain.text', 'Initial review');
      picker('After snapshot').find('option:selected').should('have.text', 'Unavailable saved snapshot');
      cy.get<any>('@deletedAfter').then(after => picker('After snapshot').should('have.value', after.id));
      cy.get(library).should('not.contain.text', 'Undo deletion');
      cy.get(library).find('details.library').should('have.prop', 'open', false);
      cy.get<any>('@deletedAfter').then(snapshot => importSnapshot({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot }));
      picker('After snapshot').find('option:selected').should('contain.text', 'After');
      cy.get(panel).should('contain.text', 'Retained: 2 historical');
    });
  });
});
