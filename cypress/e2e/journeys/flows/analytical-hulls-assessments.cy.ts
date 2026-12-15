/// <reference types="cypress" />
import { hullField, hullConfiguration, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Built-in Analytical Hulls assessments — ' + renderer, () => {
    const growth = '[data-testid="hull-result-growth"]';
    const surveillance = '[data-testid="hull-result-surveillance"]';
    const quality = '[data-testid="hull-result-quality"]';
    const currentSummary = (win: any) => {
      const hulls = win.commonService.visuals.microbeTrace.hulls;
      return hulls.summary(hulls.inspectedId);
    };
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Assessment_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      openHullWorkspace('configuration');
      hullConfiguration('Dates'); hullField('hull-date-field', 'Date');
      hullConfiguration('Geography'); hullField('hull-location-field', 'Location');
      hullConfiguration('Missingness'); cy.get('[aria-label="Missingness fields"]').contains('label', /^Exposure$/).find('input').check();
      hullConfiguration('Data quality'); hullField('hull-qc-sequence-field', 'Sequence QC');
      cy.get('#hull-qc-minimum-length').clear().type('4').blur();
      cy.get('#hull-qc-ambiguity').clear().type('0').blur();
      hullConfiguration('Growth and surveillance');
      cy.get('#hull-reference-date').type('2026-01-10').blur();
      cy.get('#hull-lookback-days').clear().type('3').blur();
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.get('[data-testid="hull-inspector"]').contains('.group-row button', /^G\s/).click();
      hullResults();
    });
    it('shows first-date windows and QC findings, and selects their original records without 2D', () => {
      cy.get('[data-testid="hull-results-tables"]').click();
      cy.get(growth).contains('tr', 'Current window').should('contain.text', '2026-01-08–2026-01-10');
      cy.window().should((win: any) => {
        const metrics = currentSummary(win).metrics;
        expect(metrics.growthDated.value).to.equal(1);
        expect(metrics.growthDated.parameters.previous).to.equal(0);
        expect(metrics.growthDated.parameters.changePercent).to.equal(null);
        expect(metrics.qc.value).to.equal(6);
        expect(metrics.qc.assessed).to.equal(11);
        expect(win.commonService.visuals.microbeTrace.hulls.hasRenderer).to.equal(false);
      });
      cy.get(quality).find('svg').should('not.exist');
      cy.get(quality).contains('tr', 'Unsupported sequence symbols').find('button[aria-label^="Select original records for "]').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['D']));
      cy.get(growth).contains('tr', 'Current window').find('button[aria-label^="Select original records for "]').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['B']));
    });
    it('previews an earlier baseline and applies exact-ID comparison independently of dates', () => {
      cy.get(surveillance).should('contain.text', 'Capture or import a baseline');
      hullConfiguration('Growth and surveillance');
      cy.get('[data-testid="hull-inspector"]').contains('summary', 'Import a baseline from earlier data').click();
      const baseline = { format: 'microbetrace-analytical-baseline', version: 1,
        baseline: { id: 'earlier', name: 'Earlier data', capturedAt: '2026-01-01T12:00:00Z', recordIds: ['A', 'B'] } };
      cy.get('#hull-baseline-file').selectFile({ contents: Cypress.Buffer.from(JSON.stringify(baseline)), fileName: 'baseline.json', mimeType: 'application/json' });
      cy.get('[data-testid="hull-baseline-import-preview"]').should('contain.text', '2 match currently loaded records')
        .and('contain.text', '2 currently loaded records were absent');
      cy.get('#hull-baseline-import-apply').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.state.config.baselineId).to.equal(''));
      cy.get('[data-testid="hull-apply-configuration"]').click(); hullResults();
      cy.window().should((win: any) => {
        const result = currentSummary(win).metrics.growthObserved;
        expect(result.value).to.equal(2); expect(result.status).to.equal('partial');
        expect(result.affectedIds).to.deep.equal(['C', 'D']);
      });
      cy.get(surveillance).should('contain.text', 'assumes original IDs identify the same records');
      cy.get('[data-testid="hull-results-tables"]').click();
      cy.get(surveillance).contains('tr', 'New since baseline').find('button[aria-label^="Select original records for "]').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C', 'D']));
      hullConfiguration('Growth and surveillance');
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Download baseline JSON$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-baseline.json').should((exported: any) => {
        expect(exported.baseline.recordIds).to.deep.equal(['A', 'B']); expect(exported.baseline.id).to.equal('earlier');
      });
    });
    it('captures all loaded IDs through filters and keeps snapshot selection unapplied until confirmation', () => {
      cy.window().then((win: any) => win.commonService.setNetworkSubsetFilterState({
        node: { enabled: true, field: 'Case ID', operator: 'equals', value: 'C1' },
        link: { enabled: false, field: 'None', operator: 'contains', value: '' },
      }));
      hullConfiguration('Growth and surveillance'); cy.get('#hull-baseline-name').type('All records at intake');
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Capture all loaded records$/).click();
      cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.state.baselines[0].recordIds).to.have.members(['A', 'B', 'C', 'D']);
        expect(hulls.state.config.baselineId).to.equal('');
      });
      cy.get('[data-testid="hull-apply-configuration"]').click();
      cy.window().then((win: any) => win.commonService.clearNetworkSubsetFilter());
      hullResults(); cy.window().should((win: any) => expect(currentSummary(win).metrics.growthObserved.value).to.equal(0));
      hullConfiguration('Growth and surveillance');
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Delete baseline$/).click();
      hullResults(); cy.get(surveillance).should('contain.text', 'selected baseline is not available');
      hullConfiguration('Growth and surveillance');
      cy.get('[data-testid="hull-inspector"]').contains('button', 'Undo baseline deletion').click();
      hullResults(); cy.window().should((win: any) => expect(currentSummary(win).metrics.growthObserved.value).to.equal(0));
    });
  });
});
