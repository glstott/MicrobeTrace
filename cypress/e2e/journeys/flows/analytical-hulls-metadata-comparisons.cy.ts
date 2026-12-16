/// <reference types="cypress" />
import * as Papa from 'papaparse';
import { hullField, hullGroups, hullResults, openHullWorkspace, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { prepareDownload } from '../../../support/download-helpers';

const comparison = '[data-testid="hull-results-comparison"]';
const card = (name: string) => cy.get(comparison).contains('.comparison-heading h3', new RegExp('^' + name + '$')).closest('.comparison-group');
const display = (mode: 'tables' | 'visualizations') => cy.get('[data-testid="hull-results-' + mode + '"]').click();

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups metadata comparisons — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      waitForHullNetwork();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const common = win.commonService, h = common.visuals.microbeTrace.hulls;
        common.session.data.nodes.forEach((node: any) => node.Measure = ({ A: -4, B: 0, C: 4, D: 'bad' } as any)[node._id ?? node.id]);
        common.session.data.nodeFields.push('Measure');
        h.createLocalCohort('Pair', ['A', 'B']); h.configure();
      });
      cy.get('[data-testid="hull-inspector"] .group-row input[type="checkbox"]').should('have.length', 2).check();
      hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-comparison-analysis').select('metadata');
    });

    it('compares unequal groups using counts and percentages, with exact CSV denominators and linked selection', () => {
      hullField('hull-comparison-metadata-field', 'Location');
      cy.get('#hull-comparison-values').select('percentages');
      card('G').find('svg .bar-value title').first().should('contain.text', '50%').and('contain.text', 'Count: 2; denominator: 4.');
      card('Pair').find('svg .bar-value title').first().should('contain.text', '100%').and('contain.text', 'Count: 2; denominator: 2.');
      cy.get('#hull-comparison-values').select('counts');
      card('Pair').find('svg .bar-value title').first().should('contain.text', 'X: 2.');
      cy.get('#hull-comparison-values').select('percentages'); display('tables');
      card('G').contains('tbody tr', /^X/).find('td').then(cells => expect([...cells].slice(0, 3).map(cell => cell.textContent.trim())).to.deep.equal(['2', '4', '50%']));
      card('Pair').contains('tbody tr', /^X/).find('td').then(cells => expect([...cells].slice(0, 3).map(cell => cell.textContent.trim())).to.deep.equal(['2', '2', '100%']));
      prepareDownload('analytical-groups-metadata.csv'); card('Pair').contains('button', 'Table CSV').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-metadata.csv', 'utf8').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true }).data;
        expect(rows.find(row => row.label === 'X')).to.include({ count: '2', total: '2', percentage: '100', result: '100%', category_id: 'category:X' });
        expect(JSON.parse(rows[0].context)).to.include({ metadataField: 'Location', valueMode: 'percentages' });
      });
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.selectRecords(['C']));
      cy.get('#hull-comparison-selection-mode').select('add');
      card('Pair').contains('tbody tr', /^X/).contains('button', 'Add to selection').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(['A', 'B', 'C']));
      cy.get('#hull-comparison-selection-mode').select('intersect');
      card('Pair').contains('tbody tr', /^X/).contains('button', 'Keep matching').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(['A', 'B']));
    });

    it('shows numeric quartiles with common axes, preserves zero and negatives, and reports invalid observations', () => {
      hullField('hull-comparison-metadata-field', 'Measure');
      cy.get('#hull-comparison-metadata-kind').select('numeric');
      cy.get('#hull-comparison-values').should('be.disabled');
      card('G').find('svg [data-box-median]').should('have.length', 1);
      card('G').should('contain.text', '3/4 usable numeric observations').and('contain.text', '1 nonnumeric or nonfinite');
      card('G').find('svg [role="img"]').should('have.attr', 'aria-label').and('contain', 'Median: 0');
      card('Pair').find('svg [role="img"]').should('have.attr', 'aria-label').and('contain', 'Median: -2');
      card('G').find('svg').should('contain.text', '-4').and('contain.text', '4');
      card('Pair').find('svg').should('contain.text', '-4').and('contain.text', '4');
      display('tables');
      card('G').contains('tbody tr', /^Median/).find('td').first().should('have.text', '0');
      card('Pair').contains('tbody tr', /^Lower quartile/).find('td').first().should('have.text', '-3');
      prepareDownload('analytical-groups-metadata.csv'); card('Pair').contains('button', 'Table CSV').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-metadata.csv', 'utf8').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true }).data;
        expect(rows.find(row => row.label === 'Median')).to.include({ value: '-2', count: '' });
      });
      cy.get('.lm_tab[title="Analytical Groups"] .lm_close_tab').click(); openHullWorkspace('results');
      cy.get('#hull-comparison-metadata-kind').should('have.value', 'numeric');
      cy.get('#hull-comparison-metadata-field').should('contain.text', 'Measure');
      cy.get('[data-testid="hull-results-tables"]').should('have.attr', 'aria-pressed', 'true');
    });

    it('keeps category paging synchronized across both modes and exports complete results', () => {
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.forEach((node: any) => node.Many = Array.from({ length: 25 }, (_, i) => 'Category ' + String(i + 1).padStart(2, '0')));
        common.session.data.nodeFields.push('Many'); common.visuals.microbeTrace.hulls.configure();
      });
      hullField('hull-comparison-metadata-field', 'Many'); cy.get('#hull-comparison-values').select('percentages');
      cy.get(comparison).should('contain.text', 'above 100%');
      cy.get(comparison).contains('button', 'Next categories').click(); display('tables');
      card('G').find('tbody tr').should('have.length', 12).first().should('contain.text', 'Category 13');
      card('Pair').find('tbody tr').first().should('contain.text', 'Category 13');
      prepareDownload('analytical-groups-results.json'); cy.get('button[aria-label="Download displayed results (JSON)"]').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
        expect(report.comparisonDisplay).to.include({ analysis: 'metadata', metadataField: 'Many', valueMode: 'percentages', categoryPage: 2 });
        expect(report.comparison).to.have.length(2);
        report.comparison.forEach((entry: any) => expect(entry.plot.rows).to.have.length(25));
      });
      display('visualizations'); card('Pair').find('svg [data-plot-bar]').should('have.length', 12).first().should('contain.text', 'Category 13');
      cy.get(comparison).contains('button', 'Next categories').click(); display('tables');
      card('Pair').find('tbody tr').should('have.length', 1).and('contain.text', 'Category 25');
    });
  });
});
