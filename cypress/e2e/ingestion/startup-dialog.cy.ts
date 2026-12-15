/// <reference types="cypress" />

describe('Startup File menu dialogs', () => {
  [
    { action: 'Save', dialog: '#session-stash-modal', field: '#stash-name', value: 'Immediate startup save' },
    { action: 'Open URL', dialog: '#open-auspice-url', field: '#auspice-url', value: 'https://example.test/startup.json' },
  ].forEach(({ action, dialog, field, value }) => it('keeps ' + action + ' usable while the File menu close is stalled', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('[data-testid="app-file-menu-button"]').click();
    cy.get('[role="menu"]').should('be.visible');
    cy.document().then(doc => {
      const style = doc.createElement('style');
      style.textContent = '.mat-menu-panel-exit-animation { animation-play-state: paused !important; }';
      doc.head.appendChild(style);
    });
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']);

    cy.contains('[role="menuitem"]', new RegExp('^' + action + '$')).click();
    cy.get('.mat-menu-panel-exit-animation').should('exist');
    cy.get('.cdk-overlay-backdrop').should('exist');
    cy.get(dialog + ' ' + field).click().type(value).should('have.value', value);

    cy.tick(250);
    cy.clock().then(clock => clock.restore());
    cy.get('[role="menu"]').should('not.exist');
    cy.get(dialog).contains('button', /^Cancel$/).click();
    cy.get(dialog + ' [role="dialog"]').should('not.exist');
    cy.get('[data-testid="app-file-menu-button"]').click();
    cy.get('[role="menu"]').should('be.visible').type('{esc}');
    cy.get('[role="menu"]').should('not.exist');
  }));

  it('keeps Save cancellation and outside-click dismissal usable', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('[data-testid="app-file-menu-button"]').click();
    cy.get('[role="menu"]').should('be.visible');
    cy.get('.cdk-overlay-backdrop').should('have.css', 'pointer-events', 'auto');
    cy.contains('[role="menuitem"]', /^Save$/).click();
    cy.get('#session-stash-modal #stash-name').click().type('Startup save').should('have.value', 'Startup save');
    cy.get('#session-stash-modal').contains('button', /^Cancel$/).click();
    cy.get('#session-stash-modal [role="dialog"]').should('not.exist');
    cy.get('[data-testid="app-file-menu-button"]').click();
    cy.get('[role="menu"]').should('be.visible');
    cy.get('.cdk-overlay-backdrop').click('bottomRight');
    cy.get('[role="menu"]').should('not.exist');
  });
});
