/// <reference types="cypress" />
import { hullConfiguration, hullField, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Hulls field selection — ' + renderer, () => {
    const date = '#hull-date-field';
    const dateSearch = '[aria-label="Find Date field"]';
    const missingSearch = '#hull-missing-field-search';
    const missingFields = '[role="group"][aria-label="Missingness fields"]';
    const options = () => cy.get(date).invoke('attr', 'aria-controls').then(id => cy.get('#' + id).find('.p-select-option'));
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Field_Selection_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace('configuration'); hullConfiguration('Dates');
    });
    it('preserves reopened date and shared styling menus when an earlier close finishes', () => {
      const reopenDuringPreviousClose = (control: () => Cypress.Chainable<JQuery<HTMLElement>>) => {
        let finish: (() => void) | undefined;
        control().click('left').should('have.attr', 'aria-expanded', 'true');
        control().then(element => cy.window().then((win: any) => {
          const select = win.ng.getComponent(element[0].closest('p-select'));
          const overlay = select.overlayViewChild(), afterLeave = overlay.onOverlayAfterLeave.bind(overlay);
          // Deliver the real close completion after the subsequent opening.
          // This makes the previously observed animation race deterministic.
          cy.stub(overlay, 'onOverlayAfterLeave').callsFake((event: any) => {
            finish = () => { overlay.onOverlayAfterLeave.restore(); afterLeave(event); };
          });
        }));
        control().type('{esc}').should('have.attr', 'aria-expanded', 'false');
        cy.wrap(null).should(() => expect(finish, 'previous close completion').to.be.a('function'));
        control().click('left').should('have.attr', 'aria-expanded', 'true');
        cy.then(() => finish!());
        control().should('have.attr', 'aria-expanded', 'true').invoke('attr', 'aria-controls').then(id => {
          cy.get('#' + id).should('be.visible').find('[role="option"]').not('[aria-disabled="true"]').last().click();
        });
        control().should('have.attr', 'aria-expanded', 'false');
        cy.get('.p-select-overlay').should('not.exist');
      };
      reopenDuringPreviousClose(() => cy.get(date));
      cy.get('[data-testid="hull-inspector"]').contains('button', 'Discard changes').click();
      reopenDuringPreviousClose(() => cy.contains('.key-table-card__identity h5', /^Link Color/)
        .closest('.key-table-card').find('[role="combobox"]'));
    });
    it('searches readable field names, retains unrelated choices and requires explicit keyboard selection', () => {
      cy.get(date).invoke('text').then(initial => {
        cy.get(date).click(); cy.get(dateSearch).type('collection date');
        options().should('have.length', 2).and('contain.text', 'collection_date').and('contain.text', 'collectionDate');
        cy.get(dateSearch).clear().type('Custom Field');
        options().should('have.length', 1).and('contain.text', 'Custom Field');
        cy.get(dateSearch).type('{esc}'); cy.get(date).should('have.text', initial);
      });
      cy.window().then((win: any) => cy.wrap(win.commonService.visuals.microbeTrace.hulls.state.config.dateField).as('appliedDate'));
      cy.get(date).click(); cy.get(dateSearch).type('collection date{downarrow}{enter}');
      cy.get(date).invoke('text').should(text => expect(text.trim()).to.match(/^collection(?:_date|Date)$/));
      cy.get('[data-testid="hull-setup-status"]').should('contain.text', 'Draft setup');
      cy.get('@appliedDate').then(applied => cy.window().should((win: any) =>
        expect(win.commonService.visuals.microbeTrace.hulls.state.config.dateField).to.equal(applied)));
      hullConfiguration('Counting and identity'); cy.get('#hull-counting-unit').select('cases');
      hullField('hull-entity-id-field', 'Case ID');
      hullConfiguration('Geography'); hullField('hull-location-field', 'Location');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      cy.get('[data-testid="hull-setup-status"]').should('contain.text', 'Applied setup');
      cy.window().should((win: any) => {
        const config = win.commonService.visuals.microbeTrace.hulls.state.config;
        expect(['collection_date', 'collectionDate']).to.include(config.dateField);
        expect(config.idFields.cases).to.equal('Case ID'); expect(config.locationField).to.equal('Location');
      });
      hullConfiguration('Dates');
      cy.window().then((win: any) => {
        win.commonService.session.data.nodeFields.push('Late Field');
        win.commonService.visuals.microbeTrace.hulls.configure();
      });
      cy.get(date).click(); cy.get(dateSearch).type('late field');
      options().should('have.length', 1).and('contain.text', 'Late Field');
      cy.window().then((win: any) => {
        const fields = win.commonService.session.data.nodeFields;
        fields[fields.indexOf('Late Field')] = 'late_field_renamed';
        win.commonService.visuals.microbeTrace.hulls.configure();
      });
      cy.get(dateSearch).should('have.value', 'late field');
      options().should('have.length', 1).and('contain.text', 'late_field_renamed');
      cy.window().then((win: any) => {
        const fields = win.commonService.session.data.nodeFields;
        fields.splice(fields.indexOf('late_field_renamed'), 1);
        win.commonService.visuals.microbeTrace.hulls.configure();
      });
      options().should('have.length', 0);
      cy.get(dateSearch).type('{esc}');
      cy.get(date).invoke('text').should(text => expect(text.trim()).to.match(/^collection(?:_date|Date)$/));
    });
    it('retains hidden missingness selections and rules and applies them to shared Results', () => {
      hullField('hull-date-field', 'collection_date'); hullConfiguration('Missingness');
      cy.get(missingFields).should('contain.text', 'Configured fields');
      cy.get(missingSearch).type('exposure');
      cy.get(missingFields).contains('label', /^Exposure$/).find('input').should('not.be.checked').check();
      cy.contains('legend', /^Exposure$/).parent('fieldset').contains('summary', 'Advanced missingness rules').click();
      cy.get('#hull-missing-tokens-0').type('unknown').blur();
      cy.get(missingSearch).clear().type('location');
      cy.get(missingFields).contains('label', /^Location$/).find('input').should('not.be.checked');
      cy.get(missingSearch).clear().type('no matching field');
      cy.get('app-analytical-field-select').filter(':has(' + missingSearch + ')').should('contain.text', 'No matching fields').and('contain.text', '1 selected');
      cy.get(missingSearch).clear();
      cy.get(missingFields).contains('label', /^Exposure$/).find('input').should('be.checked');
      cy.get('#hull-missing-tokens-0').should('have.value', 'unknown');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.get('[data-testid="hull-inspector"]').contains('.group-row button', /^G\s/).click(); hullResults();
      cy.get('[data-testid="hull-results-tables"]').click();
      cy.get('[data-testid="hull-result-missingness"]').should('contain.text', 'Exposure').and('contain.text', '2/4 missing');
      cy.get('[data-testid="hull-result-missingness"]').contains('button', 'Select missing').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C', 'D']));
    });
  });
});
