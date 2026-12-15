/// <reference types="cypress" />
import { hullField, openHullWorkspace, leaveHullWorkspace, hullResults, hullConfiguration, hullGroups, cohortCreate, cohortEdit } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import * as Papa from 'papaparse';
import { prepareDownload } from '../../../support/download-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups workspace — ' + renderer, () => {
    const results = '[data-testid="analytical-hulls-results"]';
    const display = (mode: 'tables' | 'visualizations') => cy.get('[data-testid="hull-results-' + mode + '"]').click().should('have.attr', 'aria-pressed', 'true');
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace();
      hullConfiguration('Dates'); hullField('hull-date-field', 'Date');
      hullConfiguration('Geography'); hullField('hull-location-field', 'Location');
      hullConfiguration('Missingness'); cy.get('[aria-label="Missingness fields"]').contains('label', /^Exposure$/).find('input').check();
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.get('[data-testid="hull-inspector"]').contains('.group-row button', /^G\s/).click();
      hullResults(); cy.get(results).should('be.visible');
    });
    it('switches between visualizations and tables, exports data and retains original-record selections', () => {
      cy.get('[data-testid="hull-results-visualizations"]').should('have.attr', 'aria-pressed', 'true');
      cy.get(results).find('table').should('not.exist');
      ['sizes', 'dates', 'locations', 'distances', 'missingness'].forEach(id => {
        cy.get('[data-testid="hull-result-' + id + '"]').find(id === 'distances' ? 'svg[role=img]' : 'svg[role=group]').should('have.length', 1);
      });
      display('tables'); cy.get(results).find('app-analytical-hull-result-plot svg').should('not.exist');
      ['sizes', 'dates', 'locations', 'distances', 'missingness'].forEach(id => {
        cy.get('[data-testid="hull-result-' + id + '"]').find('tbody tr').should('have.length.greaterThan', 0);
      });
      cy.get('[data-testid="hull-result-dates"]').should('contain.text', '2/4 records have exact dates');
      cy.get('[data-testid="hull-result-distances"]').should('contain.text', '6/6 possible pairs assessed');
      cy.get('[data-testid="hull-result-missingness"]').should('contain.text', '50%').and('contain.text', '2/4 missing')
        .contains('button', 'Select missing').click();
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C', 'D']));
      cy.get(results).should('contain.text', '2 original records missing Exposure selected across views');
      prepareDownload('analytical-groups-missingness.csv');
      cy.get('[data-testid="hull-result-missingness"]').contains('button', 'Table CSV').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-missingness.csv').then(text => {
        const rows = Papa.parse<any>(String(text), { header: true }).data;
        expect(rows.find(row => row.label === 'Exposure')).to.include({ count: '2', total: '4', result: '50%' });
      });
      display('visualizations'); cy.get(results).find('table').should('not.exist');
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C', 'D']));
      prepareDownload('analytical-groups-dates.svg');
      cy.get('[data-testid="hull-result-dates"]').contains('button', 'Plot SVG').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-dates.svg').should('contain', '<svg').and('contain', 'Date distribution');
      prepareDownload('analytical-groups-results.json');
      cy.get(results).find('button[aria-label="Download displayed results (JSON)"]').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
        expect(report.summary.metrics.distance.value).to.equal(2.5);
        expect(report.plots.find((plot: any) => plot.id === 'dates').rows.reduce((sum: number, row: any) => sum + row.value, 0)).to.equal(2);
        expect(report.plots.find((plot: any) => plot.id === 'distances').rows.reduce((sum: number, row: any) => sum + row.value, 0)).to.equal(6);
      });
    });
    it('recognizes a collection-date field containing month/day/year values', () => {
      cy.window().then((win: any) => {
        const common = win.commonService;
        const dates: Record<string, string> = { A: '7/12/2021', B: '7/13/2021', C: '7/14/2021', D: '' };
        common.session.data.nodes.forEach((node: any) => node['Collection Date'] = dates[node._id ?? node.id]);
        common.session.data.nodeFields.push('Collection Date');
        common.visuals.microbeTrace.hulls.configure();
      });
      cy.get('[data-testid="hull-result-dates"]').contains('button', 'Configure date distribution').click();
      hullField('hull-date-field', 'Collection Date');
      cy.get('[data-testid="hull-configuration-preview"]').should('contain.text', '3/4 exact');
      cy.get('[data-testid="hull-apply-configuration"]').click(); hullResults();
      cy.get('[data-testid="hull-result-dates"]').should('contain.text', '3/4 records have exact dates')
        .and('contain.text', '3 slash-formatted dates use month/day/year').find('svg').should('have.length', 1);
      display('tables'); cy.get(results).contains('summary', 'Full summary table').click();
      cy.get('[data-testid="hull-results-summary"]').should('contain.text', '2021-07-12 — 2021-07-14');
    });
    it('inspects group bars and selects plot records with click and keyboard controls, including with 2D closed', () => {
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        h.createLocalCohort('Pair', ['A', 'B']);
        h.addBaseline({ id: 'plot-baseline', name: 'Earlier', capturedAt: '2026-01-01T00:00:00Z',
          datasetId: h.state.datasetId, recordIds: ['A', 'B'] });
        Object.assign(h.state.config, { baselineId: 'plot-baseline', referenceDate: '2026-01-10', lookbackDays: 3 }); h.configure();
      });
      const selected = (ids: string[]) => cy.window().should((win: any) =>
        expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(ids));
      const groupBars = '[data-testid="hull-result-sizes"] svg';
      cy.get(groupBars).find('[role=button]').filter('[aria-label^="Inspect group G."]').click();
      cy.get('.group-results h2').should('have.text', 'G'); selected([]);
      cy.get(groupBars + ' [tabindex="0"]').focus().trigger('keydown', { key: 'End' });
      cy.focused().should('have.attr', 'aria-label').and('match', /^Inspect group Pair\./);
      cy.focused().trigger('keydown', { key: ' ' }); cy.get('.group-results h2').should('have.text', 'Pair'); selected([]);
      cy.get(groupBars).find('[aria-label^="Inspect group G."]').click();
      cy.get('[data-testid="hull-result-dates"] svg [role=button]').filter('[aria-label*="2026-01-10"]').click(); selected(['B']);
      cy.get('[data-testid="hull-result-locations"] svg [role=button]').filter('[aria-label*="composition: Y."]').click(); selected(['C', 'D']);
      cy.get('[data-testid="hull-result-missingness"] svg [role=button]').focus().trigger('keydown', { key: 'Enter' }); selected(['C', 'D']);
      cy.get('[data-testid="hull-result-growth"] svg [role=button]').focus().trigger('keydown', { key: ' ' }); selected(['B']);
      cy.get('[data-testid="hull-result-surveillance"] svg [role=button]').filter('[aria-label*="New since baseline"]').click(); selected(['C', 'D']);
      cy.get('[data-testid="hull-result-distances"] svg').should('have.attr', 'role', 'img').find('[role=button], [tabindex]').should('not.exist');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.get('[data-testid="hull-result-locations"] svg [role=button]').filter('[aria-label*="composition: X."]').focus().trigger('keydown', { key: ' ' });
      selected(['A', 'B']); cy.get(results).should('contain.text', '2 original records from X selected across views');
    });
    it('combines result selections across plots and groups with table and keyboard actions, including with 2D closed', () => {
      const selected = (ids: string[]) => cy.window().should((win: any) =>
        expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(ids));
      const dates = '[data-testid="hull-result-dates"]';
      const day = (value: string) => cy.get(dates + ' svg [role=button]').filter('[aria-label*="' + value + '"]');
      cy.get('#hull-result-selection-mode').should('have.value', 'replace');
      cy.get('[data-testid="hull-result-locations"] svg [role=button]').filter('[aria-label*="composition: Y."]').click(); selected(['C', 'D']);
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.createLocalCohort('Pair', ['A', 'B']));
      cy.get('[data-testid="hull-result-sizes"] svg [role=button]').filter('[aria-label^="Inspect group Pair."]').click(); selected(['C', 'D']);
      cy.get('#hull-result-selection-mode').select('add');
      day('2026-01-01').click(); selected(['A', 'C', 'D']);
      day('2026-01-10').focus().trigger('keydown', { key: ' ' }); selected(['A', 'B', 'C', 'D']);
      cy.get('[data-testid="hull-result-selection"]').should('contain.text', '4 original records selected across views');
      cy.get('#hull-result-selection-mode').select('remove');
      day('2026-01-01').focus().trigger('keydown', { key: 'Enter' }); selected(['B', 'C', 'D']);
      cy.get('#hull-result-selection-mode').select('intersect');
      display('tables');
      cy.get(dates).contains('summary', /^Data table ·/).parent('details').should('have.prop', 'open', true);
      cy.get(dates + ' .coverage-details').should('have.prop', 'open', false);
      cy.get(dates).contains('tbody tr', '2026-01-10').contains('button', 'Keep matching').click(); selected(['B']);
      display('visualizations');
      day('2026-01-01').focus().trigger('keydown', { key: ' ' }); selected([]);
      cy.get(dates + ' .feedback').should('contain.text', 'Kept 0 original records');
      cy.get('[data-testid="hull-result-selection"]').should('contain.text', '0 original records selected across views');
      cy.get('#hull-result-selection-mode').select('replace'); day('2026-01-01').click(); selected(['A']);
      cy.get('#hull-result-selection-mode').select('add'); day('2026-01-10').click(); selected(['A', 'B']);
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.get('#hull-result-selection-mode').select('remove');
      day('2026-01-01').focus().trigger('keydown', { key: ' ' }); selected(['B']);
      cy.focused().should('have.attr', 'aria-label').and('contain', 'Remove original records');
      cy.get(dates + ' .feedback').should('contain.text', 'Removed 1 original record');
    });
    it('pages category charts and tables, shows the full date range and exports the displayed SVG range', () => {
      cy.window().then((win: any) => {
        const common = win.commonService, dates = ['2026-01-01', '2026-01-28', '2026-01-14', '2026-01-07'];
        common.session.data.nodes.forEach((node: any, index: number) => {
          node.Location = Array.from({ length: 25 }, (_, i) => 'Place ' + String(i + 1).padStart(2, '0'));
          node.Date = dates[index];
        });
        common.visuals.microbeTrace.hulls.configure();
      });
      const locations = '[data-testid="hull-result-locations"]', dates = '[data-testid="hull-result-dates"]';
      cy.get(locations + ' [role=status]').should('contain.text', 'Rows 1–12 of 25');
      cy.get(locations + ' svg [tabindex="0"]').focus().trigger('keydown', { key: 'PageDown' });
      cy.get(locations + ' [role=status]').should('contain.text', 'Rows 13–24 of 25').and('contain.text', 'Page 2 of 3');
      cy.focused().should('have.attr', 'aria-label').and('contain', 'Place 13');
      cy.get(locations + ' svg .row-label').first().should(label => expect(label[0].lastChild.textContent).to.equal('Place 13'));
      cy.focused().trigger('keydown', { key: 'End' });
      cy.focused().should('have.attr', 'aria-label').and('contain', 'Place 24');
      cy.focused().trigger('keydown', { key: ' ' });
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['A', 'B', 'C', 'D']));
      display('tables'); cy.get(locations + ' tbody th').first().should('have.text', 'Place 13');
      display('visualizations');
      prepareDownload('analytical-groups-locations.svg');
      cy.get(locations).contains('button', 'Plot SVG').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-locations.svg').should((text: string) => {
        const svg = new DOMParser().parseFromString(text, 'image/svg+xml');
        expect(svg.querySelector('desc').textContent).to.contain('Rows 13–24 of 25');
        expect([...svg.querySelectorAll('.row-label')].map(row => row.lastChild.textContent)).to.deep.equal(
          Array.from({ length: 12 }, (_, i) => 'Place ' + (i + 13)));
      });
      prepareDownload('analytical-groups-locations.csv');
      cy.get(locations).contains('button', 'Table CSV').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-locations.csv').should((text: string) => {
        const rows = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
        expect(rows).to.have.length(25); expect(rows[0].label).to.equal('Place 01'); expect(rows[24].label).to.equal('Place 25');
      });
      cy.get(locations + ' svg [tabindex="0"]').focus().trigger('keydown', { key: 'PageDown' });
      cy.get(locations + ' [role=status]').should('contain.text', 'Rows 25–25 of 25');
      cy.focused().should('have.attr', 'aria-label').and('contain', 'Place 25');
      display('tables'); cy.get(locations + ' tbody tr').should('have.length', 1);
      display('visualizations');
      cy.get(dates + ' [role=status]').should('contain.text', 'Intervals 1–28 of 28 · Full range');
      cy.get(dates + ' svg [data-plot-bar]').should('have.length', 28);
      cy.get(dates + ' nav.pages').should('not.exist');
      cy.get(dates + ' svg [role=button]').filter('[aria-label*="2026-01-14"]').focus().trigger('keydown', { key: 'Enter' });
      cy.window().should((win: any) => expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['C']));
      display('tables'); cy.get(dates + ' tbody tr').should('have.length', 12);
      cy.get(dates).contains('button', 'Next').click();
      cy.get(dates + ' [role=status]').should('contain.text', 'Intervals 13–24 of 28');
      display('visualizations'); cy.get(dates + ' svg [data-plot-bar]').should('have.length', 28);
      cy.get('#hull-results-date-interval').select('week');
      cy.get(dates).should('contain.text', 'By week').find('svg [data-plot-bar]').should('have.length', 5);
      cy.get('#hull-results-date-interval').select('month');
      cy.get(dates).should('contain.text', 'By month').find('svg [data-plot-bar]').should('have.length', 1);
    });
    it('switches overview measures and compares groups using shared histogram axes and category order', () => {
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        const alpha = h.createLocalCohort('Alpha', ['A', 'B']), beta = h.createLocalCohort('Beta', ['C', 'D']);
        h.state.compared = [alpha, beta].map(id => h.localCohortGroupId(id)); h.configure();
      });
      cy.get('#hull-results-scope').select('comparison');
      cy.get('#hull-overview-measure').select('qc');
      cy.get('[data-testid="hull-result-sizes"]').should('contain.text', 'QC findings').and('contain.text', 'checks with findings');
      cy.get('#hull-results-sort').should('have.value', 'name');
      const comparison = '[data-testid="hull-results-comparison"]';
      cy.get(comparison + ' .comparison-group').should('have.length', 2);
      cy.get('#hull-comparison-analysis').select('distances');
      cy.get(comparison + ' svg').should('have.length', 2).then(charts => {
        const labels = (chart: Element) => [...chart.querySelectorAll('text')].map(label => label.textContent);
        expect(labels(charts[0])).to.deep.equal(labels(charts[1]));
      });
      cy.get('#hull-comparison-analysis').select('locations');
      cy.get(comparison + ' svg').should('have.length', 2).then(charts => {
        const labels = (chart: Element) => [...chart.querySelectorAll('.row-label')].map(label => label.textContent);
        expect(labels(charts[0])).to.deep.equal(labels(charts[1]));
      });
      display('tables'); cy.get(comparison).scrollIntoView().should('be.visible').find('.result-card table').should('have.length', 2);
      cy.get(comparison).find('.result-card svg').should('not.exist');
      display('visualizations'); cy.get(comparison + ' .comparison-group').should('have.length', 2);
      cy.get(comparison).contains('button', 'Inspect group').first().click();
      cy.get('.group-results[aria-label="Selected group results"] h2').should('have.text', 'Alpha');
    });
    it('sorts assessment results with coverage, preserves inspection and exports an unresolved first row', () => {
      display('tables');
      const overview = '[data-testid="hull-results-overview"]';
      let alphaId = '';
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        [['Alpha', ['A', 'B']], ['Beta', ['C', 'D']], ['Gamma', ['A', 'B', 'C']]].forEach(([name, ids]) => h.createLocalCohort(name, ids));
        h.addBaseline({ id: 'overview-earlier', name: 'Earlier observations', capturedAt: '2026-01-01T00:00:00Z',
          datasetId: h.state.datasetId, recordIds: ['A', 'B'] });
        Object.assign(h.state.config, { baselineId: 'overview-earlier', referenceDate: '2026-01-10', lookbackDays: 3 });
        h.state.compared = ['overview-unresolved', ...['Alpha', 'Beta', 'Gamma'].map(name => h.groups.find(group => group.label === name).id)];
        h.state.comparisonLabels = { 'overview-unresolved': '0 Previous group' };
        alphaId = h.groups.find(group => group.label === 'Alpha').id;
        h.configure();
      });
      cy.get('#hull-results-scope').select('comparison');
      const expectOrder = (labels: string[]) => cy.get(overview + ' tbody .group-label').should(items => {
        expect([...items].map(item => item.textContent!.trim())).to.deep.equal(labels);
      });
      const orders: [string, string[]][] = [
        ['size', ['Gamma', 'Alpha', 'Beta', '0 Previous group']],
        ['growthDated', ['Alpha', 'Gamma', '0 Previous group', 'Beta']],
        ['growthObserved', ['Beta', 'Gamma', 'Alpha', '0 Previous group']],
        ['qc', ['Beta', 'Gamma', 'Alpha', '0 Previous group']],
      ];
      orders.forEach(([key, labels]) => { cy.get('#hull-results-sort').select(key); expectOrder(labels); });
      cy.get(overview).contains('tbody tr', 'Beta').should('contain.text', 'Partial coverage').and('contain.text', 'checks assessed');
      cy.get(overview).contains('tbody tr', 'Beta').find('td').eq(1).should('contain.text', 'Unavailable');
      cy.get('#hull-results-order').select('asc'); expectOrder(['Alpha', 'Gamma', 'Beta', '0 Previous group']);
      cy.get(overview).contains('tbody tr', 'Alpha').contains('button', 'Inspect').click();
      cy.get('.group-results[aria-label="Selected group results"] h2').should('have.text', 'Alpha');
      cy.get('#hull-results-sort').select('growthObserved');
      cy.get('.group-results[aria-label="Selected group results"] h2').should('have.text', 'Alpha');
      cy.get('#hull-results-order').select('asc'); expectOrder(['Alpha', 'Gamma', 'Beta', '0 Previous group']);
      cy.get('#hull-results-sort').select('name'); expectOrder(['0 Previous group', 'Alpha', 'Beta', 'Gamma']);
      prepareDownload('analytical-groups-sizes.csv');
      cy.get('[data-testid="hull-result-sizes"]').contains('button', 'Table CSV').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-sizes.csv').should((text: string) => {
        const rows = Papa.parse<Record<string, string>>(text, { header: true }).data;
        expect(rows.map(row => row.label)).to.deep.equal(['0 Previous group', 'Alpha', 'Beta', 'Gamma']);
        expect(rows[0].size_value).to.equal('');
        expect(rows[1].group_id).to.equal(alphaId); expect(rows[1].size_value).to.equal('2');
        expect(rows[1].growthDated_value).to.equal('1'); expect(rows[1].growthObserved_value).to.equal('0');
        expect(rows[1].qc_value).to.equal('0'); expect(rows[1].qc_status).to.equal('partial');
        expect(Number(rows[1].qc_assessed)).to.be.lessThan(Number(rows[1].qc_eligible));
        expect(JSON.parse(rows[1].context)).to.include({ sortBy: 'name', sortDirection: 'asc', groups: 'comparison' });
      });
      prepareDownload('analytical-groups-results.json');
      cy.get(results).find('button[aria-label="Download displayed results (JSON)"]').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
        expect(report.groupTable).to.include({ sortBy: 'name', sortDirection: 'asc', scope: 'comparison', totalGroups: 4 });
        expect(report.groupTable.rows[1].id).to.equal(alphaId);
        expect(report.groupTable.rows[1].overview.growthObserved.value).to.equal(0);
        expect(report.groupTable.rows[1].overview.qc.status).to.equal('partial');
      });
    });
    it('sorts all matching groups before paging and retains the inspected group while reversing order', () => {
      display('tables');
      const overview = '[data-testid="hull-results-overview"]';
      cy.window().then((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        for (let i = 0; i < 24; i++) h.createLocalCohort('One record ' + String(i).padStart(2, '0'), ['A']);
        h.createLocalCohort('ZZ Largest group', ['A', 'B', 'C', 'D']);
      });
      cy.get(overview + ' tbody tr').should('have.length', 12);
      cy.get(overview).should('not.contain.text', 'ZZ Largest group');
      cy.get('#hull-results-sort').select('size');
      cy.get(overview + ' tbody .group-label').eq(0).should('have.text', 'G');
      cy.get(overview + ' tbody .group-label').eq(1).should('have.text', 'ZZ Largest group');
      cy.get(overview).contains('tbody tr', 'ZZ Largest group').contains('button', 'Inspect').click();
      cy.get('#hull-results-order').select('asc');
      cy.get(overview + ' tbody .group-label').first().should('have.text', 'One record 00');
      cy.get('.group-results h2').should('have.text', 'ZZ Largest group');
      cy.get('nav[aria-label="Result group pages"]').contains('button', 'Next groups').click();
      cy.get('nav[aria-label="Result group pages"]').should('contain.text', 'Page 2 of 3');
      cy.get('#hull-results-order').select('desc');
      cy.get('nav[aria-label="Result group pages"]').should('contain.text', 'Page 1 of 3');
      cy.get('#hull-results-search').type('One record');
      cy.get(overview + ' tbody tr').should('have.length', 12);
      cy.get('nav[aria-label="Result group pages"]').should('contain.text', 'Page 1 of 2');
      cy.get(overview + ' tbody .group-label').first().should('have.text', 'One record 00');
    });
    it('keeps drafts separate and updates the plots after applying or filtering', () => {
      cy.get('[data-testid="hull-result-dates"]').contains('button', 'Configure date distribution').click();
      hullField('hull-date-field', '');
      hullResults();
      cy.get(results).should('contain.text', 'Unapplied configuration');
      cy.get('[data-testid="hull-result-dates"]').find('svg').should('have.length', 1);
      cy.get('[data-testid="hull-result-dates"]').contains('button', 'Configure date distribution').click();
      cy.get('[data-testid="hull-apply-configuration"]').click(); hullResults();
      cy.get('[data-testid="hull-result-dates"]').should('contain.text', 'Choose a date field').find('svg').should('not.exist');
      cy.window().then((win: any) => win.commonService.setNetworkSubsetFilterState({
        node: { enabled: true, field: 'Case ID', operator: 'equals', value: 'C1' },
        link: { enabled: false, field: 'None', operator: 'contains', value: '' },
      }));
      cy.get(results).should('contain.text', '2 included / 4 loaded');
      cy.get('[data-testid="hull-result-missingness"]').should('contain.text', '0/2 missing').and('contain.text', '0%');
    });
    it('remains available from the View menu when 2D Network is closed', () => {
      cy.get('.lm_tab[title="2D Network"] .lm_title').click();
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.get('.lm_tab[title="2D Network"]').should('not.exist');
      cy.get('[data-testid="app-analysis-menu-button"]').click(); cy.get('[data-testid="app-analysis-menu-analytical-groups"]').click();
      cy.get(results).should('be.visible').and('contain.text', '4 included / 4 loaded');
      display('tables');
      cy.get('[data-testid="hull-result-missingness"]').contains('button', 'Select missing').click();
      cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.hasRenderer).to.equal(false); expect(hulls.selectedOriginalIds()).to.deep.equal(['C', 'D']);
      });
    });
    it('has no Global Settings tab and retains shared settings, cohorts and drafts after closing', () => {
      cy.get('[data-testid="app-global-settings-button"]').click();
      cy.get('#global-settings-modal').contains('.nav-link', 'Analytical Groups').should('not.exist');
      cy.closeGlobalSettings();
      cohortCreate('group'); cy.get('#cohort-new-name').type('Saved cohort');
      cy.get('[data-testid="cohort-manager"]').contains('button', 'Copy inspected group').click();
      cy.get('#cohort-name').clear().type('Retained draft');
      hullConfiguration('Dates'); hullField('hull-date-field', '');
      cy.window().then((win: any) => cy.wrap(win.commonService.visuals.microbeTrace.hulls.state.cohorts[0].id).as('cohortId'));
      cy.get('.lm_tab[title="Analytical Groups"] .lm_close_tab').click(); cy.get(results).should('not.exist');
      cy.window().should((win: any) => {
        const h = win.commonService.visuals.microbeTrace.hulls;
        expect(h.state.config.dateField).to.equal('Date'); expect(h.drafts.configurationDraft().config.dateField).to.equal('');
        expect(h.state.cohorts[0].name).to.equal('Saved cohort'); expect([...h.cohortDrafts.values()][0].name).to.equal('Retained draft');
        expect(win.commonService.normalizeViewName('Analytical Hulls Results')).to.equal('Analytical Groups');
      });
      openHullWorkspace('configuration'); hullConfiguration('Dates'); cy.get('#hull-date-field').invoke('text').should(text => expect(text.trim()).to.equal('Not configured'));
      cy.get('[data-testid="hull-inspector"]').contains('button', 'Discard changes').click();
      cy.get('@cohortId').then(id => { cohortEdit(String(id)); cy.get('#cohort-name').should('have.value', 'Retained draft'); });
      cy.get('[data-testid="cohort-manager"]').contains('button', 'Discard cohort draft').click();
    });
  });
});
