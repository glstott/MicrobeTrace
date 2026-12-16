/// <reference types="cypress" />
import { hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { prepareDownload } from '../../../support/download-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const parseCsv: (text: string, options: { header: true; skipEmptyLines: true }) => {
  data: Record<string, string>[]; errors: unknown[];
} = require('papaparse').parse;
type Mode = 'tables' | 'visualizations';
const history = '[data-testid="hull-history-comparisons"]';
const library = '[data-testid="hull-snapshot-library"]';
const extended = '[data-testid="hull-extended-comparisons"]';
const snapshotPages = library + ' nav[aria-label="Saved snapshot pages"]';
const groupPages = history + ' nav[aria-label="Growth group pages"]';
const periodPages = history + ' nav[aria-label="Growth period pages"]';
const overlapPages = extended + ' nav[aria-label="Additional comparison pages"]';
const recordId = (index: number) => 'R' + String(index).padStart(2, '0');
const records = Array.from({ length: 32 }, (_, index) => recordId(index));
const snapshotId = (index: number) => 'library-' + String(index).padStart(2, '0');
const growthName = (index: number) => 'Growth ' + String(index).padStart(2, '0');
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const display = (mode: Mode) => cy.get('[data-testid="hull-results-' + mode + '"]').click().should('have.attr', 'aria-pressed', 'true');
const picker = (root: string, label: string) => cy.get(root).contains('label', new RegExp('^' + label)).find('select');
const selected = (ids: string[]) => cy.window().should((win: any) =>
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal([...ids].sort()));
const growth = (index: number) => cy.get(history).find('article[aria-label="First-observation growth · ' + growthName(index) + '"]');
const groupNames = (indices: number[]) => cy.get(history).find('.plots > section > h3').should(headings =>
  expect([...headings].map(heading => heading.textContent.trim())).to.deep.equal(indices.map(growthName)));
const libraryRows = (indices: number[]) => cy.get(library).find('[data-snapshot-id]').should(rows =>
  expect([...rows].map(row => row.getAttribute('data-snapshot-id'))).to.deep.equal(indices.map(snapshotId)));
const overlapRows = (mode: Mode) => cy.get(extended).find('table[aria-label="' + (mode === 'tables' ? 'Overlap analysis data' : 'Exact membership combination chart') + '"] tbody tr');
const maskFromLabel = (label: string) => label === 'None of the compared groups' ? 0
  : label.split(' ∩ ').reduce((mask, name) => mask | 1 << (Number(name.replace('Overlap ', '')) - 1), 0);
const maskFromChart = (row: Element) => Array.from({ length: 5 }, (_, index) => index).reduce((mask, index) =>
  row.children[index].getAttribute('aria-label') === 'Included in Overlap ' + (index + 1) ? mask | 1 << index : mask, 0);
const csvFile = (file: string, check: (rows: Record<string, string>[]) => void) =>
  cy.readFile(Cypress.config('downloadsFolder') + '/' + file, 'utf8').then(text => {
    const parsed = parseCsv(String(text), { header: true, skipEmptyLines: true }); expect(parsed.errors).to.deep.equal([]); check(parsed.data);
  });
const exportResults = (check: (report: any) => void) => {
  prepareDownload('analytical-groups-results.json'); cy.get('button[aria-label="Download displayed results (JSON)"]').click();
  cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should(check);
};
const seedGroups = (definitions: [string, string[]][]) => cy.window().then((win: any) => {
  const hulls = win.commonService.visuals.microbeTrace.hulls;
  const ids = definitions.map(([name, members]) => hulls.localCohortGroupId(hulls.createLocalCohort(name, members)));
  ids.forEach(id => hulls.toggleCompare(id)); hulls.configure();
  expect(hulls.state.compared).to.deep.equal(ids); return ids as string[];
});
const openComparison = (analysis: string) => {
  hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-comparison-analysis').select(analysis);
};
const seedLibrary = () => {
  seedGroups([['Library cohort', ['R00', 'R01']]]); openComparison('snapshots');
  cy.get(history).contains('label', /^Snapshot name/).find('input').type('Seed');
  cy.get(history).contains('button', /^Save comparison snapshot$/).click(); cy.get(history).should('contain.text', 'Saved “Seed”');
  cy.window().then((win: any) => {
    const state = win.commonService.session.state, seed = state.analyticalGroupSnapshots.snapshots[0];
    state.analyticalGroupSnapshots = { version: 1, snapshots: Array.from({ length: 17 }, (_, offset) => ({ ...copy<any>(seed),
      id: snapshotId(offset + 1), name: 'Review ' + String(offset + 1).padStart(2, '0'),
      capturedAt: '2026-01-' + String(offset + 1).padStart(2, '0') + 'T12:00:00.000Z',
    })) };
    win.commonService.visuals.microbeTrace.hulls.changes.next();
  });
  picker(history, 'Before snapshot').select(snapshotId(1)); picker(history, 'After snapshot').select(snapshotId(17));
  cy.get(library).contains('summary', /^Saved snapshots \(17\)$/).click();
};
const saveWholeLibrary = (name: string, check: (snapshots: any[]) => void) => {
  saveSessionFromFileMenu(name);
  cy.readFile(Cypress.config('downloadsFolder') + '/' + name + '.microbetrace', 'utf8').then(text =>
    check(JSON.parse(String(text)).session.state.analyticalGroupSnapshots.snapshots));
};
const seedGrowth = () => {
  seedGroups(Array.from({ length: 9 }, (_, index) => [growthName(index + 1), index === 8 ? records : [recordId(index + 1)]] as [string, string[]]));
  openComparison('trends'); picker(history, 'Growth period').select('month'); picker(history, 'Period alignment').select('calendar');
  cy.get(history).contains('label', /^Number of periods/).find('input').clear().type('25').blur();
  cy.get(groupPages).should('contain.text', 'Group page 1 of 3'); cy.get(periodPages).should('contain.text', 'Period page 1 of 3');
};
const seedOverlaps = () => {
  const definitions = Array.from({ length: 5 }, (_, index) => ['Overlap ' + (index + 1), records.filter((_, mask) => !!(mask & 1 << index))] as [string, string[]]);
  return seedGroups(definitions);
};
function checkCombinations(rows: any[], masks: number[], ids: string[], csv: boolean): void {
  expect(rows).to.have.length(masks.length);
  const actual = rows.map(row => {
    const included: string[] = csv ? JSON.parse(row.included_group_ids) : row.groupIds;
    const excluded: string[] = csv ? JSON.parse(row.excluded_group_ids) : row.excludedGroupIds;
    expect(included.every(id => ids.includes(id))).to.equal(true);
    const mask = included.reduce((value, id) => value | 1 << ids.indexOf(id), 0);
    expect(excluded).to.deep.equal(ids.filter((_, index) => !(mask & 1 << index)));
    expect(csv ? JSON.parse(row.original_ids) : row.affectedIds).to.deep.equal([recordId(mask)]);
    expect(Number(csv ? row.count : row.value)).to.equal(1); expect(Number(row.total)).to.equal(masks.length);
    return mask;
  });
  expect(actual.sort((a, b) => a - b)).to.deep.equal([...masks].sort((a, b) => a - b));
}

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups larger collection paging — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Paging_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        Object.assign(hulls.state.config, { dateField: 'Date', referenceDate: '2027-01-31', unit: 'records' });
        hulls.configure(); expect(hulls.context.includedIds.size).to.equal(32); hulls.selectRecords(['R31']);
      });
    });

    (['tables', 'visualizations'] as const).forEach(mode => {
      it('clamps a 17-snapshot library after last-page deletion and keeps off-page Undo focus and identities — ' + mode, () => {
        seedLibrary(); display(mode);
        let original: any;
        cy.window().then((win: any) => { original = copy(win.commonService.session.state.analyticalGroupSnapshots.snapshots[0]); });
        libraryRows([17, 16, 15, 14, 13, 12, 11, 10]); cy.get(snapshotPages).contains('button', /^Previous snapshots$/).should('be.disabled');
        cy.get(snapshotPages).contains('button', /^Next snapshots$/).click(); libraryRows([9, 8, 7, 6, 5, 4, 3, 2]);
        display(mode === 'tables' ? 'visualizations' : 'tables');
        cy.get(snapshotPages).should('contain.text', 'Page 2 of 3'); libraryRows([9, 8, 7, 6, 5, 4, 3, 2]);
        cy.get(snapshotPages).contains('button', /^Next snapshots$/).click(); libraryRows([1]);
        cy.get(snapshotPages).contains('button', /^Next snapshots$/).should('be.disabled');
        cy.get(library).find('button[aria-label="Delete snapshot Review 01"]').click();
        cy.get(snapshotPages).should('contain.text', 'Page 2 of 2'); libraryRows([9, 8, 7, 6, 5, 4, 3, 2]);
        picker(history, 'Before snapshot').should('have.value', snapshotId(1)).find('option:selected').should('have.text', 'Unavailable saved snapshot');
        cy.get(library).contains('button', /^Undo deletion$/).should('have.focus').click();
        cy.get(snapshotPages).should('contain.text', 'Page 2 of 3'); libraryRows([9, 8, 7, 6, 5, 4, 3, 2]);
        cy.get(library).find('input[type="search"]').should('have.focus').and('be.visible');
        picker(history, 'Before snapshot').should('have.value', snapshotId(1)).find('option:selected').should('contain.text', 'Review 01');
        cy.get(history).should('contain.text', 'Retained: 2 historical'); selected(['R31']);
        cy.get(snapshotPages).contains('button', /^Next snapshots$/).click(); libraryRows([1]);
        prepareDownload('analytical-group-snapshot.json'); cy.get(library).find('button[aria-label="Download snapshot Review 01 JSON"]').click();
        cy.readFile(Cypress.config('downloadsFolder') + '/analytical-group-snapshot.json').should((value: any) => expect(value.snapshot).to.deep.equal(original));
        saveWholeLibrary('library-paging-' + renderer + '-' + mode + '-' + Date.now(), snapshots => {
          expect(snapshots.map(snapshot => snapshot.id)).to.deep.equal(Array.from({ length: 17 }, (_, index) => snapshotId(index + 1)));
          expect(snapshots[0]).to.deep.equal(original);
        });
      });
    });

    it('resets filtered snapshot pages after rename and empty searches while saving the full library', () => {
      seedLibrary(); display('tables');
      [0, 1].forEach(() => cy.get(snapshotPages).contains('button', /^Next snapshots$/).click()); libraryRows([1]);
      cy.get(library).find('input[type="search"]').type('Review 0');
      cy.get(snapshotPages).should('contain.text', 'Page 1 of 2'); libraryRows([9, 8, 7, 6, 5, 4, 3, 2]);
      cy.get(snapshotPages).contains('button', /^Next snapshots$/).click(); libraryRows([1]); display('visualizations');
      cy.get(snapshotPages).should('contain.text', 'Page 2 of 2'); cy.get(library).find('input[type="search"]').should('have.value', 'Review 0');
      cy.get(library).find('button[aria-label="Rename snapshot Review 01"]').click();
      cy.get(library).contains('label', /^New snapshot name/).find('input').clear().type('Archived{enter}');
      libraryRows([9, 8, 7, 6, 5, 4, 3, 2]); cy.get(snapshotPages).should('not.exist');
      picker(history, 'Before snapshot').should('have.value', snapshotId(1)).find('option:selected').should('contain.text', 'Archived');
      saveWholeLibrary('filtered-library-' + renderer + '-' + Date.now(), snapshots => {
        expect(snapshots).to.have.length(17); expect(snapshots.find(snapshot => snapshot.id === snapshotId(1)).name).to.equal('Archived');
        expect(snapshots.find(snapshot => snapshot.id === snapshotId(17)).name).to.equal('Review 17');
      });
      cy.get(library).find('input[type="search"]').clear().type('no matching snapshot');
      cy.get(library).find('[data-snapshot-id]').should('not.exist'); cy.get(library).should('contain.text', 'No snapshots match this search.');
      display('tables'); cy.get(snapshotPages).should('not.exist'); cy.get(library).find('input[type="search"]').clear();
      cy.get(snapshotPages).should('contain.text', 'Page 1 of 3'); libraryRows([17, 16, 15, 14, 13, 12, 11, 10]); selected(['R31']);
    });

    it('keeps nine growth groups and 25 periods aligned across modes, uses a shared scale and exports all hidden data', () => {
      seedGrowth(); display('tables'); groupNames([1, 2, 3, 4]);
      cy.get(groupPages).contains('button', /^Previous growth groups$/).should('be.disabled');
      cy.get(periodPages).contains('button', /^Previous periods$/).should('be.disabled');
      cy.get(periodPages).contains('button', /^Next periods$/).click();
      growth(1).find('tbody tr').should('have.length', 12).first().should('contain.text', '2026-01-01');
      display('visualizations'); cy.get(periodPages).should('contain.text', 'Period page 2 of 3');
      // The largest group is off page. Its 32 records must still set the common scale.
      growth(1).find('svg .bar-value').first().should(bar => expect(Number(bar.attr('width'))).to.be.closeTo(365 / 32, .01));
      cy.get(groupPages).contains('button', /^Next growth groups$/).click(); groupNames([5, 6, 7, 8]);
      display('tables'); cy.get(groupPages).should('contain.text', 'Group page 2 of 3'); cy.get(periodPages).should('contain.text', 'Period page 2 of 3');
      cy.get(groupPages).contains('button', /^Next growth groups$/).click(); groupNames([9]);
      growth(9).find('tbody tr').should('have.length', 12).first().find('td').first().should('have.text', '32');
      cy.get('#hull-results-search').type('Growth 01'); cy.get('[data-testid="hull-results-overview"] tbody tr').should('have.length', 1);
      cy.get(groupPages).should('contain.text', 'Group page 3 of 3'); groupNames([9]);
      display('visualizations'); growth(9).find('svg .bar-value').first().should('have.attr', 'width', '365');
      growth(9).find('svg [role="button"][aria-label*="2026-01-01."]').scrollIntoView().click(); selected(records);
      display('tables'); cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.selectRecords(['R31']));
      growth(9).find('button[aria-label="Select original records for 2026-01-01"]').click(); selected(records);
      cy.get(periodPages).contains('button', /^Next periods$/).click(); growth(9).find('tbody tr').should('have.length', 1).and('contain.text', '2027-01-01');
      display('visualizations'); growth(9).find('svg [data-plot-bar]').should('have.length', 1);
      cy.get(periodPages).contains('button', /^Next periods$/).should('be.disabled'); cy.get(groupPages).contains('button', /^Next growth groups$/).should('be.disabled');
      prepareDownload('analytical-groups-growth-trend.csv'); growth(9).find('button[aria-label$="table as CSV"]').click();
      csvFile('analytical-groups-growth-trend.csv', rows => {
        expect(rows).to.have.length(25); expect(rows[0].period_start.slice(0, 10)).to.equal('2025-01-01');
        expect(rows[24].period_start.slice(0, 10)).to.equal('2027-01-01'); expect(rows[12]).to.include({ count: '32', total: '32', percentage: '100' });
        expect(JSON.parse(rows[12].original_ids)).to.deep.equal(records); expect(rows.reduce((sum, row) => sum + Number(row.count), 0)).to.equal(32);
      });
      exportResults(report => {
        expect(report.groupTable.rows).to.have.length(1);
        const series = report.historicalComparison.series; expect(series.map((entry: any) => entry.label)).to.deep.equal(Array.from({ length: 9 }, (_, index) => growthName(index + 1)));
        series.forEach((entry: any) => expect(entry.plot.rows).to.have.length(25)); expect(series[8].plot.rows[12].affectedIds).to.deep.equal(records);
      });
      cy.get(groupPages).contains('button', /^Previous growth groups$/).click(); groupNames([5, 6, 7, 8]);
      cy.get(groupPages).contains('button', /^Previous growth groups$/).click(); groupNames([1, 2, 3, 4]);
      cy.get(periodPages).should('contain.text', 'Period page 3 of 3'); cy.get(groupPages).contains('button', /^Previous growth groups$/).should('be.disabled'); selected(records);
    });

    it('clamps growth group pages after comparison removal and resets period pages when the period count shrinks', () => {
      seedGrowth(); display('tables');
      [0, 1].forEach(() => cy.get(groupPages).contains('button', /^Next growth groups$/).click());
      [0, 1].forEach(() => cy.get(periodPages).contains('button', /^Next periods$/).click()); groupNames([9]);
      cy.window().then((win: any) => { const hulls = win.commonService.visuals.microbeTrace.hulls; hulls.state.compared = hulls.state.compared.slice(0, 4); hulls.changes.next(); });
      groupNames([1, 2, 3, 4]); cy.get(groupPages).should('not.exist'); cy.get(periodPages).should('contain.text', 'Period page 3 of 3');
      cy.get(periodPages).contains('button', /^Previous periods$/).click(); display('visualizations');
      growth(1).find('svg .bar-value').first().should('have.attr', 'width', '365');
      cy.get(history).contains('label', /^Number of periods/).find('input').clear().type('2').blur();
      cy.get(periodPages).should('not.exist'); display('tables');
      growth(1).find('tbody tr').should('have.length', 2).first().should('contain.text', '2026-12-01'); selected(['R31']);
      exportResults(report => {
        expect(report.historicalComparison.series).to.have.length(4);
        report.historicalComparison.series.forEach((entry: any) => expect(entry.plot.rows).to.have.length(2));
      });
    });

    it('pages all 32 exact combinations consistently across modes and resets after a population filter', () => {
      let ids: string[]; seedOverlaps().then(value => { ids = value; }); openComparison('overlaps');
      picker(extended, 'Overlap analysis').select('combinations'); display('visualizations');
      cy.get(overlapPages).contains('button', /^Previous rows$/).should('be.disabled');
      const seen: number[] = [];
      [12, 12, 8].forEach((count, page) => {
        cy.get(overlapPages).should('contain.text', 'Page ' + (page + 1) + ' of 3 · 32 rows');
        let masks: number[];
        overlapRows('visualizations').should('have.length', count).then(rows => { masks = [...rows].map(maskFromChart); seen.push(...masks); });
        display('tables'); overlapRows('tables').should('have.length', count).should(rows =>
          expect([...rows].map(row => maskFromLabel(row.querySelector('th')!.textContent.trim()))).to.deep.equal(masks));
        display('visualizations'); cy.get(overlapPages).should('contain.text', 'Page ' + (page + 1) + ' of 3');
        if (page < 2) cy.get(overlapPages).contains('button', /^Next rows$/).click();
      });
      cy.then(() => expect([...seen].sort((a, b) => a - b)).to.deep.equal(Array.from({ length: 32 }, (_, index) => index)));
      cy.get(overlapPages).contains('button', /^Next rows$/).should('be.disabled');
      overlapRows('visualizations').first().then(row => { const mask = maskFromChart(row[0]); cy.wrap(row).find('button').click(); selected([recordId(mask)]); });
      display('tables'); overlapRows('tables').first().then(row => { const mask = maskFromLabel(row.find('th').text().trim()); cy.wrap(row).find('button').click(); selected([recordId(mask)]); });
      cy.get('#hull-results-search').type('Overlap 1'); cy.get(overlapPages).should('contain.text', 'Page 3 of 3 · 32 rows');
      prepareDownload('analytical-groups-overlap-combinations.csv'); cy.get(extended).contains('button', /^Overlap CSV$/).click();
      csvFile('analytical-groups-overlap-combinations.csv', rows => checkCombinations(rows, Array.from({ length: 32 }, (_, index) => index), ids, true));
      exportResults(report => {
        expect(report.groupTable.rows).to.have.length(1); expect(report.extendedComparison.intersections.groups).to.have.length(5);
        checkCombinations(report.extendedComparison.intersections.combinations, Array.from({ length: 32 }, (_, index) => index), ids, false);
      });
      cy.get(overlapPages).contains('button', /^Previous rows$/).click(); cy.get(overlapPages).should('contain.text', 'Page 2 of 3 · 32 rows');
      overlapRows('tables').should('have.length', 12); cy.get(overlapPages).contains('button', /^Next rows$/).click(); overlapRows('tables').should('have.length', 8);
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls; hulls.selectRecords(['R31']);
        win.commonService.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'R00').visible = false; hulls.configure();
      });
      cy.get(overlapPages).should('contain.text', 'Page 1 of 3 · 31 rows'); cy.get(overlapPages).contains('button', /^Previous rows$/).should('be.disabled');
      cy.get(extended).should('contain.text', '31 included originals.'); display('visualizations'); overlapRows('visualizations').should('have.length', 12); selected(['R31']);
      [0, 1].forEach(() => cy.get(overlapPages).contains('button', /^Next rows$/).click());
      cy.get(overlapPages).should('contain.text', 'Page 3 of 3 · 31 rows'); overlapRows('visualizations').should('have.length', 7);
      display('tables'); overlapRows('tables').should('have.length', 7); cy.get(overlapPages).contains('button', /^Next rows$/).should('be.disabled');
      prepareDownload('analytical-groups-overlap-combinations.csv'); cy.get(extended).contains('button', /^Overlap CSV$/).click();
      csvFile('analytical-groups-overlap-combinations.csv', rows => checkCombinations(rows, Array.from({ length: 31 }, (_, index) => index + 1), ids, true));
    });

    it('keeps the pairwise table page through matrix mode and exports every pair before shrinking the comparison', () => {
      let ids: string[]; seedOverlaps().then(value => { ids = value; }); openComparison('overlaps'); display('tables');
      cy.get(overlapPages).should('contain.text', 'Page 1 of 2 · 15 rows'); overlapRows('tables').should('have.length', 12);
      cy.get(overlapPages).contains('button', /^Previous rows$/).should('be.disabled');
      cy.get(overlapPages).contains('button', /^Next rows$/).click();
      overlapRows('tables').should('have.length', 3).should(rows => expect([...rows].map(row => row.querySelector('th')!.textContent.trim()))
        .to.deep.equal(['Overlap 4', 'Overlap 4 ∩ Overlap 5', 'Overlap 5']));
      cy.get(overlapPages).contains('button', /^Next rows$/).should('be.disabled'); display('visualizations'); cy.get(overlapPages).should('not.exist');
      cy.get(extended).find('table[aria-label="Pairwise intersection matrix"] tbody tr').should('have.length', 5).each(row => cy.wrap(row).find('button').should('have.length', 5));
      cy.get(extended).find('button[aria-label="Overlap 4 and Overlap 5: select 8 shared records"]').scrollIntoView().click(); selected(records.slice(24));
      display('tables'); cy.get(overlapPages).should('contain.text', 'Page 2 of 2 · 15 rows'); overlapRows('tables').should('have.length', 3);
      cy.get('#hull-results-search').type('Overlap 1'); cy.get(overlapPages).should('contain.text', 'Page 2 of 2 · 15 rows');
      prepareDownload('analytical-groups-overlap-pairs.csv'); cy.get(extended).contains('button', /^Overlap CSV$/).click();
      csvFile('analytical-groups-overlap-pairs.csv', rows => {
        expect(rows).to.have.length(15); expect(rows.reduce((sum, row) => sum + Number(row.count), 0)).to.equal(160);
        expect(new Set(rows.map(row => row.intersection_id)).size).to.equal(15);
        const pairs = [[0], [0, 1], [0, 2], [0, 3], [0, 4], [1], [1, 2], [1, 3], [1, 4], [2], [2, 3], [2, 4], [3], [3, 4], [4]];
        expect(rows.map(row => JSON.parse(row.included_group_ids))).to.deep.equal(pairs.map(pair => pair.map(index => ids[index])));
        rows.forEach(row => {
          const groupIds: string[] = JSON.parse(row.included_group_ids); expect(groupIds.every(id => ids.includes(id))).to.equal(true);
          expect(row).to.include({ total: '32', intersection_type: 'pairwise inclusive', count: groupIds.length === 1 ? '16' : '8' });
          expect(JSON.parse(row.excluded_group_ids)).to.deep.equal([]);
        });
        expect(JSON.parse(rows[13].original_ids)).to.deep.equal(records.slice(24));
      });
      exportResults(report => { expect(report.extendedComparison.intersections.pairs).to.have.length(15); expect(report.extendedComparison.intersections.combinations).to.have.length(32); });
      cy.get(overlapPages).contains('button', /^Previous rows$/).click(); overlapRows('tables').should('have.length', 12);
      cy.get(overlapPages).contains('button', /^Previous rows$/).should('be.disabled'); cy.get(overlapPages).contains('button', /^Next rows$/).click();
      cy.window().then((win: any) => { const hulls = win.commonService.visuals.microbeTrace.hulls; hulls.state.compared = ids.slice(0, 3); hulls.changes.next(); });
      cy.get(overlapPages).should('not.exist'); overlapRows('tables').should('have.length', 6); selected(records.slice(24));
    });
  });
});
