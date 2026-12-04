/// <reference types="cypress" />
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { cohortLibrary, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { openTableExportDialog, selectTableDataset } from '../../../support/table-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Open saved cohorts in existing views — ' + renderer, () => {
    const scope = (tag: string) => cy.get(tag + ' [data-testid="cohort-view-scope"]');
    const open = (cohort: string, view: string, keyboard = false) => {
      cohortLibrary();
      const button = cy.get('[data-testid="cohort-manager"] button[aria-label="Use cohort ' + cohort + '"]');
      if (keyboard) {
        // cy.press sends keydown/up here without the native button's activation click.
        button.focus().should('be.focused').type('{enter}');
        cy.get('.p-menu-overlay [role="menu"]').should('be.focused');
        cy.press(Cypress.Keyboard.Keys.HOME);
        cy.get('.p-menu-overlay [role="menu"]').should('have.attr', 'aria-activedescendant').and('not.be.empty');
        cy.press(Cypress.Keyboard.Keys.ENTER);
      } else {
        button.click();
        cy.contains('[role="menuitem"]', new RegExp('^Open in ' + view + '$')).click();
      }
      cy.get('.lm_tab[title="' + view + '"]').should('have.class', 'lm_active');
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
        h.createLocalCohort('January collection', ['A', 'B']); h.createLocalCohort('Priority review', ['A', 'C']);
        h.state.config.dateField = 'Date'; h.configure();
        common.session.data.nodes.forEach((node: any, index: number) => { node.Latitude = 45 + index * .2; node.Longitude = -73 + index * .2; });
        common.session.data.nodeFields.push('Latitude', 'Longitude');
        Object.assign(common.session.style.widgets, { 'map-field-lat': 'Latitude', 'map-field-lon': 'Longitude',
          'map-basemap-show': false, 'map-satellite-show': false, 'map-collapsing-on': false,
          'map-countries-show': false, 'map-states-show': false, 'map-counties-show': false });
      });
    });
    it('opens independent scopes without changing shared filters or selection, and exports scoped Table data', () => {
      open('January collection', 'Table', true);
      scope('TableComponent').should('contain.text', 'January collection').and('contain.text', '2 loaded original records');
      cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data.map((row: any) => row._id || row.id)).to.deep.equal(['A', 'B']));
      const filename = 'scoped-cohort-' + renderer + '-' + Date.now();
      openTableExportDialog(); cy.get('@tableExport').find('input[type="text"]').clear().type(filename);
      cy.get('@tableExport').contains('button', /^Export$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/' + filename + '.csv', 'utf8')
        .should('contain', ',A,').and('contain', ',B,').and('not.contain', ',C,').and('not.contain', ',D,');
      selectTableDataset('Link');
      cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data).to.have.length(1));
      selectTableDataset('Cluster');
      cy.window().should((win: any) => {
        const rows = win.commonService.visuals.tableComp.SelectedTableData.data;
        expect(rows).to.have.length(1); expect(rows[0].nodes).to.equal(2); expect(rows[0].links).to.equal(1);
      });
      open('Priority review', 'Map'); scope('MapComponent').should('contain.text', 'Priority review');
      cy.get('MapComponent .leaflet-marker-icon', { timeout: 30000 }).should('have.length', 2);
      cy.window().should((win: any) => expect(win.commonService.visuals.gisMap.nodes.map((node: any) => node.id)).to.deep.equal(['A', 'C']));
      open('January collection', 'Epi Curve'); scope('app-timeline-component').should('contain.text', 'January collection');
      cy.window().should((win: any) => {
        const common = win.commonService, curve = common.visuals.epiCurve;
        expect(curve.SelectedDateFieldVariable).to.equal('Date'); expect(curve.vnodes.map((node: any) => node.id)).to.deep.equal(['A', 'B']);
        expect(common.getVisibleNodes()).to.have.length(4); expect(common.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal([]);
        expect(common.session.state.analyticalCohortViews.Map.label).to.equal('Priority review');
        expect(common.session.data.nodes.every((node: any) => typeof node.Date === 'string')).to.equal(true);
      });
      cy.get('#epiCurveSVG .epiCurve-epi-curve rect').should(rects =>
        expect([...rects].reduce((sum, rect: any) => sum + rect.__data__.length, 0)).to.equal(2));
      scope('app-timeline-component').contains('button', 'Clear cohort scope').click();
      scope('app-timeline-component').should('not.exist');
      cy.window().should((win: any) => {
        expect(win.commonService.visuals.epiCurve.vnodes).to.have.length(4);
        expect(win.commonService.session.state.analyticalCohortViews.Table.label).to.equal('January collection');
      });
    });
    it('follows applied cohort edits, stays empty after deletion, restores with Undo and survives a session save', () => {
      open('January collection', 'Table');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls, old = h.state.cohorts.find((cohort: any) => cohort.name === 'January collection');
        h.updateLocalCohort({ ...old, name: 'Revised collection', nodeIds: ['B'] }, old);
      });
      scope('TableComponent').should('contain.text', 'Revised collection');
      cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data.map((row: any) => row._id || row.id)).to.deep.equal(['B']));
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls; h.deleteLocalCohort(h.state.cohorts.find((cohort: any) => cohort.name === 'Revised collection'));
      });
      scope('TableComponent').should('contain.text', 'unavailable');
      cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data).to.have.length(0));
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.undoCohortChange());
      scope('TableComponent').should('contain.text', '1 loaded original record').and('not.contain.text', 'unavailable');
      const filename = 'cohort-scope-roundtrip-' + renderer + '-' + Date.now();
      saveSessionFromFileMenu(filename);
      const path = Cypress.config('downloadsFolder') + '/' + filename + '.microbetrace';
      cy.readFile(path, 'utf8').then(text => {
        expect(JSON.parse(String(text)).session.state.analyticalCohortViews.Table.label).to.equal('Revised collection');
        cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
        cy.get('#fileDropRef').selectFile(path, { force: true }); waitForProcessingDialogToClear();
        cy.get('.lm_tab[title="Table"] .lm_title').click();
        scope('TableComponent').should('contain.text', 'Revised collection');
        cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data.map((row: any) => row._id || row.id)).to.deep.equal(['B']));
        scope('TableComponent').contains('button', 'Clear cohort scope').click();
        cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.data).to.have.length(4));
      });
    });
  });
});
