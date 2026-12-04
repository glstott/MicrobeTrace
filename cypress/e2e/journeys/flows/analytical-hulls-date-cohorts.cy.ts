/// <reference types="cypress" />
import { cohortCreateFromDates, cohortLibrary, hullConfiguration, hullField, hullTask, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Hulls date cohorts — ' + renderer, () => {
    const create = '[data-testid="cohort-create"]', editor = '[data-testid="cohort-editor"]';
    const range = (prefix: 'new' | 'edit', start: string, end: string) => {
      cy.get('#cohort-' + prefix + '-dates-start').clear().type(start);
      cy.get('#cohort-' + prefix + '-dates-end').clear().type(end);
      cy.get(prefix === 'new' ? create : editor).contains('button', /^Add range$/).click();
    };
    const members = (ids: string[]) => cy.window().should((win: any) => {
      expect(win.commonService.visuals.microbeTrace.hulls.state.cohorts[0].nodeIds).to.deep.equal(ids);
    });
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Date_Cohort_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace('configuration'); hullConfiguration('Dates'); hullField('hull-date-field', 'Collection Date');
      cy.get('[data-testid="hull-apply-configuration"]').click(); cohortCreateFromDates();
    });
    it('combines inclusive ranges with keyboard-selected dates and preserves the saved recipe', () => {
      cy.get('#cohort-new-dates-field').should('contain.text', 'Collection Date');
      cy.get('#cohort-new-dates-scope').should('have.value', 'loaded');
      range('new', '2026-01-01', '2026-01-02');
      cy.get(create).find('[data-testid="cohort-date-preview"]').should('contain.text', '3 matching records')
        .and('contain.text', 'Missing dates: 1').and('contain.text', 'Unreadable dates: 1');
      cy.get(create).contains('p-accordion-header', /^Available dates/).click();
      cy.get(create).contains('label', '2026-01-05').find('input').focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('#cohort-new-name').clear().type('Collection windows');
      range('new', '2026-01-10', '2026-01-10');
      cy.get('#cohort-new-name').should('have.value', 'Collection windows');
      cy.get(create).find('[data-testid="cohort-date-preview"]').should('contain.text', '5 matching records');
      cy.get(create).contains('button', /^Create from dates$/).click(); members(['A', 'B', 'C', 'D', 'G']);
      cy.window().should((win: any) => {
        const cohort = win.commonService.visuals.microbeTrace.hulls.state.cohorts[0];
        expect(cohort.dateCriteria).to.deep.equal({ version: 1, policy: 'calendar-utc-v2', field: 'Collection Date', scope: 'loaded',
          ranges: [{ start: '2026-01-01', end: '2026-01-02' }, { start: '2026-01-05', end: '2026-01-05' }, { start: '2026-01-10', end: '2026-01-10' }] });
      });
      cy.get(editor).contains('summary', 'Advanced · saved member IDs').click();
      cy.get('#cohort-saved-member-ids').should('have.attr', 'readonly');
    });
    it('previews changed date values without changing saved members until Update from dates', () => {
      range('new', '2026-01-01', '2026-01-02');
      cy.get(create).contains('button', /^Create from dates$/).click(); members(['A', 'B', 'G']);
      // Simulate data editing independently of the feature's commit action.
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.find(node => node.id === 'C')['Collection Date'] = '2026-01-02';
        common.session.data.nodes.find(node => node.id === 'A')['Collection Date'] = '2026-02-01';
        common.visuals.microbeTrace.hulls.configure();
      });
      cy.get(editor).find('[data-testid="cohort-date-changes"]').should('contain.text', '1 records added; 1 removed');
      members(['A', 'B', 'G']); cy.get(editor).contains('button', /^Update from dates$/).click(); members(['B', 'C', 'G']);
      cy.get(editor).contains('button', /^Update from dates$/).should('be.disabled');
    });
    it('chooses calendar months and weeks with partial selections and clears all selected dates', () => {
      cy.get(create).contains('p-accordion-header', /^Available dates/).click();
      cy.get('#cohort-new-dates-unit').select('month');
      cy.get(create).contains('label', /^2026-01$/).find('input').check();
      cy.get(create).find('[data-testid="cohort-date-preview"]').should('contain.text', '5 matching records');
      cy.get('#cohort-new-dates-unit').select('week');
      cy.get(create).contains('label', '2025-12-29 – 2026-01-04').find('input').should('have.prop', 'indeterminate', true).check();
      cy.get(create).contains('button', /^Clear selected dates$/).click();
      cy.get(create).find('[aria-label="Selected cohort dates"]').should('not.exist');
      cy.get(create).contains('button', /^Create from dates$/).should('be.disabled');
      cy.get(create).contains('label', '2026-01-05 – 2026-01-11').find('input').check();
      cy.get(create).contains('button', /^Create from dates$/).click(); members(['C', 'D']);
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.state.cohorts[0].dateCriteria.ranges)
        .to.deep.equal([{ start: '2026-01-05', end: '2026-01-11' }]));
    });
    it('adds all matching dates without losing hidden selections and keeps bulk editing unapplied', () => {
      range('new', '2026-01-10', '2026-01-10');
      cy.get(create).contains('p-accordion-header', /^Available dates/).click();
      cy.get('#cohort-new-dates-search').type('2026-01-0');
      cy.get(create).contains('button', /^Select matching dates/).click();
      cy.get(create).find('[data-testid="cohort-date-preview"]').should('contain.text', '5 matching records');
      cy.get(create).contains('button', /^Create from dates$/).click(); members(['A', 'B', 'C', 'D', 'G']);
      cy.get(editor).contains('button', /^Clear selected dates$/).click(); members(['A', 'B', 'C', 'D', 'G']);
      cy.get(editor).find('[data-testid="cohort-date-changes"]').should('contain.text', '5 removed');
      cy.get(editor).contains('button', /^Update from dates$/).should('be.disabled');
      cy.get(editor).contains('button', /^Discard cohort draft$/).click(); members(['A', 'B', 'C', 'D', 'G']);
      cy.get(editor).find('[data-testid="cohort-date-preview"]').should('contain.text', '5 matching records');
    });
    it('retains partial date drafts across task switches and blocks an unapplied pending range', () => {
      cy.get('#cohort-new-dates-start').type('2026-01-01');
      cy.get(create).contains('button', /^Create from dates$/).should('be.disabled');
      hullTask('results'); hullTask('cohorts');
      cy.get('#cohort-new-dates-start').should('have.value', '2026-01-01');
      cy.get('#cohort-new-name').should('have.value', '');
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.drafts.hasChanges).to.equal(true));
      cy.get(create).contains('button', /^Discard new cohort$/).click();
      cy.get('#cohort-creation-method').should('have.value', '');
      cy.get('#cohort-new-dates-start').should('not.exist');
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.drafts.hasChanges).to.equal(false));
    });
    it('starts with method choice and keeps other creation methods and management accessible', () => {
      cohortLibrary(); cy.get('[data-testid="cohort-manager"]').contains('button', /^Create cohort$/).click();
      cy.get('#cohort-creation-method').should('have.value', '');
      cy.get('#cohort-new-dates-field').should('not.exist'); cy.get('#cohort-new-name').should('not.exist');
      cy.get('#cohort-creation-method').select('selection');
      cy.get(create).contains('button', /^Create from selection$/).should('be.visible');
      cy.get('#cohort-new-dates-field').should('not.exist');
      cy.get('#cohort-creation-method').select('empty'); cy.get('#cohort-new-name').type('Managed cohort');
      cy.get(create).contains('button', /^Create empty cohort$/).click();
      cy.get('#cohort-name').should('have.value', 'Managed cohort');
      cohortLibrary(); cy.get('[aria-label="Saved cohorts"]').should('contain.text', 'Managed cohort');
      cy.get('[aria-label="Saved cohorts"]').contains('button', /^Edit$/).click();
      cy.get(editor).contains('button', /^Delete cohort$/).click();
      cy.get('[data-testid="cohort-manager"]').contains('button', /^Undo last cohort change$/).should('be.visible');
    });
  });
});
