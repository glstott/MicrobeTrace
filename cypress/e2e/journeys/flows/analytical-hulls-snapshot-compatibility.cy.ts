/// <reference types="cypress" />
import { hullConfiguration, hullField, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { prepareDownload } from '../../../support/download-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

// Keep the parser's small test-facing contract explicit; this checkout has no Papa Parse declarations.
const parseCsv: (text: string, options: { header: true; skipEmptyLines: true }) => {
  data: Record<string, string>[]; errors: unknown[];
} = require('papaparse').parse;
const panel = '[data-testid="hull-history-comparisons"]';
const membership = panel + ' [data-testid="hull-result-snapshot-membership"]';
const configurationWarning = 'Analytical configuration changed. Summary differences may reflect changed definitions; numerical deltas are withheld.';
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const picker = (label: string) => cy.get(panel).contains('label', new RegExp('^' + label)).find('select');
const capture = (name: string) => {
  cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type(name);
  cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
  cy.get(panel).should('contain.text', 'Saved “' + name + '”');
};
const setMembers = (members: string[]) => cy.window().then((win: any) => {
  const hulls = win.commonService.visuals.microbeTrace.hulls;
  hulls.state.cohorts.find((cohort: any) => cohort.name === 'Historical cohort').nodeIds = [...members]; hulls.configure();
});
const snapshots = (win: any): any[] => copy(win.commonService.session.state.analyticalGroupSnapshots.snapshots);

interface SummaryExpectation { label: string; before: string; after: string; difference: number | null; unit: string; }
interface ComparisonExpectation {
  before: any; after: any; configChanged: boolean; rows: SummaryExpectation[]; memberships: string[][];
}
const differenceText = (value: number | null) => value === null ? 'Unavailable' : (value > 0 ? '+' : '') + value;

function checkComparison(expected: ComparisonExpectation): void {
  // Historical summaries and selection must remain usable without a network view.
  cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
  (['tables', 'visualizations'] as const).forEach(mode => {
    cy.get('[data-testid="hull-results-' + mode + '"]').click().should('have.attr', 'aria-pressed', 'true');
    if (expected.configChanged) cy.get(panel).should('contain.text', configurationWarning);
    else cy.get(panel).should('not.contain.text', 'Analytical configuration changed');
    expected.rows.forEach(row => {
      if (mode === 'tables') {
        const summaryRow = () => cy.get(panel).find('table[aria-label="Historical summary changes"] tbody tr')
          .filter((_, element) => element.querySelector('th')?.textContent.trim() === row.label).should('have.length', 1);
        summaryRow().find('td').then(cells => expect([...cells].slice(0, 3).map(cell => cell.textContent.trim()))
          .to.deep.equal([row.before, row.after, differenceText(row.difference)]));
        summaryRow().find('td').eq(3).should('contain.text', row.unit);
      } else {
        const card = () => cy.get(panel).children('.summary-cards').children('section')
          .filter((_, element) => element.querySelector('h4')?.textContent.trim() === row.label).should('have.length', 1);
        card().children('p').first().should('contain.text', 'Before: ' + row.before).and('contain.text', 'After: ' + row.after);
        card().children('strong').should('have.text', 'Numerical difference: ' + differenceText(row.difference));
        card().children('p').last().should('have.text', row.unit);
      }
    });
    if (mode === 'tables') {
      cy.get(membership).find('tbody tr').should(rows => expect([...rows].map(row => row.querySelector('td')?.textContent.trim()))
        .to.deep.equal(expected.memberships.map(ids => String(ids.length))));
    } else {
      cy.get(membership).find('svg .bar-value title').should(titles => expect([...titles].map(title => title.textContent.split('.')[0]))
        .to.deep.equal(expected.memberships.map((ids, index) => ['Retained', 'Added', 'Removed'][index] + ': ' + ids.length)));
    }
    cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.selectRecords(['A']));
    cy.get('#hull-comparison-selection-mode').select('replace');
    if (mode === 'tables') cy.get(membership).find('button[aria-label="Select original records for Added"]').click();
    else cy.get(membership).find('svg [role="button"][aria-label*="Added."]').click();
    cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(expected.memberships[1]));

    prepareDownload('analytical-groups-snapshot-summary-changes.csv');
    cy.get(panel).contains('button', /^Summary changes CSV$/).click();
    cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-snapshot-summary-changes.csv', 'utf8').then(text => {
      const parsed = parseCsv(String(text), { header: true, skipEmptyLines: true }); expect(parsed.errors).to.deep.equal([]);
      expected.rows.forEach(row => {
        const exported = parsed.data.find(entry => entry.label === row.label);
        expect(exported, row.label + ' CSV').to.include({ before_value: row.before, after_value: row.after,
          difference: row.difference === null ? '' : String(row.difference), metric_unit: row.unit,
          result: row.difference === null ? 'Unavailable' : String(row.difference) });
        if (row.difference === null) expect(exported.value, 'withheld differences must not become zero').to.equal('');
        const context = JSON.parse(exported.context);
        expect(context.beforeSnapshot.configuration).to.deep.equal(expected.before.context.config);
        expect(context.afterSnapshot.configuration).to.deep.equal(expected.after.context.config);
        if (expected.configChanged) expect(exported.notes).to.contain(configurationWarning);
      });
    });
    prepareDownload('analytical-groups-results.json');
    cy.get('button[aria-label="Download displayed results (JSON)"]').click();
    cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
      expect(report.comparisonDisplay).to.include({ analysis: 'snapshots', valueMode: 'counts', metadataField: 'Measure' });
      const historical = report.historicalComparison, difference = historical.difference;
      expect(historical.beforeSnapshot).to.deep.equal(expected.before); expect(historical.afterSnapshot).to.deep.equal(expected.after);
      expect(difference.available).to.equal(true);
      expect(difference.membership.rows.map((row: any) => row.affectedIds)).to.deep.equal(expected.memberships);
      expect(difference.membership.rows.map((row: any) => row.value)).to.deep.equal(expected.memberships.map(ids => ids.length));
      expected.rows.forEach(row => expect(difference.summaries.find((entry: any) => entry.label === row.label), row.label + ' JSON')
        .to.include({ before: row.before, after: row.after, difference: row.difference, unit: row.unit }));
      if (expected.configChanged) {
        expect(difference.warnings).to.include(configurationWarning);
        difference.summaries.filter((row: any) => row.id !== 'included-records').forEach((row: any) => expect(row.difference, row.label).to.equal(null));
      } else expect(difference.warnings).not.to.include(configurationWarning);
    });
  });
}

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups incompatible historical comparisons — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
        const dates: Record<string, string> = { A: '2026-01-01', B: '2026-01-15', C: '2026-02-01', D: '2026-02-15' };
        common.session.data.nodes.forEach((node: any) => {
          const id = node._id ?? node.id; node.Date = dates[id]; node.Measure = ({ A: 0, B: 10, C: 20, D: 30 } as Record<string, number>)[id];
        });
        if (!common.session.data.nodeFields.includes('Measure')) common.session.data.nodeFields.push('Measure');
        Object.assign(hulls.state.config, { unit: 'records', dateField: 'Date', locationField: 'Location', referenceDate: '2026-02-01', lookbackDays: 14 });
        const id = hulls.localCohortGroupId(hulls.createLocalCohort('Historical cohort', ['A', 'B']));
        hulls.toggleCompare(id); hulls.configure();
      });
      hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-comparison-analysis').select('snapshots');
      hullField('hull-comparison-metadata-field', 'Measure'); cy.get('#hull-comparison-values').select('counts');
    });

    it('withholds summary deltas after a reference-date change while preserving exact membership differences and frozen values', () => {
      capture('Before');
      hullConfiguration('Growth and surveillance'); cy.get('#hull-reference-date').clear().type('2026-02-02').blur();
      cy.get('[data-testid="hull-apply-configuration"]').click(); hullResults(); setMembers(['A', 'B', 'C']); capture('After');
      cy.window().then((win: any) => {
        const [before, after] = snapshots(win);
        expect(before.context.config.referenceDate).to.equal('2026-02-01'); expect(after.context.config.referenceDate).to.equal('2026-02-02');
        checkComparison({ before, after, configChanged: true, memberships: [['A', 'B'], ['C'], []], rows: [
          { label: 'Included original records', before: '2', after: '3', difference: 1, unit: 'original records' },
          { label: 'Included size', before: '2', after: '3', difference: null, unit: 'records' },
          { label: 'Dated growth', before: '0', after: '1', difference: null, unit: 'records' },
          { label: 'Measure · Median', before: '5', after: '10', difference: null, unit: 'Measure' },
        ] });
      });
    });

    it('distinguishes records from cases while preserving membership changes and both historical values', () => {
      setMembers(['A', 'B', 'C']); capture('Before');
      hullConfiguration('Counting and identity'); cy.get('#hull-counting-unit').select('cases'); hullField('hull-entity-id-field', 'Case ID');
      cy.get('[data-testid="hull-apply-configuration"]').click(); hullResults(); setMembers(['B', 'C', 'D']); capture('After');
      cy.window().then((win: any) => {
        const [before, after] = snapshots(win);
        expect(before.context.config.unit).to.equal('records'); expect(after.context.config.unit).to.equal('cases');
        expect(after.context.config.idFields.cases).to.equal('Case ID');
        checkComparison({ before, after, configChanged: true, memberships: [['B', 'C'], ['D'], ['A']], rows: [
          { label: 'Included original records', before: '3', after: '3', difference: 0, unit: 'original records' },
          { label: 'Included size', before: '3', after: '2', difference: null, unit: 'Units changed' },
          { label: 'Dated growth', before: '1', after: '1', difference: null, unit: 'Units changed' },
          { label: 'Measure · Median', before: '10', after: '20', difference: null, unit: 'Measure' },
        ] });
      });
    });

    (['definition', 'providerId', 'providerRevision', 'unit'] as const).forEach(mismatch => {
      it('withholds only the incompatible metric when its ' + mismatch + ' changes under otherwise identical configuration', () => {
        capture('Before'); setMembers(['A', 'B', 'C']); capture('After');
        let before: any, after: any;
        cy.window().then((win: any) => {
          const original = snapshots(win); before = original[0]; after = original[1];
          expect(after.context.config).to.deep.equal(before.context.config);
          expect(before.groups[0].summary.metrics.growthDated.value).to.equal(0);
          expect(after.groups[0].summary.metrics.growthDated.value).to.equal(1);
          after.id = 'incompatible-' + mismatch; after.name = 'Changed ' + mismatch;
          const metric = after.groups[0].summary.metrics.growthDated;
          if (mismatch === 'definition') metric.definition += ' Revised historical definition.';
          else if (mismatch === 'unit') metric.unit = 'cases';
          else {
            expect(metric.provenance[mismatch], 'original provider identity').to.be.a('string').and.not.to.equal('');
            metric.provenance[mismatch] += '-changed';
          }
          // Import a valid frozen result from another analytical definition/provider; do not edit live summaries.
          cy.get(panel).find('input[type="file"]').selectFile({
            contents: Cypress.Buffer.from(JSON.stringify({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot: after })),
            fileName: 'changed-' + mismatch + '.json', mimeType: 'application/json',
          }, { force: true });
        });
        cy.get(panel).should('contain.text', 'Imported “Changed ' + mismatch + '”'); picker('After snapshot').select('incompatible-' + mismatch);
        cy.then(() => checkComparison({ before, after, configChanged: false, memberships: [['A', 'B'], ['C'], []], rows: [
          { label: 'Included original records', before: '2', after: '3', difference: 1, unit: 'original records' },
          { label: 'Included size', before: '2', after: '3', difference: 1, unit: 'records' },
          { label: 'Dated growth', before: '0', after: '1', difference: null, unit: mismatch === 'unit' ? 'Units changed' : 'records' },
          { label: 'Measure · Median', before: '5', after: '10', difference: 5, unit: 'Measure' },
        ] }));
      });
    });
  });
});
