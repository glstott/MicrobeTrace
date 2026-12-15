/// <reference types="cypress" />
import { hullConfiguration, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Hulls baseline choices — ' + renderer, () => {
    const first = 'baseline-11111111-1111-1111-1111-111111111111';
    const second = 'baseline-22222222-2222-2222-2222-222222222222';
    const collisions = ['baseline-abc-first-middle-999999', 'baseline-abc-other-middle-999999'];
    const select = '#hull-baseline-id';
    const status = '[data-testid="hull-baseline-status"]';
    const option = (id: string) => cy.get(select).find('option').filter((_, element) => element.value === id);
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace('configuration'); hullConfiguration('Growth and surveillance');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        for (const snapshot of [
          { id: first, capturedAt: '2026-11-30T08:00:00-05:00', recordIds: ['A', 'B'] },
          { id: second, capturedAt: '2026-11-30T14:00:00Z', recordIds: ['C', 'D'] },
          ...collisions.map(id => ({ id, capturedAt: '2026-11-30T13:00:00Z', recordIds: ['A', 'B'] })),
        ]) hulls.addBaseline({ ...snapshot, name: 'Weekly snapshot', datasetId: hulls.state.datasetId });
      });
    });
    it('distinguishes snapshots and keeps draft, applied, scope and result identities consistent through discard and deletion/Undo', () => {
      option(first).should('contain.text', '2026-11-30 13:00:00 UTC').and('contain.text', '2 records').and('contain.text', '…');
      option(second).should('contain.text', '2026-11-30 14:00:00 UTC').and('contain.text', '2 records').and('contain.text', '…');
      collisions.forEach(id => option(id).should('contain.text', id));
      cy.get(select).select(first);
      cy.get(status).should('contain.text', 'Applied baseline: No baseline selected').and('contain.text', 'Draft choice');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      option(first).should('contain.text', ' · Applied');
      cy.get(select).select(second);
      cy.get(status).should('contain.text', '13:00:00 UTC').and('contain.text', 'Draft choice');
      option(second).should('not.contain.text', ' · Applied');
      cy.get('.baseline-reference').should('contain.text', second);
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Scope details$/).click();
      cy.get('[data-testid="hull-scope-details"]').scrollIntoView({ offset: { top: -200, left: 0 } }).should('be.visible').and('contain.text', '13:00:00 UTC');
      hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.get('[data-testid="hull-inspector"]').contains('.group-row button', /^G\s/).click(); hullResults();
      cy.get('[data-testid="hull-results-tables"]').click();
      cy.get('[data-testid="hull-result-surveillance"]').contains('tr', 'Known at baseline').contains('button', 'Select records').click();
      cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.state.config.baselineId).to.equal(first);
        expect(hulls.selectedOriginalIds()).to.deep.equal(['A', 'B']);
      });
      hullConfiguration('Growth and surveillance'); cy.get(select).should('have.value', second);
      cy.get('[data-testid="hull-apply-configuration"]').click(); option(second).should('contain.text', ' · Applied');
      cy.get(status).should('contain.text', '14:00:00 UTC').and('not.contain.text', 'Draft choice');
      hullResults();
      cy.get('[data-testid="hull-result-surveillance"]').contains('tr', 'Known at baseline').contains('button', 'Select records').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C', 'D']));
      hullConfiguration('Growth and surveillance'); cy.get(select).select('');
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Discard changes$/).click();
      cy.get(select).should('have.value', second);
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Delete baseline$/).click();
      cy.get(status).should('contain.text', 'Unavailable').and('contain.text', second);
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.state.config.baselineId).to.equal(second));
      cy.get('[data-testid="hull-inspector"]').contains('button', /^Undo baseline deletion$/).click();
      option(second).should('contain.text', ' · Applied');
      cy.get('[data-testid="hull-scope-details"]').should('contain.text', '14:00:00 UTC');
      cy.get('.baseline-reference').should('contain.text', second);
    });
  });
});
