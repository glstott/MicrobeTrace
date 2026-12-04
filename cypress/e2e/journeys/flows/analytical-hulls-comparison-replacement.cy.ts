/// <reference types="cypress" />
import { openHullWorkspace, leaveHullWorkspace, revealHullControl, hullResults, hullGroups, hullComparison, hullConfiguration, cohortCreate, cohortImport, cohortEdit, cohortLibrary, hullAction, hullExport } from '../../../support/analytical-hulls-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { getTwoDNodeSnapshots } from '../../../support/twod-renderer-harness';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical hull comparison replacement — ' + renderer, () => {
    const panel = '[data-testid="hull-inspector"]';
    const comparison = '[aria-label="Group comparison"]';
    const replacement = '[data-testid="hull-comparison-replacement"]';
    const columns = '.comparison[aria-label="Comparison columns"]';
    const ready = () => cy.window().should((win: any) => {
      expect(win.commonService.visuals.twoD.isRendererReady()).to.equal(true);
    });
    const openGroups = () => {
      openHullWorkspace();
      cy.get(panel).should('be.visible').and('have.attr', 'aria-label', 'Analytical Hulls');
      cy.get(panel).find('h2').should('have.text', 'Analytical Hulls');
      hullGroups();
    };
    const compareGroup = (label: string) => {
      hullGroups();
      cy.get('[data-testid="hull-search"]').clear().type(label);
      cy.get(panel).contains('.group-row button', label).parent().find('input[type=checkbox]').check();
    };
    const unresolvedCard = () => { hullComparison(); return cy.get(comparison).contains('.compare-column h4', 'Cluster 1').closest('article'); };
    const chooseFollowUp = (included = 2) => {
      hullComparison();
      cy.get('#hull-replacement-search').type('{selectall}{backspace}').should('have.value', '');
      cy.get('#hull-replacement-search').type('import:follow').should('have.value', 'import:follow');
      cy.get('#hull-replacement-results').should('contain.text', '1 matching groups');
      cy.get('#hull-replacement-group option').should('have.length', 2).last().then(option => {
        cy.get('#hull-replacement-group').select(String(option.val()));
      });
      cy.get('[data-testid="hull-replacement-preview"]').should('contain.text', 'Follow-up')
        .and('contain.text', included + ' included / 2 loaded original records');
    };
    const prepareUnresolvedCluster = () => {
      compareGroup('Study');
      hullGroups();
      cy.get('#hull-group-by').select('cluster'); ready();
      compareGroup('Cluster 1');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.twoD.hulls;
        cy.wrap({ previous: hulls.groups.find(group => group.label === 'Cluster 1').id,
          study: hulls.groups.find(group => group.label === 'Study').id,
          follow: hulls.groups.find(group => group.label === 'Follow-up').id }).as('references');
      });
      hullGroups();
      cy.get('#hull-group-by').select('Category'); ready();
      unresolvedCard().should('contain.text', 'Unresolved group').and('contain.text', 'Choose a current replacement');
    };
    const saveAndReopen = (suffix: string) => {
      const name = 'hull-replacement-' + renderer + '-' + suffix + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      leaveHullWorkspace(); saveSessionFromFileMenu(name);
      cy.readFile(path, 'utf8').then(text => {
        const saved = JSON.parse(String(text));
        cy.wrap(saved.session.state.analyticalHulls).as('savedHullState');
      });
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef', { timeout: 15000 }).selectFile(path, { force: true });
      waitForProcessingDialogToClear(); ready(); openGroups();
    };
    const analysisSnapshot = (win: any) => {
      const hulls = win.commonService.visuals.twoD.hulls;
      return JSON.parse(JSON.stringify({ config: hulls.state.config, compared: hulls.state.compared,
        labels: hulls.state.comparisonLabels, collapsed: hulls.state.collapsed, locked: hulls.state.locked,
        inspected: hulls.inspectedId, camera: win.commonService.visuals.twoD.getRendererViewState(),
        nodes: getTwoDNodeSnapshots(win).map(node => ({ id: node.id, x: node.x, y: node.y })),
        selected: win.commonService.session.data.nodes.filter(node => node.selected).map(node => node._id).sort() }));
    };

    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch', { timeout: 20000 }).should('not.be.disabled').click({ force: true });
      waitForProcessingDialogToClear(); ready(); openGroups();
      cohortImport();
      cy.get('#cohort-file').selectFile({
        contents: Cypress.Buffer.from('cohort_id,cohort_name,member_id\nstudy,Study,A\nstudy,Study,B\nstudy,Study,C\nstudy,Study,D\nfollow,Follow-up,B\nfollow,Follow-up,C\nmissing,Missing references,unknown\n'),
        fileName: 'replacement-cohorts.csv', mimeType: 'text/csv',
      }, { force: true });
      revealHullControl(cy.get(panel).contains('Preview: replacement-cohorts.csv')).should('be.visible');
      cy.get(panel).contains('button', 'Apply cohort import').click(); ready();
    });

    it('previews, cancels and explicitly replaces one comparison in place without changing the analysis', () => {
      prepareUnresolvedCluster();
      hullGroups();
      cy.get('[data-testid="hull-search"]').clear().type('Study');
      cy.get(panel).contains('.group-row button', 'Study').click();
      hullAction('Select included').click();
      hullAction('Lock layout').click();
      cy.window().then((win: any) => cy.wrap(analysisSnapshot(win)).as('beforeReplacement'));
      unresolvedCard().contains('button', 'Choose replacement').scrollIntoView().click();
      cy.get('#hull-replacement-search').should('be.focused');
      cy.get('#hull-replacement-group').should('have.value', '');
      cy.get(replacement).contains('button', /^Replace comparison$/).should('be.disabled');
      cy.get('#hull-replacement-group').find('option').should(options => {
        expect([...options].map(option => option.textContent).join(' ')).not.to.contain('Study');
      });
      cy.get('#hull-replacement-search').type('no-such-group');
      cy.get('#hull-replacement-results').should('contain.text', '0 matching groups');
      cy.get(replacement).should('contain.text', 'Try a different search');
      cy.get(replacement).contains('button', /^Replace comparison$/).should('be.disabled');
      chooseFollowUp();
      cy.get(replacement).contains('button', 'Cancel replacement').click();
      cy.get(replacement).should('not.exist'); cy.get(columns).should('be.focused');
      cy.get('@beforeReplacement').then(before => cy.window().should((win: any) => expect(analysisSnapshot(win)).to.deep.equal(before)));
      unresolvedCard().contains('button', 'Choose replacement').scrollIntoView().click(); chooseFollowUp();
      cy.get(replacement).contains('button', /^Replace comparison$/).click();
      cy.get(replacement).should('not.exist'); cy.get(columns).should('be.focused');
      cy.get('@references').then((refs: any) => {
        cy.window().should((win: any) => {
          const hulls = win.commonService.visuals.twoD.hulls;
          expect(hulls.state.compared).to.deep.equal([refs.study, refs.follow]);
          expect(hulls.state.comparisonLabels).not.to.have.property(refs.previous);
        });
        cy.get('@beforeReplacement').then((before: any) => cy.window().should((win: any) => {
          const after = analysisSnapshot(win);
          expect({ ...after, compared: before.compared, labels: before.labels }).to.deep.equal(before);
        }));
      });
      hullComparison();
      cy.get(comparison).find('.compare-column h4').should(headings => {
        expect([...headings].map(heading => heading.textContent.trim())).to.deep.equal(['Study', 'Follow-up']);
      });
    });

    it('supports keyboard entry, tab navigation and spacebar activation with focus restored afterward', () => {
      prepareUnresolvedCluster();
      cy.window().then(win => win.focus());
      unresolvedCard().contains('button', 'Choose replacement').scrollIntoView().focus().should('be.focused');
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('#hull-replacement-search').should('be.focused').type('import:follow');
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get('#hull-replacement-group').should('be.focused').find('option').last().then(option => {
        cy.get('#hull-replacement-group').select(String(option.val())).focus();
      });
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get(replacement).contains('button', /^Replace comparison$/).should('be.focused');
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get(replacement).should('not.exist'); cy.get(columns).should('be.focused');
      cy.get('@references').then((refs: any) => cy.window().should((win: any) => {
        expect(win.commonService.visuals.twoD.hulls.state.compared).to.deep.equal([refs.study, refs.follow]);
      }));
    });

    it('clears a stale cluster choice after filtering and closes the picker when the original group returns', () => {
      hullGroups();
      cy.get('#hull-group-by').select('Category'); ready(); compareGroup('G');
      cy.window().then((win: any) => cy.wrap(win.commonService.visuals.twoD.hulls.state.compared[0]).as('previousId'));
      hullGroups();
      cy.get('#hull-group-by').select('cluster'); ready();
      hullComparison();
      cy.get(comparison).contains('button', 'Choose replacement').scrollIntoView().click();
      cy.get('#hull-replacement-search').type('Cluster 1');
      cy.get('#hull-replacement-group option').last().then(option => cy.get('#hull-replacement-group').select(String(option.val())));
      cy.get('[data-testid="hull-replacement-preview"]').should('contain.text', '4 included / 4 loaded');
      cy.window().then((win: any) => win.commonService.setNetworkSubsetFilterState({
        node: { enabled: true, field: 'Case ID', operator: 'equals', value: 'C1' },
        link: { enabled: false, field: 'None', operator: 'contains', value: '' },
      })); ready();
      cy.get('[data-testid="hull-scope-details"]').should('contain.text', '2 included / 4 loaded');
      cy.get('#hull-replacement-group').should('have.value', '');
      cy.get('[data-testid="hull-replacement-preview"]').should('not.exist');
      cy.get(replacement).contains('button', /^Replace comparison$/).should('be.disabled');
      cy.get('@previousId').then(id => cy.window().should((win: any) => {
        expect(win.commonService.visuals.twoD.hulls.state.compared).to.deep.equal([id]);
      }));
      chooseFollowUp(1);
      hullGroups();
      cy.get('#hull-group-by').select('Category'); ready();
      cy.get(replacement).should('not.exist');
      hullComparison();
      cy.get(comparison).find('.compare-column').should('have.length', 1).and('not.contain.text', 'Unresolved group');
      cy.get('@previousId').then(id => cy.window().should((win: any) => {
        expect(win.commonService.visuals.twoD.hulls.state.compared).to.deep.equal([id]);
      }));
    });

    it('preserves unresolved labels and explicit replacements through real session save and reopen', () => {
      prepareUnresolvedCluster(); saveAndReopen('unresolved');
      cy.get('@references').then((refs: any) => {
        cy.get('@savedHullState').then((saved: any) => {
          expect(saved.compared).to.deep.equal([refs.study, refs.previous]);
          expect(saved.comparisonLabels[refs.previous]).to.equal('Cluster 1');
        });
        cy.window().should((win: any) => {
          const hulls = win.commonService.visuals.twoD.hulls;
          expect(hulls.state.compared).to.deep.equal([refs.study, refs.previous]);
          expect(hulls.byId.has(refs.previous)).to.equal(false);
        });
      });
      unresolvedCard().should('contain.text', 'Unresolved group');
      unresolvedCard().contains('button', 'Choose replacement').scrollIntoView().click(); chooseFollowUp();
      cy.get(replacement).contains('button', /^Replace comparison$/).click();
      saveAndReopen('replaced');
      cy.get('@references').then((refs: any) => {
        cy.get('@savedHullState').then((saved: any) => {
          expect(saved.compared).to.deep.equal([refs.study, refs.follow]);
          expect(saved.comparisonLabels).not.to.have.property(refs.previous);
          expect(saved.comparisonLabels[refs.follow]).to.equal('Follow-up');
        });
        cy.window().should((win: any) => expect(win.commonService.visuals.twoD.hulls.state.compared).to.deep.equal([refs.study, refs.follow]));
      });
      hullComparison();
      cy.get(comparison).find('.compare-column h4').should(headings => {
        expect([...headings].map(heading => heading.textContent.trim())).to.deep.equal(['Study', 'Follow-up']);
      });
      hullComparison();
      cy.get(comparison).should('not.contain.text', 'Unresolved group');
    });

    it('clears a selected replacement if it is added to comparison elsewhere', () => {
      prepareUnresolvedCluster();
      unresolvedCard().contains('button', 'Choose replacement').scrollIntoView().click(); chooseFollowUp();
      compareGroup('Follow-up');
      hullComparison();
      cy.get('#hull-replacement-group').should('have.value', '');
      cy.get('[data-testid="hull-replacement-preview"]').should('not.exist');
      cy.get('#hull-replacement-group option').should(options => {
        expect([...options].map(option => option.textContent).join(' ')).not.to.contain('Follow-up');
      });
      cy.get(replacement).contains('button', /^Replace comparison$/).should('be.disabled');
      cy.get('@references').then((refs: any) => cy.window().should((win: any) => {
        expect(win.commonService.visuals.twoD.hulls.state.compared).to.deep.equal([refs.study, refs.previous, refs.follow]);
      }));
      cy.get(replacement).contains('button', 'Cancel replacement').click();
    });
  });
});
