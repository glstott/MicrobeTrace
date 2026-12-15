/// <reference types="cypress" />
import { hullConfiguration, hullField, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const preferenceKey = 'analyticalGroupsView';
const chosen = { version: 1, displayMode: 'tables', scope: 'comparison', sortBy: 'size', sortDirection: 'asc',
  overviewMeasure: 'qc', dateInterval: 'week', comparisonPlotId: 'missingness',
  comparisonValueMode: 'percentages', metadataField: '', metadataKind: 'auto',
  referenceTargetId: '', referenceMode: 'remaining', referenceGroupId: '', overlapView: 'pairs',
  history: { period: 'week', alignment: 'calendar', periods: 12,
    beforeSnapshotId: '', afterSnapshotId: '', beforeGroupId: '', afterGroupId: '' } };

function choosePreferences(): void {
  cy.get('#hull-overview-measure').select('qc');
  cy.get('#hull-results-scope').select('comparison');
  cy.get('#hull-comparison-date-interval').select('week');
  cy.get('#hull-comparison-analysis').select('missingness');
  cy.get('#hull-comparison-values').select('percentages');
  cy.get('#hull-results-sort').select('size');
  cy.get('[data-testid="hull-overview-progress"]').should('not.exist');
  cy.get('#hull-results-order').select('asc');
  cy.get('[data-testid="hull-results-tables"]').click();
  cy.window().should((win: any) => expect(win.commonService.session.state[preferenceKey]).to.deep.equal(chosen));
}

function assertChosenPreferences(): void {
  cy.get('[data-testid="hull-results-tables"]').should('have.attr', 'aria-pressed', 'true');
  cy.get('#hull-results-scope').should('have.value', 'comparison');
  cy.get('#hull-results-sort').should('have.value', 'size');
  cy.get('#hull-results-order').should('have.value', 'asc');
  cy.get('[data-testid="hull-results-visualizations"]').click();
  cy.get('#hull-overview-measure').should('have.value', 'qc');
  cy.get('#hull-comparison-analysis').should('have.value', 'missingness').select('dates');
  cy.get('#hull-comparison-values').should('have.value', 'percentages');
  cy.get('#hull-comparison-date-interval').should('have.value', 'week');
  cy.get('#hull-comparison-analysis').select('missingness');
  cy.get('[data-testid="hull-results-tables"]').click();
  cy.window().should((win: any) => {
    expect(win.commonService.session.state[preferenceKey]).to.deep.equal(chosen);
    expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C']);
  });
}

function importSession(path: string): void {
  cy.window().its('commonService.session.state').should('be.an', 'object');
  cy.get('[data-testid="app-file-menu-button"]').click();
  cy.get('.mat-menu-panel:visible, .mat-mdc-menu-panel:visible').contains('button', /^Add Data$/).click();
  cy.get('FilesComponent').should('exist');
  cy.window().then((win: any) => {
    const previousState = win.commonService.session.state;
    cy.get('body').then($body => {
      const input = $body.find('#overlay:visible #fileDropRef').length ? '#fileDropRef' : '#data-files1';
      cy.get(input).selectFile(path, { force: true });
    });
    cy.window().should((current: any) => {
      expect(current.commonService.session.state, 'incoming session state').not.to.equal(previousState);
    });
  });
  waitForProcessingDialogToClear();
  openHullWorkspace('results');
}

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups saved view preferences — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace();
      hullConfiguration('Dates'); hullField('hull-date-field', 'Date');
      hullConfiguration('Missingness'); cy.get('[aria-label="Missingness fields"]').contains('label', /^Exposure$/).find('input').check();
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.createLocalCohort('Pair', ['A', 'B']));
      cy.get('[data-testid="hull-inspector"] .group-row input[type="checkbox"]').should('have.length', 2).check();
      hullResults();
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.selectRecords(['C']));
    });

    it('saves every preference while open and restores them after closing and a fresh session load', () => {
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        cy.wrap({ revision: hulls.context.revision, config: structuredClone(hulls.state.config) }).as('analysisBeforePreferences');
      });
      choosePreferences();
      cy.get('@analysisBeforePreferences').then((before: any) => cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.context.revision).to.equal(before.revision);
        expect(hulls.state.config).to.deep.equal(before.config);
      }));
      const name = 'analytical-view-preferences-' + renderer + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      saveSessionFromFileMenu(name);
      cy.readFile(path, 'utf8').then(text => {
        const saved = JSON.parse(String(text));
        expect(saved.session.state[preferenceKey]).to.deep.equal(chosen);
        expect(saved.session.state.analyticalHulls.compared).to.have.length(2);
      });
      cy.get('.lm_tab[title="Analytical Groups"] .lm_close_tab').click();
      cy.get('[data-testid="analytical-hulls-results"]').should('not.exist');
      openHullWorkspace('results'); assertChosenPreferences();
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      importSession(path); assertChosenPreferences();
    });

    it('uses incoming preferences and restores defaults for older sessions while the workspace is open', () => {
      choosePreferences();
      const name = 'analytical-preferences-replacement-' + renderer + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      const replacementPath = Cypress.config('downloadsFolder') + '/' + name + '-replacement.microbetrace';
      const legacyPath = Cypress.config('downloadsFolder') + '/' + name + '-legacy.microbetrace';
      const incoming = { version: 1, displayMode: 'visualizations', scope: 'all', sortBy: 'name', sortDirection: 'desc',
        overviewMeasure: 'growthDated', dateInterval: 'year', comparisonPlotId: 'locations' };
      saveSessionFromFileMenu(name);
      cy.readFile(path, 'utf8').then(text => {
        const saved = JSON.parse(String(text));
        saved.session.state[preferenceKey] = incoming;
        cy.writeFile(replacementPath, structuredClone(saved));
        delete saved.session.state[preferenceKey];
        cy.writeFile(legacyPath, saved);
      });
      importSession(replacementPath);
      cy.window().should((win: any) => expect(win.commonService.session.state[preferenceKey]).to.deep.equal(incoming));
      cy.get('[data-testid="hull-results-visualizations"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('#hull-results-scope').should('have.value', 'all');
      cy.get('#hull-results-sort').should('have.value', 'name');
      cy.get('#hull-results-order').should('have.value', 'desc');
      cy.get('#hull-overview-measure').should('have.value', 'growthDated');
      cy.get('#hull-results-date-interval').should('have.value', 'year');
      cy.get('#hull-results-scope').select('comparison');
      cy.get('#hull-comparison-analysis').should('have.value', 'locations');
      importSession(legacyPath);
      cy.window().should((win: any) => expect(win.commonService.session.state[preferenceKey]).to.equal(undefined));
      cy.get('[data-testid="hull-results-visualizations"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('#hull-results-scope').should('have.value', 'all');
      cy.get('#hull-results-sort').should('have.value', 'name');
      cy.get('#hull-results-order').should('have.value', 'asc');
      cy.get('#hull-overview-measure').should('have.value', 'size');
      cy.get('#hull-results-date-interval').should('have.value', 'auto');
      cy.get('#hull-results-scope').select('comparison');
      cy.get('#hull-comparison-analysis').should('have.value', 'dates');
    });
  });
});
