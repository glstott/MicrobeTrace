/// <reference types="cypress" />

import { assertTwoDRendererReady, getTwoDEdgeSnapshots, getTwoDNodeSnapshots } from '../../support/twod-renderer-harness';

describe('Startup control visibility', () => {
  it('shows the welcome actions and application without waiting for intro timers', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']);
    cy.visit('/?skipEula=1&skipDemoSession=1');

    cy.get('[data-testid="app-sample-dataset-button"]').should('be.visible');
    cy.get('[data-testid="app-file-menu-button"]').should('be.visible');
    // The transparent drop input covers these regions; their interactive children sit above it.
    cy.get('#top-toolbar, #visualwrapper, #welcome-title, #welcome-description, #add-data-container')
      .each(element => cy.wrap(element).should('have.css', 'opacity', '1'));
    cy.get('#add-data-container').contains('a', 'Visit MicrobeTrace Classic').should('be.visible');
  });

  (['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
    it('opens the application before a pending sample session arrives — ' + renderer, () => {
      let releaseSample: (() => void) | undefined;
      cy.intercept('GET', '**/COVID_DummySession.microbetrace', request =>
        new Cypress.Promise<void>(resolve => {
          releaseSample = () => { request.continue(); resolve(); };
        })).as('sampleSession');
      cy.visit('/?skipEula=1&renderer=' + renderer);

      cy.wrap(null).should(() => expect(releaseSample, 'sample request is pending').to.be.a('function'));
      cy.get('[data-testid="app-sample-dataset-button"]').should('be.visible').click();
      cy.get('#overlay').should('not.be.visible');
      cy.get('#visualwrapper').should('be.visible').and('have.css', 'opacity', '1');
      cy.get('[data-testid="files-settings-button"]').should('be.visible');
      cy.then(() => releaseSample!());
      cy.wait('@sampleSession');
      assertTwoDRendererReady(renderer);
      cy.window().should(win => {
        expect(getTwoDNodeSnapshots(win), 'loaded sample nodes').to.have.length(33);
        expect(getTwoDEdgeSnapshots(win), 'sample links are rendered').not.to.be.empty;
      });
      // The fallback renderer adds drawing segments for mixed-origin links.
      cy.get('#numberOfVisibleLinks').should(value => expect(Number(value.text().trim()), 'logical sample links').to.equal(74));
      cy.get('[data-testid="twod-settings-button"]').should('be.visible');
    });
  });
});
