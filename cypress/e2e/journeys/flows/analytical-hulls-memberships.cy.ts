/// <reference types="cypress" />
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { setVisibleTableColumns, setTableFilterValue, clearTableFilterValue,
  assertTableVisibleRowCount, openTableExportDialog, selectTableDataset } from '../../../support/table-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Saved cohort membership across views — ' + renderer, () => {
    const openView = (name: string) => {
      cy.get('[data-testid="app-view-menu-button"]').click();
      cy.contains('button[mat-menu-item]', new RegExp('^' + name + '$')).click();
    };
    const recordRow = (id: string) => cy.get('TableComponent .p-datatable-tbody tr').filter((_, row) =>
      [...row.querySelectorAll('td')].some(cell => cell.textContent.trim() === id));
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear(); waitForHullNetwork();
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.createLocalCohort('January collection', ['A', 'B']); h.createLocalCohort('Priority review', ['A', 'C']);
      });
      waitForHullNetwork();
    });
    it('offers an optional Nodes column, shows all memberships, filters and exports it with 2D closed', () => {
      openView('Table');
      cy.get('TableComponent .p-datatable-thead tr').first().should('not.contain.text', 'Cohorts');
      setVisibleTableColumns(['Id', 'Cohorts']);
      recordRow('A').find('[role="listitem"]').should('have.length', 2);
      recordRow('B').should('contain.text', 'January collection').and('not.contain.text', 'Priority review');
      recordRow('D').should('contain.text', 'None');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      setTableFilterValue('Cohorts', 'Priority review'); assertTableVisibleRowCount(2);
      const name = 'cohort-memberships-' + renderer + '-' + Date.now();
      openTableExportDialog(); cy.get('@tableExport').find('input[type="text"]').clear().type(name);
      cy.get('@tableExport').contains('button', /^Export$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/' + name + '.csv', 'utf8', { timeout: 20000 })
        .should('contain', 'Cohorts').and('contain', 'January collection').and('contain', 'Priority review');
      clearTableFilterValue('Cohorts'); assertTableVisibleRowCount(4);
      selectTableDataset('Link');
      cy.window().should((win: any) => expect(win.commonService.visuals.tableComp.SelectedTableData.availableColumns
        .some(option => option.value.derived === 'analytical-cohorts')).to.equal(false));
      selectTableDataset('Node'); recordRow('A').find('[role="listitem"]').should('have.length', 2);
    });
    it('refreshes labels and active membership filters after saved edits, deletion and Undo without changing selection', () => {
      openView('Table'); setVisibleTableColumns(['Id', 'Cohorts']); setTableFilterValue('Cohorts', 'Priority review');
      assertTableVisibleRowCount(2);
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls, previous = h.state.cohorts.find(cohort => cohort.name === 'Priority review');
        h.updateLocalCohort({ ...previous, nodeIds: ['C'] }, previous);
      });
      assertTableVisibleRowCount(1); recordRow('C').should('contain.text', 'Priority review');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.undoCohortChange());
      assertTableVisibleRowCount(2);
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.deleteLocalCohort(h.state.cohorts.find(cohort => cohort.name === 'Priority review'));
      });
      cy.get('TableComponent [role="listitem"]').should('not.exist');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.undoCohortChange());
      assertTableVisibleRowCount(2);
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal([]));
    });
    it('shows the same memberships and colours in record attributes and Map tooltips', () => {
      // Keep fixture records clear of the floating network-statistics overlay.
      cy.window().then((win: any) => {
        const view = win.commonService.visuals.twoD;
        if (view.sigmaActive) {
          const renderer = view.sigmaRenderer.getRenderer(), camera = renderer.getCamera();
          camera.cancelAnimation();
          camera.setState({ ratio: camera.getState().ratio * 2 });
          // Coordinate conversion and hit testing must use the same rendered camera frame.
          renderer.refresh({ schedule: false });
        }
        else { view.cy.zoom(view.cy.zoom() * .5); view.cy.center(); }
      });
      cy.window().then((win: any) => {
        const view = win.commonService.visuals.twoD;
        const point = view.sigmaActive ? view.sigmaRenderer.getRenderer().graphToViewport(view.sigmaRenderer.getGraph().getNodeAttributes('A'))
          : view.cy.getElementById('A').renderedPosition();
        return cy.get(view.sigmaActive ? '#sigma-network' : '#cy').rightclick(point.x, point.y);
      });
      cy.get('#context-menu').should('be.visible');
      cy.get('#viewAttributes').click();
      cy.get('[data-testid="record-cohort-memberships"]').should('contain.text', 'January collection').and('contain.text', 'Priority review')
        .find('[role="listitem"]').should('have.length', 2);
      cy.get('body').type('{esc}');
      cy.get('#network-attribute-table').should('not.exist');
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.forEach((node, index) => { node.Latitude = 45 + index * .2; node.Longitude = -73 + index * .2; });
        common.session.data.nodeFields.push('Latitude', 'Longitude');
        Object.assign(common.session.style.widgets, { 'map-field-lat': 'Latitude', 'map-field-lon': 'Longitude',
          'map-node-tooltip-variable': '_id', 'map-basemap-show': false, 'map-satellite-show': false,
          'map-collapsing-on': false, 'map-countries-show': false, 'map-states-show': false, 'map-counties-show': false });
      });
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click(); openView('Map');
      cy.get('MapComponent .leaflet-marker-icon', { timeout: 30000 }).first().trigger('mouseover');
      cy.get('#mapTooltip [aria-label="Cohort memberships"]').should('exist');
      cy.get('#mapTooltip .analytical-cohort-membership-dot').should('have.css', 'background-color', 'rgb(154, 69, 186)');
    });
  });
});
