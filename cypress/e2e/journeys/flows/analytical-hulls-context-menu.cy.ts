/// <reference types="cypress" />
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { leaveHullWorkspace, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Selection cohort context menu — ' + renderer, () => {
    const menuAction = '[role="menuitem"][aria-label="Save selection as cohort"]';
    const openView = (name: string) => {
      cy.get('[data-testid="app-view-menu-button"]').click();
      cy.contains('button[mat-menu-item]', new RegExp('^' + name + '$')).click();
    };
    const selected = () => cy.window().should((win: any) =>
      expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['A', 'C']));
    const preview = () => {
      cy.get('#hull-task-cohorts').should('have.attr', 'aria-selected', 'true');
      cy.get('#cohort-creation-method').should('have.value', 'selection');
      cy.get('#cohort-new-name').should('be.focused');
      cy.get('[aria-label="Selected record preview"]').should('contain.text', '2 original records selected');
      selected();
    };
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear(); waitForHullNetwork();
      // Shared fixture selection and coordinates; context actions below remain real UI interactions.
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.forEach((node, index) => {
          node.selected = ['A', 'C'].includes(node.id); node.Latitude = 45 + index * .2; node.Longitude = -73 + index * .2;
        });
        common.session.data.nodeFields.push('Latitude', 'Longitude');
        Object.assign(common.session.style.widgets, { 'map-field-lat': 'Latitude', 'map-field-lon': 'Longitude',
          'map-basemap-show': false, 'map-satellite-show': false, 'map-collapsing-on': false,
          'map-countries-show': false, 'map-states-show': false, 'map-counties-show': false });
        (common.session.data.nodeFilteredValues || []).forEach(node => node.selected = ['A', 'C'].includes(node.id));
        win.$(win.document).trigger('node-selected'); common.visuals.microbeTrace.hulls.configure();
      });
    });
    afterEach(() => {
      // The keyboard case leaves a deliberate draft; clear it before Cypress navigates away.
      cy.window({ log: false }).then((win: any) => {
        const drafts = win.commonService?.visuals.microbeTrace?.analyticalDrafts;
        if (!drafts) return;
        drafts.decide('cancel');
        if (drafts.hasChanges) { const clearing = drafts.request('reload'); drafts.decide('discard'); return clearing; }
      });
    });
    it('opens the preview from a network record menu without replacing the selection or saving automatically', () => {
      cy.window().then((win: any) => {
        const view = win.commonService.visuals.twoD;
        const point = view.sigmaActive
          ? view.sigmaRenderer.getRenderer().graphToViewport(view.sigmaRenderer.getGraph().getNodeAttributes('B'))
          : view.cy.getElementById('B').renderedPosition();
        return cy.get(view.sigmaActive ? '#sigma-network' : '#cy').rightclick(point.x, point.y);
      });
      cy.get('#context-menu').should('be.visible').and('contain.text', 'Copy ID');
      selected(); cy.get('[data-testid="twod-save-selection-cohort"]').click(); preview();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.state.cohorts).to.have.length(0));
      cy.get('#cohort-new-name').type('Network selection');
      cy.get('[data-testid="cohort-create"]').contains('button', /^Create from selection$/).click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.state.cohorts[0].nodeIds).to.deep.equal(['A', 'C']));
    });
    it('preserves the shared selection when another table row is right-clicked and supports keyboard activation', () => {
      openView('Table');
      const row = () => cy.get('TableComponent .p-datatable-tbody tr').filter((_, element) =>
        [...element.querySelectorAll('td')].some(cell => cell.textContent.trim() === 'B'));
      row().rightclick(); selected(); cy.get(menuAction).click(); preview();
      cy.get('#cohort-new-name').type('Retained selection name').should('have.value', 'Retained selection name');
      leaveHullWorkspace();
      cy.get('.lm_tab[title="Table"] .lm_title').click();
      row().focus().trigger('keydown', { key: 'F10', shiftKey: true });
      cy.get('[role="menu"][aria-label="Selected record actions"]').should('be.focused');
      cy.press(Cypress.Keyboard.Keys.HOME);
      cy.get('[role="menu"][aria-label="Selected record actions"]').should('have.attr', 'aria-activedescendant').and('not.be.empty');
      cy.press(Cypress.Keyboard.Keys.ENTER);
      preview(); cy.get('#cohort-new-name').should('have.value', 'Retained selection name');
    });
    it('opens from a map marker and works with 2D closed', () => {
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click(); openView('Map');
      cy.get('MapComponent .leaflet-marker-icon', { timeout: 30000 }).first().rightclick();
      selected(); cy.get(menuAction).click(); preview();
      cy.get('.lm_tab[title="2D Network"]').should('not.exist');
    });
  });
});
