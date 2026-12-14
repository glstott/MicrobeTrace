/// <reference types="cypress" />

describe('Startup control visibility', () => {
  it('shows navigation and welcome actions even when delayed timers cannot run', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1', {
      onBeforeLoad(win) {
        const nativeTimeout = win.setTimeout.bind(win);
        // Simulate deferred nonessential startup work without blocking Angular's
        // immediate initialization or changing the application's styles.
        cy.stub(win, 'setTimeout').callsFake((callback, delay = 0, ...args) =>
          nativeTimeout(callback, delay >= 1000 ? delay + 60000 : delay, ...args));
      },
    });

    cy.get('#fileDropRef', { timeout: 15000 }).should('exist');
    ['#top-toolbar', '#visualwrapper', '#welcome-title', '#welcome-description', '#add-data-container'].forEach(selector => {
      // The transparent file-drop input intentionally overlaps welcome text.
      // Check rendered visibility without requiring decorative text to be a
      // pointer hit target; the interactive sample button is checked below.
      cy.get(selector).should(elements => {
        const element = elements[0], style = element.ownerDocument.defaultView!.getComputedStyle(element);
        const bounds = element.getBoundingClientRect();
        expect(style.opacity, selector + ' opacity').to.equal('1');
        expect(style.visibility, selector + ' visibility').to.equal('visible');
        expect(style.display, selector + ' display').not.to.equal('none');
        expect(bounds.width, selector + ' width').to.be.greaterThan(0);
        expect(bounds.height, selector + ' height').to.be.greaterThan(0);
      });
    });
    cy.get('[data-testid="app-sample-dataset-button"]').should('be.visible').and('not.be.disabled');
    cy.get('#overlay').should('be.visible');
  });
});
