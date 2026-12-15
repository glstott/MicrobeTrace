/// <reference types="cypress" />
import * as Papa from 'papaparse';
import { hullField, hullConfiguration, hullExport, hullResults, openHullWorkspace, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { prepareDownload } from '../../../support/download-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Hulls export jobs — ' + renderer, () => {
    const status = '[data-testid="hull-export-status"]';
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear(); waitForHullNetwork();
      openHullWorkspace(); cy.get('#hull-group-by').select('Category');
    });

    it('cancels collection from the keyboard without downloading, then exports a fixed selection snapshot', () => {
      let release: (() => void) | undefined;
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls, original = h.resolvedSummary.bind(h);
        cy.stub(h, 'resolvedSummary').callsFake((id: string) => new win.Promise((resolve: (summary: any) => void) => {
          release = () => original(id).then(resolve);
        }));
        cy.spy(win.URL, 'createObjectURL').as('objectURL');
      });
      hullExport('JSON', 'all groups');
      cy.get(status).should('contain.text', 'Exporting all groups').and('contain.text', '0/1 groups collected');
      cy.wrap(null).should(() => expect(release, 'assessment wait reached').to.be.a('function'));
      cy.focused().should('have.text', 'Cancel export');
      cy.window().then(win => win.focus());
      cy.get(status).contains('button', 'Cancel export').focus().should('be.focused'); cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get(status).should('contain.text', 'Export cancelled').and('not.have.attr', 'aria-busy', 'true');
      cy.focused().should('have.text', 'Dismiss'); cy.get('@objectURL').should('not.have.been.called');
      cy.then(() => release!());
      cy.window().then((win: any) => {
        release = undefined;
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.resolvedSummary.restore();
        h.nodes.forEach((node: any, id: string) => node.selected = id === 'A');
        const original = h.resolvedSummary.bind(h);
        cy.stub(h, 'resolvedSummary').callsFake((id: string) => new win.Promise((resolve: (summary: any) => void) => {
          release = () => original(id).then(resolve);
        }));
      });
      hullExport('JSON', 'all groups'); cy.get(status).should('contain.text', '0/1 groups collected');
      cy.wrap(null).should(() => expect(release, 'fresh assessment wait reached').to.be.a('function'));
      hullResults(); cy.get(status).should('be.visible');
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.nodes.forEach((node: any, id: string) => node.selected = id === 'B'); h.changes.next(); release!();
      });
      cy.get(status).should('contain.text', 'Export complete');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups.json').should((report: any) => {
        expect(report.groups).to.have.length(1); expect(report.groups[0].selectedMemberIds).to.deep.equal(['A']);
        expect(report.exportScope).to.equal('all'); expect(report.capturedAt).to.be.a('string');
      });
    });

    it('cancels preparation, interrupts changed inputs, reports failure and allows retry', () => {
      cy.window().then((win: any) => {
        const inspector = win.commonService.visuals.microbeTrace.analyticalGroupsPanel;
        const factory = inspector.exportWorkerFactory.bind(inspector);
        // Hold only the finish message so the real worker remains in the preparing phase.
        cy.stub(inspector, 'exportWorkerFactory').callsFake(() => {
          const worker = factory(), post = worker.postMessage.bind(worker);
          cy.stub(worker, 'postMessage').callsFake((message: any) => {
            if (message.kind !== 'finish') post(message);
          });
          cy.spy(worker, 'terminate').as('terminateWorker'); return worker;
        });
        cy.spy(win.URL, 'createObjectURL').as('objectURL');
      });
      hullExport('CSV', 'all groups');
      cy.get(status).should('contain.text', 'Preparing download').find('progress').should('not.have.attr', 'value');
      cy.get(status).contains('button', 'Cancel export').click();
      cy.get(status).should('contain.text', 'Export cancelled');
      cy.get('@terminateWorker').should('have.been.calledOnce'); cy.get('@objectURL').should('not.have.been.called');
      hullExport('CSV', 'all groups'); cy.get(status).should('contain.text', 'Preparing download');
      hullConfiguration('Dates'); hullField('hull-date-field', 'Date');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      cy.get(status).should('contain.text', 'Export interrupted'); cy.get('@objectURL').should('not.have.been.called');
      cy.window().then((win: any) => {
        const inspector = win.commonService.visuals.microbeTrace.analyticalGroupsPanel;
        inspector.exportWorkerFactory.restore();
        cy.stub(inspector, 'exportWorkerFactory').throws(new Error('Export worker unavailable'));
      });
      hullExport('JSON', 'all groups'); cy.get(status).should('contain.text', 'Export failed').find('[role="alert"]').should('exist');
      cy.get('@objectURL').should('not.have.been.called');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.analyticalGroupsPanel.exportWorkerFactory.restore());
      hullExport('member CSV', 'all groups'); cy.get(status).should('contain.text', 'Export complete');
      cy.get('@objectURL').should('have.been.calledOnce');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-group-members.csv').should('contain', 'captured_at').and('contain', 'export_scope');
    });

    it('captures displayed Results before inspection changes and downloads table CSV through the same worker', () => {
      let finish: (() => void) | undefined, otherId = '';
      hullConfiguration('Missingness');
      cy.get('[aria-label="Missingness fields"]').contains('label', /^Exposure$/).find('input').check();
      cy.get('[data-testid="hull-apply-configuration"]').click();
      cy.window().then((win: any) => {
        const root = win.commonService.visuals.microbeTrace, inspector = root.analyticalGroupsPanel;
        otherId = root.hulls.createLocalCohort('Other', ['A']);
        const factory = inspector.exportWorkerFactory.bind(inspector);
        cy.stub(inspector, 'exportWorkerFactory').callsFake(() => {
          const worker = factory(), post = worker.postMessage.bind(worker);
          cy.stub(worker, 'postMessage').callsFake((message: any) => {
            if (message.kind === 'finish') finish = () => post(message); else post(message);
          }); return worker;
        });
      });
      hullResults(); cy.get('[data-testid="hull-results-tables"]').click(); cy.get('[aria-label="Inspect G"]').click();
      // A previous valid report must never satisfy verification of this export.
      cy.writeFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json', { exportScope: 'results', groupTable: { scope: 'all' } });
      prepareDownload('analytical-groups-results.json');
      cy.get('button[aria-label="Download displayed results (JSON)"]').click();
      cy.get(status).should('contain.text', 'Preparing download').and('contain.text', 'rows collected');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should('not.exist');
      cy.get('[data-testid="hull-result-sizes"]').contains('button', 'Table CSV').should('be.disabled');
      cy.get('[aria-label="Inspect Other"]').click();
      cy.get('.group-results h2').should('have.text', 'Other');
      cy.wrap(null).should(() => expect(finish, 'worker finish reached').to.be.a('function')); cy.then(() => finish!());
      cy.get(status).should('contain.text', 'Export complete');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
        expect(report.group).to.equal('G'); expect(report.summary.metrics.size.value).to.equal(4);
        expect(report.groupTable.rows).to.have.length(2); expect(report.groupTable.page).to.equal(1);
        expect(report.plots.find((plot: any) => plot.id === 'missingness').rows[0].value).to.equal(2);
        expect(report.exportScope).to.equal('results'); expect(report.capturedAt).to.be.a('string');
      });
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.analyticalGroupsPanel.exportWorkerFactory.restore());
      prepareDownload('analytical-groups-missingness.csv');
      cy.get('[data-testid="hull-result-missingness"]').contains('button', 'Table CSV').click();
      cy.get(status).should('contain.text', 'Export complete').and('contain.text', 'analytical-groups-missingness.csv');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-missingness.csv').should((text: string) => {
        const rows = Papa.parse<Record<string, string>>(text, { header: true }).data;
        expect(rows.find(row => row.label === 'Exposure')).to.include({ count: '0', total: '1', result: '0%' });
        expect(text).to.contain('captured_at').and.to.contain(otherId);
      });
    });

    it('cancels a Results table from another task, interrupts Results JSON on apply and permits a fresh download', () => {
      cy.window().then((win: any) => {
        const inspector = win.commonService.visuals.microbeTrace.analyticalGroupsPanel, factory = inspector.exportWorkerFactory.bind(inspector);
        cy.stub(inspector, 'exportWorkerFactory').callsFake(() => {
          const worker = factory(), post = worker.postMessage.bind(worker);
          cy.stub(worker, 'postMessage').callsFake((message: any) => { if (message.kind !== 'finish') post(message); });
          return worker;
        }); cy.spy(win.URL, 'createObjectURL').as('resultsObjectURL');
      });
      hullResults(); cy.get('[data-testid="hull-result-sizes"]').contains('button', 'Table CSV').click();
      cy.get(status).should('contain.text', 'Preparing download');
      cy.get('#hull-task-cohorts').click(); cy.get(status).should('be.visible').contains('button', 'Cancel export').click();
      cy.get(status).should('contain.text', 'Export cancelled'); cy.get('@resultsObjectURL').should('not.have.been.called');
      hullResults(); prepareDownload('analytical-groups-results.json'); cy.get('button[aria-label="Download displayed results (JSON)"]').click();
      cy.get(status).should('contain.text', 'Preparing download');
      hullConfiguration('Dates'); hullField('hull-date-field', 'Date'); cy.get('[data-testid="hull-apply-configuration"]').click();
      cy.get(status).should('contain.text', 'Export interrupted'); cy.get('@resultsObjectURL').should('not.have.been.called');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.analyticalGroupsPanel.exportWorkerFactory.restore());
      hullResults(); prepareDownload('analytical-groups-results.json'); cy.get('button[aria-label="Download displayed results (JSON)"]').click();
      cy.get(status).should('contain.text', 'Export complete'); cy.get('@resultsObjectURL').should('have.been.calledOnce');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should('have.property', 'exportScope', 'results');
    });
  });
});
