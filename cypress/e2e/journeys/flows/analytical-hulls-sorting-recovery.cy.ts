/// <reference types="cypress" />
import { hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { prepareDownload } from '../../../support/download-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const parseCsv: (text: string, options: { header: true; skipEmptyLines: true }) => {
  data: Record<string, string>[]; errors: unknown[];
} = require('papaparse').parse;
type Mode = 'tables' | 'visualizations';
const root = '[data-testid="analytical-hulls-results"]';
const catalog = root + ' section[aria-label="Group results collection"]';
const plot = catalog + ' [data-testid="hull-result-sizes"]';
const progress = '[data-testid="hull-overview-progress"]';
const download = 'button[aria-label="Download displayed results (JSON)"]';
const name = (index: number) => 'Sort ' + String(index).padStart(2, '0');
const names = Array.from({ length: 12 }, (_, index) => index + 1);
const ranked = [15, ...names.slice(0, 11)];
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const selected = () => cy.window().should((win: any) =>
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(['D']));
const labels = (mode: Mode, indices: number[]) => cy.get(mode === 'tables'
  ? catalog + ' [data-testid="hull-results-overview"] tbody .group-label' : plot + ' svg .row-label title')
  .should(elements => expect([...elements].map(element => element.textContent.trim())).to.deep.equal(indices.map(name)));
const firstSize = (mode: Mode, value: number) => cy.get(mode === 'tables'
  ? catalog + ' tbody tr:first-child td:first-of-type .overview-value' : plot + ' svg [data-plot-bar="0"] text[x="565"]')
  .should('have.text', String(value));
const alert = () => cy.get(catalog).children('[role="alert"]');
const ready = (mode: Mode, indices: number[]) => {
  cy.get(progress).should('not.exist'); alert().should('not.exist'); labels(mode, indices);
  cy.get(root).find(download).should('not.be.disabled');
};

interface PendingSort {
  resolve?: () => void;
  reject?: () => void;
  restore?: () => void;
  completion?: () => Promise<void>;
  revision?: string;
  summary?: any;
}
function pauseLastAssessment(): PendingSort {
  const pending: PendingSort = {};
  cy.get('app-analytical-hulls-results').then(host => cy.window().then((win: any) => {
    expect(win.ng?.getComponent, 'development component access').to.be.a('function');
    const view = win.ng.getComponent(host[0]), hulls = win.commonService.visuals.microbeTrace.hulls;
    const target = hulls.groups.find((group: any) => group.label === name(15)).id;
    pending.revision = hulls.context.revision;
    // Wait for the real ranking promise after releasing a late assessment, so a
    // negative assertion cannot pass before the obsolete continuation runs.
    const rankings = cy.spy(view, 'rankGroups');
    pending.completion = () => rankings.getCall(0).returnValue;
    const original = hulls.resolvedSummary.bind(hulls); let held = false;
    const assessment = cy.stub(hulls, 'resolvedSummary').callsFake((id: string) => {
      const result = original(id);
      if (id !== target || held) return result;
      held = true;
      return result.then((summary: any) => new win.Promise((resolve: (summary: any) => void, reject: (error: Error) => void) => {
        pending.summary = summary;
        pending.resolve = () => resolve(summary);
        pending.reject = () => reject(new win.Error('Sorting assessment unavailable'));
      }));
    });
    pending.restore = () => assessment.restore();
  }));
  return pending;
}
function startSort(pending: PendingSort): void {
  cy.get('#hull-results-sort').select('size');
  cy.wrap(null).should(() => {
    expect(pending.resolve, 'off-page assessment is pending').to.be.a('function');
    expect(pending.summary.metrics.size.value, 'the real unfiltered size is captured').to.equal(3);
  });
  cy.get(progress).scrollIntoView().should('be.visible').and('contain.text', '/15 assessed');
  cy.get(progress).contains('button', /^Cancel sorting$/).should('not.be.disabled');
  cy.get(root).find(download).should('be.disabled');
  cy.get(plot).should('not.exist');
}
const finishSort = (pending: PendingSort, reject = false) => cy.then(() => {
  pending.restore!();
  if (reject) pending.reject!(); else pending.resolve!();
  return pending.completion!();
});

interface ExportExpectation {
  indices: number[];
  sort: 'name' | 'size';
  direction: 'asc' | 'desc';
  total?: number;
  search?: string;
  largestSize?: number;
  revision?: string;
}
function exportOverview(ids: string[], expected: ExportExpectation): void {
  const size = (index: number) => index === 15 ? expected.largestSize ?? 3 : 1;
  prepareDownload('analytical-groups-results.json');
  cy.get(root).find(download).should('not.be.disabled').click();
  cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-results.json').should((report: any) => {
    expect(report.groupTable).to.include({ scope: 'comparison', sortBy: expected.sort, sortDirection: expected.direction,
      search: expected.search || '', page: 1, totalGroups: expected.total ?? 15 });
    expect(report.groupTable.rows.map((row: any) => row.label)).to.deep.equal(expected.indices.map(name));
    expect(report.groupTable.rows.map((row: any) => row.id)).to.deep.equal(expected.indices.map(index => ids[index - 1]));
    expect(report.groupTable.rows.map((row: any) => row.overview.size.value)).to.deep.equal(expected.indices.map(size));
    if (expected.revision) expect(report.revision).to.equal(expected.revision);
  });
  prepareDownload('analytical-groups-sizes.csv'); cy.get(plot).contains('button', /^Table CSV$/).click();
  cy.readFile(Cypress.config('downloadsFolder') + '/analytical-groups-sizes.csv', 'utf8').then(text => {
    const parsed = parseCsv(String(text), { header: true, skipEmptyLines: true });
    expect(parsed.errors).to.deep.equal([]); expect(parsed.data.map(row => row.label)).to.deep.equal(expected.indices.map(name));
    parsed.data.forEach((row, position) => {
      expect(row).to.include({ group_id: ids[expected.indices[position] - 1], size_value: String(size(expected.indices[position])),
        count: String(size(expected.indices[position])), export_scope: 'table' });
      const context = JSON.parse(row.context);
      expect(context).to.include({ groups: 'comparison', sortBy: expected.sort, sortDirection: expected.direction,
        search: expected.search || '', page: 1, totalGroups: expected.total ?? 15 });
      if (expected.revision) expect(context.revision).to.equal(expected.revision);
    });
  });
}

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups sorting cancellation and recovery — ' + renderer, () => {
    let ids: string[];
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        hulls.state.config.unit = 'records';
        ids = Array.from({ length: 15 }, (_, offset) => hulls.localCohortGroupId(
          hulls.createLocalCohort(name(offset + 1), offset === 14 ? ['A', 'B', 'C'] : ['A'])));
        hulls.state.compared = [...ids]; hulls.configure(); hulls.inspectGroup(ids[0]); hulls.selectRecords(['D']);
      });
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-results-sort').select('name');
    });

    (['tables', 'visualizations'] as const).forEach(mode => {
      const showMode = () => {
        cy.get('[data-testid="hull-results-' + mode + '"]').click().should('have.attr', 'aria-pressed', 'true');
        if (mode === 'visualizations') cy.get('#hull-overview-measure').select('size');
        ready(mode, names);
      };

      it('cancels before an assessment finishes, ignores its late result and permits a fresh sort and exports — ' + mode, () => {
        showMode(); const pending = pauseLastAssessment(); startSort(pending);
        cy.get(progress).contains('button', /^Cancel sorting$/).click();
        cy.get('#hull-results-sort').should('have.value', 'name'); cy.get('#hull-results-order').should('have.value', 'asc');
        ready(mode, names); selected();
        cy.get('[aria-label="Selected group results"] h2').should('have.text', name(1));
        finishSort(pending); ready(mode, names);
        cy.then(() => exportOverview(ids, { indices: names, sort: 'name', direction: 'asc' }));
        cy.get('#hull-results-sort').select('size'); ready(mode, ranked); firstSize(mode, 3);
        cy.get('[aria-label="Selected group results"] h2').should('have.text', name(1)); selected();
        cy.then(() => exportOverview(ids, { indices: ranked, sort: 'size', direction: 'desc' }));
      });

      (['Retry sorting', 'Show by name'] as const).forEach(recovery => {
        it('recovers a failed assessment using ' + recovery + ' and reenables accurate downloads — ' + mode, () => {
          showMode(); const pending = pauseLastAssessment(); startSort(pending); finishSort(pending, true);
          cy.get(progress).should('not.exist');
          alert().scrollIntoView().should('be.visible').and('contain.text', 'Could not sort groups. Sorting assessment unavailable');
          cy.get(root).find(download).should('be.disabled'); cy.get(plot).should('not.exist'); selected();
          alert().contains('button', new RegExp('^' + recovery + '$')).click();
          const retry = recovery === 'Retry sorting'; ready(mode, retry ? ranked : names);
          cy.get('#hull-results-sort').should('have.value', retry ? 'size' : 'name');
          cy.get('#hull-results-order').should('have.value', retry ? 'desc' : 'asc');
          cy.then(() => exportOverview(ids, { indices: retry ? ranked : names, sort: retry ? 'size' : 'name', direction: retry ? 'desc' : 'asc' }));
          if (!retry) { cy.get('#hull-results-sort').select('size'); ready(mode, ranked); }
          firstSize(mode, 3); selected();
        });
      });

      it('keeps a newer overview search and its exports when the superseded sort later fails — ' + mode, () => {
        showMode(); const pending = pauseLastAssessment(); startSort(pending);
        cy.get('#hull-results-search').type(name(14)); ready(mode, [14]);
        finishSort(pending, true); ready(mode, [14]);
        cy.get('#hull-results-search').should('have.value', name(14));
        cy.get('#hull-results-sort').should('have.value', 'size'); selected();
        cy.then(() => exportOverview(ids, { indices: [14], sort: 'size', direction: 'desc', total: 1, search: name(14) }));
      });

      it('uses the new included population after filtering and rejects the old assessment value in charts, tables and exports — ' + mode, () => {
        showMode(); const pending = pauseLastAssessment(); startSort(pending); let revision: string;
        cy.window().then((win: any) => {
          const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
          common.session.data.nodes.find((node: any) => (node._id ?? node.id) === 'C').visible = false; hulls.configure();
          revision = hulls.context.revision; expect(revision).not.to.equal(pending.revision);
          expect([...hulls.context.includedIds].sort()).to.deep.equal(['A', 'B', 'D']);
        });
        ready(mode, ranked); firstSize(mode, 2);
        finishSort(pending); ready(mode, ranked); firstSize(mode, 2); selected();
        cy.then(() => exportOverview(ids, { indices: ranked, sort: 'size', direction: 'desc', largestSize: 2, revision }));
      });

      it('preserves incoming session ordering and preferences when the outgoing sort later fails — ' + mode, () => {
        showMode();
        const path = Cypress.config('downloadsFolder') + '/pending-sort-session-' + renderer + '-' + mode + '-' + Date.now() + '.microbetrace';
        let outgoing: any, preferences: any, incomingSelected: string[];
        cy.window().then((win: any) => {
          outgoing = win.commonService.session.state;
          const stash = copy<any>(win.commonService.visuals.microbeTrace.buildSessionStash());
          Object.assign(stash.session.state.analyticalGroupsView, { sortBy: 'name', sortDirection: 'desc', displayMode: mode });
          preferences = copy(stash.session.state.analyticalGroupsView); return stash;
        }).then(stash => cy.writeFile(path, stash));
        const pending = pauseLastAssessment(); startSort(pending);
        cy.get('[data-testid="app-file-menu-button"]').click();
        cy.get('.mat-menu-panel:visible, .mat-mdc-menu-panel:visible').contains('button', /^Add Data$/).click();
        cy.get('FilesComponent').should('exist');
        cy.get('body').then(body => cy.get(body.find('#overlay:visible #fileDropRef').length ? '#fileDropRef' : '#data-files1').selectFile(path, { force: true }));
        cy.window().should((win: any) => expect(win.commonService.session.state).not.to.equal(outgoing));
        waitForProcessingDialogToClear(); openHullWorkspace('results');
        const descending = Array.from({ length: 12 }, (_, offset) => 15 - offset);
        ready(mode, descending);
        cy.window().then((win: any) => {
          expect(win.commonService.session.state.analyticalGroupsView).to.deep.equal(preferences);
          incomingSelected = [...win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()].sort();
        });
        finishSort(pending, true); ready(mode, descending);
        cy.get('#hull-results-sort').should('have.value', 'name'); cy.get('#hull-results-order').should('have.value', 'desc');
        cy.get('[data-testid="hull-results-' + mode + '"]').should('have.attr', 'aria-pressed', 'true');
        cy.window().should((win: any) => {
          expect(win.commonService.session.state.analyticalGroupsView).to.deep.equal(preferences);
          expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(incomingSelected);
        });
        cy.then(() => exportOverview(ids, { indices: descending, sort: 'name', direction: 'desc' }));
      });
    });
  });
});
