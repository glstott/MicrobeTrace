/// <reference types="cypress" />
import { hullField, openHullWorkspace, leaveHullWorkspace, waitForHullNetwork as ready, hullResults, hullGroups, hullComparison, hullConfiguration, cohortCreate, cohortImport, cohortEdit, cohortLibrary, hullAction, hullExport } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Hulls unsaved work — ' + renderer, () => {
    const panel = '[data-testid="hull-inspector"]';
    const warning = '#analytical-draft-warning .p-dialog';
    const save = '#session-stash-modal .p-dialog';
    const openSave = (name: string) => {
      leaveHullWorkspace();
      cy.get('[data-testid="app-file-menu-button"]').click();
      cy.contains('button[mat-menu-item]', /^Save$/).click();
      cy.get(save).should('be.visible');
      cy.get('#stash-name').clear().type(name, { delay: 0 });
      cy.get('#save-file-compress').uncheck();
      cy.get('#stash-data').click();
      cy.get(warning).should('be.visible');
    };
    const reloadMenu = () => {
      cy.get('#top-toolbar').contains('button', 'Window').click();
      cy.contains('button[mat-menu-item]', /^Reload$/).click();
      cy.get(warning).should('be.visible');
    };
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear(); ready();
      openHullWorkspace();
      hullGroups();
      hullGroups();
      cy.get('#hull-group-by').select('Category'); ready();
      cy.get(panel).contains('.group-row button', 'G').click();
      cohortCreate('group');
      cy.get('#cohort-new-name').type('Study');
      cy.get(panel).contains('button', 'Copy inspected group').click();
      cy.get('#cohort-name').clear().type('Unsaved study');
    });
    afterEach(() => {
      // Clear this test's temporary drafts before Cypress navigates to its next fixture.
      cy.window({ log: false }).then((win: any) => {
        const drafts = win.commonService?.visuals.microbeTrace?.analyticalDrafts;
        if (!drafts) return;
        drafts.decide('cancel');
        if (drafts.hasChanges) { const clearing = drafts.request('reload'); drafts.decide('discard'); return clearing; }
      });
    });

    it('keeps a cohort draft after cancelling a save and focuses it when Review is chosen', () => {
      openSave('draft-cancel-' + renderer);
      cy.get(warning).should('contain.text', '1 unsaved cohort draft');
      cy.get(warning).contains('button', /^Cancel$/).click();
      cy.get(warning).should('not.exist'); cy.get(save).should('be.visible');
      cy.get('#stash-data').click();
      cy.get(warning).contains('button', 'Review changes').click();
      cy.get(save).should('not.exist'); cy.get(panel).should('be.visible');
      cy.get('#cohort-name').should('have.value', 'Unsaved study').and('be.focused');
      cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.state.cohorts[0].name).to.equal('Study'); expect(hulls.cohortDrafts.size).to.equal(1);
      });
    });

    it('downloads applied data only and retains cohort and summary drafts after confirming a save', () => {
      hullConfiguration();
      hullConfiguration('Dates');
      hullField('hull-date-field', 'Date');
      const name = 'draft-applied-' + renderer + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      openSave(name);
      cy.get(warning).should('contain.text', 'unapplied summary settings');
      cy.get(warning).contains('button', 'Save applied changes').click();
      cy.readFile(path, 'utf8').should(text => {
        const state = JSON.parse(String(text)).session.state.analyticalHulls;
        expect(state.cohorts[0].name).to.equal('Study'); expect(state.config.dateField).to.equal('');
      });
      cy.window().should((win: any) => {
        const app = win.commonService.visuals.microbeTrace;
        expect(app.analyticalDrafts.hasChanges).to.equal(true);
        expect([...app.hulls.cohortDrafts.values()][0].name).to.equal('Unsaved study');
        expect(app.analyticalGroupsPanel.draftConfig.dateField).to.equal('Date');
        expect(app.hulls.state.config.dateField).to.equal('');
      });
    });

    it('waits for replacement consent and preserves the session on Cancel and Review before explicit discard', () => {
      const path = Cypress.config('downloadsFolder') + '/replace-draft-' + renderer + '-' + Date.now() + '.microbetrace';
      let owner: any;
      cy.window().then((win: any) => {
        owner = win.commonService.session;
        cy.writeFile(path, win.commonService.visuals.microbeTrace.buildSessionStash());
      });
      leaveHullWorkspace();
      const load = () => cy.get('#data-files1').invoke('val', '').selectFile(path, { force: true });
      const preserved = () => cy.window().should((win: any) => {
        expect(win.commonService.session).to.equal(owner);
        expect(win.commonService.session.data.nodes.length).to.equal(4);
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.cohortDrafts.size).to.equal(1); expect(hulls.state.cohorts[0].name).to.equal('Study');
      });
      load(); cy.get(warning).should('contain.text', 'Replacing the session'); preserved();
      // An unforced click also proves that the loading indicator does not cover the decision.
      cy.get(warning).contains('button', /^Cancel$/).click(); cy.get(warning).should('not.exist'); preserved();
      load(); cy.get(warning).contains('button', 'Review changes').click();
      cy.get('#cohort-name').should('have.value', 'Unsaved study').and('be.focused'); preserved();
      leaveHullWorkspace(); load();
      cy.get(warning).contains('button', 'Discard and continue').click();
      waitForProcessingDialogToClear(); ready();
      cy.window().should((win: any) => {
        const app = win.commonService.visuals.microbeTrace;
        expect(win.commonService.session).not.to.equal(owner);
        expect(win.commonService.session.data.nodes.length).to.equal(4);
        expect(app.hulls.state.cohorts[0].name).to.equal('Study'); expect(app.analyticalDrafts.hasChanges).to.equal(false);
      });
    });

    it('protects summary drafts on reload, focuses Review, and reloads cleanly after explicit discard', () => {
      cy.get(panel).contains('button', 'Discard cohort draft').click();
      hullConfiguration();
      hullConfiguration('Dates');
      hullField('hull-date-field', 'Date');
      leaveHullWorkspace(); reloadMenu();
      cy.get(warning).should('contain.text', 'Reloading').and('contain.text', 'unapplied summary settings');
      cy.get(warning).contains('button', /^Cancel$/).click();
      cy.window().should((win: any) => {
        expect(win.commonService.session.data.nodes.length).to.equal(4);
        expect(win.commonService.visuals.microbeTrace.analyticalGroupsPanel.draftConfig.dateField).to.equal('Date');
      });
      reloadMenu(); cy.get(warning).contains('button', 'Review changes').click();
      cy.get('#hull-counting-unit').should('be.focused');
      hullConfiguration('Dates');
      cy.get('#hull-date-field').invoke('text').should(text => expect(text.trim()).to.equal('Date'));
      cy.window().then((win: any) => {
        const event = new win.Event('beforeunload', { cancelable: true });
        win.dispatchEvent(event); expect(event.defaultPrevented).to.equal(true);
      });
      leaveHullWorkspace(); reloadMenu(); cy.get(warning).contains('button', 'Discard and continue').click();
      cy.get('#fileDropRef').should('exist');
      cy.get('[data-testid="app-sample-dataset-button"]').should('be.visible');
      cy.window().should((win: any) => {
        expect(win.commonService.session.data.nodes.length).to.equal(0);
        expect(win.commonService.visuals.microbeTrace.analyticalDrafts.hasChanges).to.equal(false);
      });
    });
  });
});
