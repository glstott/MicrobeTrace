/// <reference types="cypress" />
import JSZip from 'jszip';
import { goToTableView, installSaveAsCaptureHook, saveSessionFromFileMenu, writeCapturedDownloadToDisk } from '../../support/journey-helpers';
import { openTableColumnPicker, setTableFilterType, setTableFilterValue, clearTableFilterValue, selectTableDataset } from '../../support/table-helpers';

function openCohortPicker(): void {
  cy.get('[data-testid="investigation-cohort-picker"] > button').then($button => {
    if ($button.attr('aria-expanded') !== 'true') cy.wrap($button).click();
  });
  cy.get('[data-testid="investigation-cohort-picker"] .picker-popup').should('be.visible');
}
function closeCohortPicker(): void {
  cy.get('[data-testid="investigation-cohort-picker"] input[type=search]').type('{esc}');
  cy.get('[data-testid="investigation-cohort-picker"] .picker-popup').should('not.exist');
}

describe('Cohorts created with Nodes table filters', () => {
  it('compares independent cohort results and preserves both outputs and their target in a bundle', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', { force: true });
    let selection: string, selected: string, recorded: any[];
    cy.window({ timeout: 60000 }).should((win: any) => {
      const c = win.commonService;
      expect(c.session.network.isFullyLoaded).to.equal(true);
      expect(c.session.data.nodes.map((node: any) => node._id).sort().join(',')).to.equal('A,B,C,D,E,F');
      expect(c.session.tabLoaded).to.equal(true); expect(c.pendingDashboardRestore).not.to.exist;
      expect(c.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
    }).then((win: any) => {
      const c = win.commonService;
      selection = JSON.stringify(c.session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id));
      selected = JSON.stringify(c.session.investigation.selectedCohortIds);
      c.session.investigation.cohorts.push({ id: 'northern-cases', name: 'Northern cases', nodeIds: ['A', 'B', 'C'] });
      c.investigationCalculations.notifyChanged(c.session);
    });
    cy.get('[data-testid="app-reproducibility-report-button"]').click();
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-calculation-tools"] > summary').click();
    cy.get('#scope-network-statistics').select('cohort');
    for (const id of ['cohort-left', 'northern-cases']) {
      cy.get('#calculation-cohort-network-statistics').select(id);
      cy.get('button[aria-label="Run Network statistics"]').click();
      cy.window({ timeout: 30000 }).should((win: any) => {
        expect(win.commonService.session.investigation.cohortResults.some((run: any) => run.operation === 'network-statistics' && run.cohortIds[0] === id)).to.equal(true);
      });
    }
    cy.get('[data-testid="investigation-cohort-comparison"] > summary').click();
    cy.get('[data-testid="investigation-cohort-comparison"] table').should('be.visible').and('contain', 'Left review').and('contain', 'Northern cases');
    cy.get('[data-testid="investigation-cohort-comparison"] thead th').should('have.length', 3);
    cy.window().then((win: any) => {
      const c = win.commonService;
      recorded = JSON.parse(JSON.stringify(c.session.investigation.cohortResults));
      expect(recorded.map(run => run.output.summary.linkCount)).to.deep.equal([1, 3]);
      expect(recorded.map(run => run.status)).to.deep.equal(['completed', 'completed']);
      expect(JSON.stringify(c.session.investigation.selectedCohortIds)).to.equal(selected);
      expect(JSON.stringify(c.session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id))).to.equal(selection);
    });
    cy.get('#calculation-cohort-network-statistics').select('cohort-left');
    cy.get('#preview-network-statistics').should('contain', 'Saved result: completed');
    cy.get('.p-dialog:visible .p-dialog-close-button').click();
    const name = `independent-cohorts-${Date.now()}`, path = `${Cypress.config('downloadsFolder')}/report-capture/${name}.zip`;
    installSaveAsCaptureHook(); saveSessionFromFileMenu(name, { compress: true });
    writeCapturedDownloadToDisk(`${name}.zip`, path);
    cy.readFile(path, 'base64', { log: false }).then(async content => {
      const zip = await JSZip.loadAsync(content, { base64: true });
      const report = await zip.file('investigation-record.html').async('string');
      const manifest = JSON.parse(await zip.file('investigation-manifest.json').async('string'));
      expect(manifest.investigation.cohortResults).to.have.length(2);
      expect(manifest.investigation.calculationCohorts['network-statistics']).to.equal('cohort-left');
      const doc = new DOMParser().parseFromString(report, 'text/html');
      expect(doc.querySelector('[data-cohort-operation="network-statistics"]').textContent).to.contain('Left review').and.to.contain('Northern cases');
      for (const run of recorded) expect(report).to.contain(run.id);
    });
    cy.visit('/?skipEula=1&skipDemoSession=1'); cy.get('#fileDropRef').selectFile(path, { force: true });
    cy.window({ timeout: 60000 }).should((win: any) => {
      const c = win.commonService;
      expect(c.session.network.isFullyLoaded).to.equal(true);
      expect(JSON.stringify(c.session.investigation.cohortResults)).to.equal(JSON.stringify(recorded));
      expect(c.session.investigation.calculationCohorts['network-statistics']).to.equal('cohort-left');
      expect(JSON.stringify(c.session.investigation.selectedCohortIds)).to.equal(selected);
      expect(JSON.stringify(c.session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id))).to.equal(selection);
    });
  });
  it('captures every matching page, ignores ordinary selection, rejects empty matches, and reopens fixed membership', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile(['cypress/fixtures/investigation/table-cohort-nodes.csv', 'cypress/fixtures/investigation/table-cohort-links.csv'], { force: true });
    cy.contains('button', /^Launch$/).should('be.enabled').click();
    cy.window({ timeout: 60000 }).should((win: any) => {
      expect(win.commonService.session.data.nodes).to.have.length(30);
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
    });
    goToTableView();
    cy.get('[data-testid="table-create-cohort"]').should('be.visible').and('contain', 'Save filtered rows as cohort (30)');
    cy.get('.table-wrapper .p-datatable-tbody > tr').first().click();
    let selection: string[], cohort: any;
    cy.window().then((win: any) => selection = win.commonService.session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id));
    openTableColumnPicker();
    cy.get('@tableColumnPicker').contains('label.picker-option', /^Age$/).click({ force: true });
    cy.get('body').type('{esc}');
    setTableFilterValue('Region', 'North');
    setTableFilterType('Age', '>=');
    setTableFilterValue('Age', '23');
    // No wait for the one-second filter delay: opening must apply pending filters first.
    cy.get('[data-testid="table-create-cohort"]').click();
    cy.get('[data-testid="table-cohort-count"]').should('contain', '12 matching nodes across all pages');
    cy.get('[data-testid="table-cohort-name"]').type('Northern adults');
    cy.get('[data-testid="table-cohort-confirm"]').click();
    const expected = Array.from({ length: 12 }, (_, index) => `N${String(index + 13).padStart(2, '0')}`);
    cy.window().then((win: any) => {
      cohort = JSON.parse(JSON.stringify(win.commonService.session.investigation.cohorts.find((item: any) => item.name === 'Northern adults')));
      expect([...cohort.nodeIds].sort()).to.deep.equal(expected);
      expect(win.commonService.session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id)).to.deep.equal(selection);
    });
    setTableFilterValue('Region', 'No matches');
    cy.get('[data-testid="table-create-cohort"]').click();
    cy.get('[data-testid="table-cohort-count"]').should('contain', '0 matching nodes');
    cy.get('[data-testid="table-cohort-error"]').should('contain', 'No nodes match');
    cy.get('[data-testid="table-cohort-name"]').type('Empty population');
    cy.get('[data-testid="table-cohort-confirm"]').should('be.disabled');
    cy.contains('.p-dialog:visible button', /^Cancel$/).click();
    clearTableFilterValue('Region'); clearTableFilterValue('Age');
    cy.window({ timeout: 15000 }).should((win: any) => {
      const table = win.commonService.visuals.tableComp;
      expect(table.dataTable.filteredValue ?? table.SelectedTableData.data).to.have.length(30);
      expect(win.commonService.session.investigation.cohorts).to.deep.equal([cohort]);
    });
    selectTableDataset('Link'); cy.get('[data-testid="table-create-cohort"]').should('not.exist');
    selectTableDataset('Node'); cy.get('[data-testid="table-create-cohort"]').should('be.visible').and('contain', '(30)');
    installSaveAsCaptureHook(); saveSessionFromFileMenu('table-filter-cohort');
    const path = 'cypress/downloads/table-filter-cohort.microbetrace';
    writeCapturedDownloadToDisk('table-filter-cohort.microbetrace', path);
    cy.visit('/?skipEula=1&skipDemoSession=1'); cy.get('#fileDropRef').selectFile(path, { force: true });
    cy.window({ timeout: 60000 }).should((win: any) => {
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
      expect(win.commonService.session.investigation.cohorts).to.deep.equal([cohort]);
    });
    cy.get('[data-testid="app-reproducibility-report-button"]').click();
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-calculation-tools"] > summary').click();
    openCohortPicker();
    cy.get('[data-testid="investigation-cohort-picker"] input[type=search]').type('Northern adults');
    cy.contains('[data-testid="investigation-cohort-picker"] label.picker-option', 'Northern adults (12 members)').click();
    closeCohortPicker();
    cy.get('[data-testid="investigation-cohort-selection-summary"]').should('contain', '1 cohort selected · 12 unique nodes');
    cy.get('[data-testid="investigation-cohort-tools"]').should('not.have.attr', 'open');
    cy.get('#scope-network-statistics').select('cohort');
    cy.contains('.scope-row', 'Network statistics').should('contain', '12 eligible nodes');
  });

  it('searches saved cohorts beside scope, counts overlapping hidden members, and retains the choice and completed output on reopen', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', { force: true });
    cy.window({ timeout: 60000 }).should((win: any) => {
      const session = win.commonService.session;
      expect(session.data.nodes).to.have.length(6);
      expect(session.network.isFullyLoaded).to.equal(true);
      expect(session.tabLoaded).to.equal(true);
      expect(session.investigation.calculations['network-statistics']).to.have.property('id');
    });
    cy.get('[role="application"][aria-label="Network visualization"]').should('be.visible');
    let completed: string, selection: string[];
    cy.window().then((win: any) => {
      const session = win.commonService.session, run = session.investigation.calculations['network-statistics'];
      completed = JSON.stringify([run.id, run.completedAt, run.output]);
      selection = session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id);
    });
    const openCalculations = () => {
      cy.get('[data-testid="app-reproducibility-report-button"]').click();
      cy.get('[data-testid="investigation-tools"] > summary').click();
      cy.get('[data-testid="investigation-calculation-tools"] > summary').click();
    };
    openCalculations();
    cy.get('[data-testid="investigation-cohort-selection-summary"]').should('contain', '2 cohorts selected · 4 unique nodes');
    openCohortPicker();
    cy.get('[data-testid="investigation-cohort-picker"] input[type=search]').type('right');
    cy.get('[data-testid="investigation-cohort-picker"] label.picker-option').should('have.length', 1).and('contain', 'Right review (3 members)').click();
    closeCohortPicker();
    cy.get('[data-testid="investigation-cohort-selection-summary"]').should('contain', '1 cohort selected · 3 unique nodes');
    cy.contains('.scope-row', 'Network statistics').should('contain', '3 eligible nodes');
    openCohortPicker(); cy.contains('[data-testid="investigation-cohort-picker"] button', 'Clear selection').click(); closeCohortPicker();
    cy.get('[data-testid="investigation-cohort-selection-summary"]').should('contain', '0 cohorts selected · 0 unique nodes');
    cy.contains('.scope-row', 'Network statistics').should('contain', 'The cohort scope contains no eligible nodes.');
    openCohortPicker();
    cy.contains('[data-testid="investigation-cohort-picker"] label.picker-option', 'Right review (3 members)').click();
    closeCohortPicker();
    cy.get('[data-testid="investigation-cohort-tools"]').should('not.have.attr', 'open');
    cy.get('[data-testid="investigation-cohort-tools"] > summary').click();
    cy.get('[aria-label="Use cohort Left review"]').should('not.be.checked');
    cy.get('[aria-label="Use cohort Right review"]').should('be.checked');
    cy.get('.p-dialog:visible .p-dialog-close-button').click();
    installSaveAsCaptureHook(); saveSessionFromFileMenu('cohort-picker-choice');
    const path = 'cypress/downloads/cohort-picker-choice.microbetrace';
    writeCapturedDownloadToDisk('cohort-picker-choice.microbetrace', path);
    cy.visit('/?skipEula=1&skipDemoSession=1'); cy.get('#fileDropRef').selectFile(path, { force: true });
    cy.window({ timeout: 60000 }).should((win: any) => {
      const session = win.commonService.session, run = session.investigation.calculations['network-statistics'];
      expect(session.network.isFullyLoaded).to.equal(true);
      expect(session.investigation.selectedCohortIds).to.deep.equal(['cohort-right']);
      expect(session.data.nodes.filter((node: any) => node.selected).map((node: any) => node._id)).to.deep.equal(selection);
      expect(JSON.stringify([run.id, run.completedAt, run.output])).to.equal(completed);
      expect(run.status).to.equal('stale');
    });
    openCalculations();
    cy.get('[data-testid="investigation-cohort-selection-summary"]').should('contain', '1 cohort selected · 3 unique nodes');
    cy.contains('.scope-row', 'Network statistics').should('contain', '3 eligible nodes');
  });
});
