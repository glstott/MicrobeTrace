/// <reference types="cypress" />
import * as Papa from 'papaparse';
import { hullField, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { prepareDownload } from '../../../support/download-helpers';

const panel = '[data-testid="hull-extended-comparisons"]';
const display = (mode: 'tables' | 'visualizations') => cy.get('[data-testid="hull-results-' + mode + '"]').click();
const picker = (label: string) => cy.get(panel).contains('label', new RegExp('^' + label)).find('select');
const selected = (ids: string[]) => cy.window().should((win: any) =>
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(ids));

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups reference populations and intersections — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
        common.session.data.nodes.forEach((node: any) => node.Measure = ({ A: -4, B: 0, C: 4, D: 8 } as any)[node._id ?? node.id]);
        common.session.data.nodeFields.push('Measure');
        const definitions: [string, string[]][] = [['Left', ['A', 'B', 'C']], ['Right', ['B', 'C']], ['Third', ['C']]];
        const ids = definitions.map(([name, members]) => hulls.localCohortGroupId(hulls.createLocalCohort(name, members)));
        ids.forEach(id => hulls.toggleCompare(id)); hulls.configure();
        expect(ids.every(id => hulls.byId.has(id)), 'created comparison groups are available').to.equal(true);
        expect(hulls.state.compared, 'comparison groups used by this test').to.deep.equal(ids);
        cy.wrap(ids, { log: false }).as('comparisonIds');
      });
      hullResults(); cy.get('#hull-results-scope').select('comparison');
      cy.get('#hull-comparison-analysis').select('reference'); hullField('hull-comparison-metadata-field', 'Location');
    });

    it('contrasts the remainder or another overlapping group, exports exact differences and selects either population with 2D closed', () => {
      display('tables');
      cy.get(panel).contains('table tbody tr', /^X/).find('td').then(cells =>
        expect([...cells].slice(0, 5).map(cell => cell.textContent.replace(/\s+/g, ' ').trim()))
          .to.deep.equal(['2 / 3', '66.67%', '0 / 1', '0%', '+66.67 pp']));
      picker('Reference population').select('group'); picker('Reference group').select('Right');
      cy.get(panel).should('contain.text', '3 target / 2 reference originals').and('contain.text', '2 originals in both populations');
      cy.get(panel).contains('table tbody tr', /^X/).should('contain.text', '+16.67 pp');
      prepareDownload('analytical-groups-reference.csv'); cy.get(panel).contains('button', /^Reference CSV$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-reference.csv', 'utf8').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true }).data, row = rows.find(row => row.category_id === 'category:X');
        expect(row).to.include({ count: '2', total: '3', reference_value: '1', reference_population_size: '2', difference_unit: 'percentage points' });
        expect(Number(row.difference)).to.be.closeTo(100 * 2 / 3 - 50, 1e-10);
        expect(JSON.parse(row.reference_original_ids)).to.deep.equal(['B']);
        expect(JSON.parse(row.context)).to.include({ referenceMode: 'group', metadataField: 'Location' });
      });
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.selectRecords(['D']));
      cy.get('#hull-comparison-selection-mode').select('add');
      cy.get(panel).find('button[aria-label="Select reference records for X"]').click(); selected(['B', 'D']);
      cy.get('#hull-comparison-selection-mode').select('intersect');
      cy.get(panel).find('button[aria-label="Select target records for X"]').click(); selected(['B']);
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.toggleCompare(h.groups.find((group: any) => group.source === 'metadata' && group.label === 'G').id);
      });
      picker('Target group').select('G'); picker('Reference population').select('remaining');
      cy.get(panel).contains('table tbody tr', /^X/).should('contain.text', '0 / 0').and('contain.text', 'Unavailable');
    });

    it('compares numeric quartiles on common axes, restores saved choices and preserves invalid reference coverage', () => {
      hullField('hull-comparison-metadata-field', 'Measure'); cy.get('#hull-comparison-metadata-kind').select('numeric');
      cy.get('#hull-comparison-values').should('be.disabled');
      cy.get(panel).find('svg').should('have.length', 2).each(svg => cy.wrap(svg).should('contain.text', '-4').and('contain.text', '8'));
      cy.get('[data-testid="hull-reference-differences"]').should('contain.text', 'Difference: -8 Measure');
      picker('Target group').select('Right'); picker('Target group').select('Left');
      picker('Reference population').select('group'); picker('Reference group').select('Right'); picker('Reference population').select('remaining');
      display('tables'); cy.get(panel).contains('table tbody tr', /^Median/).should('contain.text', '-8 Measure');
      const name = 'reference-preferences-' + renderer + '-' + Date.now(), path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      saveSessionFromFileMenu(name);
      cy.get<string[]>('@comparisonIds').then(ids => cy.readFile(path, 'utf8').then(text => {
        const saved = JSON.parse(String(text)).session.state.analyticalGroupsView;
        expect(saved).to.include({ referenceTargetId: ids[0], referenceGroupId: ids[1], referenceMode: 'remaining',
          metadataField: 'Measure', metadataKind: 'numeric', comparisonPlotId: 'reference', displayMode: 'tables' });
      }));
      cy.get('.lm_tab[title="Analytical Groups"] .lm_close_tab').click(); openHullWorkspace('results');
      cy.get(panel).contains('table tbody tr', /^Median/).should('contain.text', '-8 Measure');
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef', { timeout: 60000 }).selectFile(path, { force: true });
      waitForProcessingDialogToClear(60000); openHullWorkspace('results');
      cy.get('#hull-comparison-analysis').should('have.value', 'reference');
      cy.get('#hull-comparison-metadata-kind').should('have.value', 'numeric');
      picker('Target group').find('option:selected').should('have.text', 'Left');
      cy.get(panel).contains('table tbody tr', /^Median/).should('contain.text', '-8 Measure');
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'D').Measure = 'invalid';
        common.visuals.microbeTrace.hulls.configure();
      });
      cy.get(panel).should('contain.text', '1 nonnumeric or nonfinite');
      cy.get(panel).contains('table tbody tr', /^Median/).find('td').then(cells =>
        expect([...cells].map(cell => cell.textContent.trim())).to.deep.equal(['0', 'Unavailable', 'Unavailable']));
    });

    it('distinguishes inclusive pairs, unique records and exact combinations, supports selection modes and exports every intersection', () => {
      cy.get('#hull-comparison-analysis').select('overlaps');
      cy.get(panel).find('button[aria-label="Left and Right: select 2 shared records"]').should('have.attr', 'title', '66.67% of union');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.get(panel).find('button[aria-label="Left and Right: select 2 shared records"]').click(); selected(['B', 'C']);
      cy.get(panel).contains('summary', 'Group sizes and records unique to each group').click();
      cy.get(panel).find('button[aria-label="Select records unique to Left"]').click(); selected(['A']);
      cy.get(panel).find('button[aria-label="Select records unique to Right"]').should('be.disabled');
      picker('Overlap analysis').select('combinations');
      cy.get(panel).find('table[aria-label="Exact membership combination chart"] tbody tr').should('have.length', 4);
      cy.get(panel).find('button[aria-label="Select exact combination Left ∩ Right: 1 records"]').click(); selected(['B']);
      cy.get('#hull-comparison-selection-mode').select('add');
      cy.get(panel).find('button[aria-label="Select exact combination Left ∩ Right ∩ Third: 1 records"]').click(); selected(['B', 'C']);
      cy.get('#hull-comparison-selection-mode').select('remove');
      cy.get(panel).find('button[aria-label="Select exact combination Left ∩ Right ∩ Third: 1 records"]').click(); selected(['B']);
      cy.get('#hull-comparison-selection-mode').select('intersect');
      cy.get(panel).find('button[aria-label="Select exact combination None of the compared groups: 1 records"]').click(); selected([]);
      display('tables');
      cy.get(panel).find('table[aria-label="Overlap analysis data"] tbody tr').should('have.length', 4);
      prepareDownload('analytical-groups-overlap-combinations.csv'); cy.get(panel).contains('button', /^Overlap CSV$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-overlap-combinations.csv', 'utf8').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true, skipEmptyLines: true }).data;
        expect(rows).to.have.length(4);
        const exactPair = rows.find(row => JSON.parse(row.included_group_ids).length === 2);
        expect(JSON.parse(exactPair.original_ids)).to.deep.equal(['B']); expect(exactPair.intersection_type).to.equal('exact combination');
        expect(rows.reduce((total, row) => total + Number(row.count), 0)).to.equal(4);
      });
      prepareDownload('analytical-groups-results.json'); cy.get('button[aria-label="Download displayed results (JSON)"]').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
        expect(report.extendedComparison.overlapView).to.equal('combinations');
        expect(report.extendedComparison.intersections.pairs).to.have.length(6);
        expect(report.extendedComparison.intersections.combinations).to.have.length(4);
        expect(report.extendedComparison.intersections.unique.map((row: any) => row.value)).to.deep.equal([1, 0, 0]);
      });
    });

    it('pages reference categories without losing export rows and keeps overlap membership independent of overview search, with explicit scope and limit states', () => {
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.forEach((node: any) => node.Many = Array.from({ length: 25 }, (_, i) => 'Category ' + String(i + 1).padStart(2, '0')));
        common.session.data.nodeFields.push('Many'); common.visuals.microbeTrace.hulls.configure();
      });
      hullField('hull-comparison-metadata-field', 'Many');
      cy.get(panel).contains('button', 'Next rows').click();
      cy.get('[data-testid="hull-reference-differences"] h4').first().should('have.text', 'Category 13');
      display('tables'); cy.get(panel).find('table[aria-label="Group versus reference differences"] tbody tr').should('have.length', 12).first().should('contain.text', 'Category 13');
      prepareDownload('analytical-groups-reference.csv'); cy.get(panel).contains('button', /^Reference CSV$/).click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-reference.csv', 'utf8').then(text =>
        expect(Papa.parse(String(text), { header: true, skipEmptyLines: true }).data).to.have.length(25));
      cy.get('#hull-results-search').type('Right'); cy.get(panel).should('contain.text', 'Left versus Remaining included records');
      cy.get('#hull-comparison-analysis').select('overlaps'); display('visualizations');
      cy.get(panel).find('table[aria-label="Pairwise intersection matrix"] tbody tr').should('have.length', 3);
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'C').visible = false;
        common.visuals.microbeTrace.hulls.configure();
      });
      cy.get(panel).should('contain.text', '3 included originals.');
      cy.get(panel).find('button[aria-label="Left and Right: select 1 shared records"]').scrollIntoView().should('be.visible');
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        for (let i = 0; i < 10; i++) h.toggleCompare(h.localCohortGroupId(h.createLocalCohort('Extra ' + i, ['A'])));
      });
      cy.get(panel).should('contain.text', 'Choose 2–12 comparison groups');
      cy.get(panel).find('table[aria-label="Pairwise intersection matrix"]').should('not.exist');
      cy.get(panel).contains('button', /^Overlap CSV$/).should('not.exist');
      cy.get<string[]>('@comparisonIds').then(ids => cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.state.compared = [ids[0], ids[1], 'unresolved-regression-group']; h.changes.next();
      }));
      cy.get(panel).should('contain.text', 'Remove or replace unresolved comparison groups');
      cy.get(panel).find('table[aria-label="Pairwise intersection matrix"]').should('not.exist');
    });
  });
});
