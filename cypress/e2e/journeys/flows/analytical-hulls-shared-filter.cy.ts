/// <reference types="cypress" />
import { cohortLibrary, leaveHullWorkspace, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { getTwoDNodeSnapshots } from '../../../support/twod-renderer-harness';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Shared cohort filter — ' + renderer, () => {
    const notice = () => cy.get('[data-testid="cohort-shared-filter"]');
    const visible = (ids: string[]) => cy.window().should((win: any) =>
      expect(win.commonService.getVisibleNodes().map((node: any) => node._id || node.id)).to.deep.equal(ids));
    const openView = (testId: string) => {
      leaveHullWorkspace();
      cy.get('[data-testid="app-view-menu-button"]').click(); cy.get('[data-testid="app-view-menu-' + testId + '"]').click();
    };
    const showOnly = (name: string, keyboard = false) => {
      cohortLibrary();
      const button = cy.get('[data-testid="cohort-manager"] button[aria-label="Use cohort ' + name + '"]');
      if (keyboard) {
        button.focus().should('be.focused').type('{enter}');
        cy.get('.p-menu-overlay [role="menu"]').should('be.focused');
        cy.press(Cypress.Keyboard.Keys.END); cy.press(Cypress.Keyboard.Keys.ENTER);
      } else { button.click(); cy.contains('[role="menuitem"]', /^Show only this cohort$/).click(); }
      notice().should('contain.text', name);
    };
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear(); waitForHullNetwork();
      cy.window().then((win: any) => {
        const common = win.commonService, h = common.visuals.microbeTrace.hulls;
        h.createLocalCohort('Priority review', ['B', 'C', 'Missing']);
        h.createLocalCohort('January', ['A', 'B']);
        h.state.config.dateField = 'Date'; h.configure();
        common.session.data.nodes.forEach((node: any, index: number) => { node.Latitude = 45 + index * .2; node.Longitude = -73 + index * .2; });
        common.session.data.nodeFields.push('Latitude', 'Longitude');
        Object.assign(common.session.style.widgets, { 'map-field-lat': 'Latitude', 'map-field-lon': 'Longitude',
          'map-basemap-show': false, 'map-satellite-show': false, 'map-collapsing-on': false,
          'map-countries-show': false, 'map-states-show': false, 'map-counties-show': false,
          'epiCurve-date-fields': ['Date', 'None', 'None'] });
        common.setNetworkSubsetFilterState({ node: { enabled: true, field: 'Case ID', operator: 'equals', value: 'C1' } });
      });
      visible(['A', 'B']);
    });

    it('filters linked views through the keyboard action and clears only the cohort restriction', () => {
      showOnly('Priority review', true); visible(['B']);
      notice().should('contain.text', '1 included / 2 loaded').and('contain.text', '1 unresolved');
      waitForHullNetwork();
      cy.window().should((win: any) => expect(getTwoDNodeSnapshots(win).map(node => node.id)).to.deep.equal(['B']));
      openView('table');
      cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data.map((node: any) => node._id || node.id)).to.deep.equal(['B']));
      openView('map'); cy.get('MapComponent .leaflet-marker-icon', { timeout: 30000 }).should('have.length', 1);
      openView('epi-curve');
      cy.window().should((win: any) => expect(win.commonService.visuals.epiCurve.vnodes.map((node: any) => node._id || node.id)).to.deep.equal(['B']));
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      notice().find('button').click(); notice().should('not.exist'); visible(['A', 'B']);
      cy.window().should((win: any) => expect(win.commonService.session.state.networkSubsetFilter.node.value).to.equal('C1'));
    });

    it('follows saved edits and deletion without widening, and recovers through Undo', () => {
      showOnly('Priority review'); visible(['B']);
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls, cohort = h.state.cohorts.find((value: any) => value.name === 'Priority review');
        h.updateLocalCohort({ ...cohort, name: 'Revised priority', nodeIds: ['A'] }, cohort);
      });
      visible(['A']); notice().should('contain.text', 'Revised priority');
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls; h.deleteLocalCohort(h.state.cohorts.find((value: any) => value.name === 'Revised priority'));
      });
      visible([]); notice().should('contain.text', 'unavailable');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.undoCohortChange());
      visible(['A']); notice().should('not.contain.text', 'unavailable');
    });

    it('persists the exact shared filter through a session save and restore', () => {
      showOnly('Priority review'); visible(['B']);
      const name = 'shared-cohort-' + renderer + '-' + Date.now();
      leaveHullWorkspace();
      saveSessionFromFileMenu(name);
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      cy.readFile(path, 'utf8').then(text => {
        expect(JSON.parse(String(text)).session.state.analyticalCohortFilter.label).to.equal('Priority review');
        cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
        cy.get('#fileDropRef').selectFile(path, { force: true }); waitForProcessingDialogToClear();
        notice().should('contain.text', 'Priority review'); visible(['B']);
        notice().find('button').click(); visible(['A', 'B']);
      });
    });
  });
});
