/// <reference types="cypress" />
import { hullGroups, hullResults, hullTask, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const panel = '[data-testid="hull-history-comparisons"]';
const library = '[data-testid="hull-snapshot-library"]';
const component = 'app-analytical-group-history';
const snapshotFileLimit = 10 * 1024 * 1024;
const format = 'microbetrace-analytical-snapshot';
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const historyOf = (win: any) => win.commonService.session.state.analyticalGroupSnapshots;
const fileInput = () => cy.get(panel).find('input[type="file"]');
const checkpoint = (win: any) => ({ state: win.commonService.session.state, history: historyOf(win), frozen: copy(historyOf(win)),
  preferences: copy(win.commonService.session.state.analyticalGroupsView),
  selected: [...win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()].sort(),
});
type Checkpoint = ReturnType<typeof checkpoint>;
const unchanged = (before: Checkpoint) => cy.window().should((win: any) => {
  expect(win.commonService.session.state).to.equal(before.state);
  expect(historyOf(win), 'history was not replaced').to.equal(before.history);
  expect(historyOf(win), 'frozen evidence was not mutated').to.deep.equal(before.frozen);
  expect(win.commonService.session.state.analyticalGroupsView).to.deep.equal(before.preferences);
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(before.selected);
});
const capture = (name: string) => {
  cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type(name);
  cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
  cy.get(panel).should('contain.text', 'Saved “' + name + '”');
};
const snapshotCopy = (win: any, id: string, name: string) => ({ ...copy<any>(historyOf(win).snapshots[0]), id, name });
const encoded = (snapshot: any, version = 1) => JSON.stringify({ format, version, snapshot });
const upload = (contents: () => string | Uint8Array, fileName = 'retry-snapshot.json') => cy.then(() => {
  const value = contents(), bytes = typeof value === 'string' ? Cypress.Buffer.from(value) : Cypress.Buffer.from(value);
  return fileInput().selectFile({ contents: bytes, fileName, mimeType: 'application/json' }, { force: true });
});
const paddedJson = (text: string, bytes: number) => {
  const contents = Cypress.Buffer.alloc(bytes, 0x20); contents.set(Cypress.Buffer.from(text)); return contents;
};
const ready = () => {
  fileInput().should('not.be.disabled').and('have.value', '');
  cy.get(panel).contains('label', /^Snapshot name/).find('input').should('not.be.disabled');
  cy.get(panel).contains('button', /^Save comparison snapshot$/).should('exist');
  cy.get(panel).contains('button', /^Working…$/).should('not.exist');
  cy.get(panel).contains('button', /^Cancel capture$/).should('not.be.visible');
};
function imported(snapshot: any, before: Checkpoint): void {
  cy.get(panel).should('contain.text', 'Imported “' + snapshot.name + '”');
  cy.get(panel).children('[role="alert"]').should('not.exist'); ready();
  cy.window().should((win: any) => {
    expect(win.commonService.session.state).to.equal(before.state);
    expect(historyOf(win)).to.deep.equal({ ...before.frozen, snapshots: [...before.frozen.snapshots, snapshot] });
    expect(before.history, 'existing evidence remains immutable').to.deep.equal(before.frozen);
    expect(win.commonService.session.state.analyticalGroupsView).to.deep.equal(before.preferences);
    expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds().sort()).to.deep.equal(before.selected);
  });
}

interface PendingRead {
  fileName: string;
  element?: HTMLElement;
  resolve?: () => void;
  reject?: () => void;
  restore?: () => void;
  completion?: () => Promise<void>;
}
function pauseRead(fileName = 'pending-snapshot.json'): PendingRead {
  const pending: PendingRead = { fileName };
  cy.get(component).then(host => cy.window().then((win: any) => {
    expect(win.ng?.getComponent, 'development component access').to.be.a('function');
    pending.element = host[0];
    // Observe the real handler's promise so negative assertions run after it finishes.
    const handler = cy.spy(win.ng.getComponent(host[0]), 'importFile');
    pending.completion = () => handler.getCall(0).returnValue;
    const original = win.File.prototype.text;
    const reader = cy.stub(win.File.prototype, 'text').callsFake(function(this: File) {
      if (this.name !== fileName) return original.call(this);
      // Read the actual selected file, then hold delivery to the real JSON importer.
      return original.call(this).then((text: string) => new win.Promise((resolve: (text: string) => void, reject: (error: Error) => void) => {
        pending.resolve = () => resolve(text);
        pending.reject = () => reject(new win.Error('Snapshot file could not be read'));
      }));
    });
    pending.restore = () => reader.restore();
  }));
  return pending;
}
function beginImport(snapshot: () => any, pending: PendingRead): void {
  upload(() => encoded(snapshot()), pending.fileName);
  cy.wrap(null).should(() => expect(pending.resolve, 'native file read is paused').to.be.a('function'));
  cy.get(panel).contains('button', /^Working…$/).should('be.disabled');
  cy.get(panel).contains('label', /^Snapshot name/).find('input').should('be.disabled');
  fileInput().should('be.disabled').and('have.value', '');
  cy.get(panel).contains('button', /^Cancel capture$/).should('not.be.visible');
  cy.get(library).find('[data-snapshot-id] button').should('have.length', 6).each(button => cy.wrap(button).should('be.disabled'));
}
const finishRead = (pending: PendingRead, reject = false) => cy.then(() => {
  pending.restore!();
  if (reject) pending.reject!(); else pending.resolve!();
  return pending.completion!();
});

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups snapshot import interruptions — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        Object.assign(hulls.state.config, { dateField: 'Date', referenceDate: '2026-03-31', locationField: 'Location', unit: 'records' });
        const definitions: [string, string[]][] = [['Left', ['A', 'B']], ['Right', ['B', 'C']]];
        const ids = definitions.map(([name, members]) => hulls.localCohortGroupId(hulls.createLocalCohort(name, members)));
        hulls.state.compared = ids; hulls.configure(); hulls.selectRecords(['D']);
      });
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-comparison-analysis').select('snapshots');
      capture('Before'); capture('After');
      cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).click();
    });

    (['tables', 'visualizations'] as const).forEach(mode => {
      const showMode = () => cy.get('[data-testid="hull-results-' + mode + '"]').click().should('have.attr', 'aria-pressed', 'true');

      it('discards a delayed import during real session replacement and permits retry without altering either history — ' + mode, () => {
        showMode();
        const path = Cypress.config('downloadsFolder') + '/pending-import-session-' + renderer + '-' + mode + '-' + Date.now() + '.microbetrace';
        let outgoing: Checkpoint, incoming: any, preferences: any, loaded: Checkpoint, late: any, retry: any;
        cy.window().then((win: any) => {
          outgoing = checkpoint(win); late = snapshotCopy(win, 'late-import', 'Late outgoing import');
          const stash = copy<any>(win.commonService.visuals.microbeTrace.buildSessionStash());
          stash.session.state.analyticalGroupSnapshots.snapshots.forEach((snapshot: any, index: number) => snapshot.name = 'Incoming ' + index);
          incoming = copy(stash.session.state.analyticalGroupSnapshots); preferences = copy(stash.session.state.analyticalGroupsView);
          return stash;
        }).then(stash => cy.writeFile(path, stash));
        const pending = pauseRead(); beginImport(() => late, pending); cy.then(() => unchanged(outgoing));
        cy.get('[data-testid="app-file-menu-button"]').click();
        cy.get('.mat-menu-panel:visible, .mat-mdc-menu-panel:visible').contains('button', /^Add Data$/).click();
        cy.get('FilesComponent').should('exist');
        cy.get('body').then(body => cy.get(body.find('#overlay:visible #fileDropRef').length ? '#fileDropRef' : '#data-files1').selectFile(path, { force: true }));
        cy.window().should((win: any) => expect(win.commonService.session.state).not.to.equal(outgoing.state));
        waitForProcessingDialogToClear(); openHullWorkspace('results');
        cy.get('#hull-comparison-analysis').should('have.value', 'snapshots');
        cy.get('[data-testid="hull-results-' + mode + '"]').should('have.attr', 'aria-pressed', 'true');
        cy.window().then((win: any) => {
          expect(historyOf(win)).to.deep.equal(incoming);
          expect(win.commonService.session.state.analyticalGroupsView).to.deep.equal(preferences);
          loaded = checkpoint(win);
        });
        finishRead(pending); cy.then(() => unchanged(loaded)); ready();
        cy.window().should(() => expect(outgoing.state.analyticalGroupSnapshots).to.deep.equal(outgoing.frozen));
        cy.get(panel).should('not.contain.text', 'Imported “Late outgoing import”');
        cy.window().then((win: any) => { retry = snapshotCopy(win, 'retried-import', 'Retry in incoming session'); });
        upload(() => encoded(retry), pending.fileName); cy.then(() => imported(retry, loaded));
        cy.window().should(() => expect(outgoing.state.analyticalGroupSnapshots).to.deep.equal(outgoing.frozen));
      });

      (['switching tasks', 'closing the workspace'] as const).forEach(interruption => {
        it('ignores a late import after ' + interruption + ', even after a new import succeeds in reopened Results — ' + mode, () => {
          showMode();
          let before: Checkpoint, recovered: Checkpoint, late: any, retry: any;
          cy.window().then((win: any) => {
            before = checkpoint(win); late = snapshotCopy(win, 'late-import', 'Late disposed import');
            retry = snapshotCopy(win, 'retried-import', 'Retry in reopened Results');
          });
          const pending = pauseRead(); beginImport(() => late, pending);
          if (interruption === 'switching tasks') hullTask('groups');
          else cy.get('.lm_tab[title="Analytical Groups"] .lm_close_tab').click();
          cy.get(component).should('not.exist');
          cy.then(() => expect(pending.element!.isConnected, 'old Results component was removed').to.equal(false));
          if (interruption === 'switching tasks') hullResults(); else openHullWorkspace('results');
          cy.get('[data-testid="hull-results-' + mode + '"]').should('have.attr', 'aria-pressed', 'true');
          ready(); cy.then(() => unchanged(before));
          // The new view must be usable before the disposed view's read settles.
          upload(() => encoded(retry)); cy.then(() => imported(retry, before));
          cy.window().then((win: any) => { recovered = checkpoint(win); });
          finishRead(pending); cy.then(() => unchanged(recovered)); ready();
          cy.get(panel).should('contain.text', 'Imported “Retry in reopened Results”').and('not.contain.text', 'Imported “Late disposed import”');
          cy.get(panel).children('[role="alert"]').should('not.exist');
        });
      });

      it('recovers from a native file-read rejection and retries the same filename without changing existing evidence — ' + mode, () => {
        showMode();
        let before: Checkpoint, snapshot: any;
        cy.window().then((win: any) => { before = checkpoint(win); snapshot = snapshotCopy(win, 'read-retry', 'Retried file read'); });
        const pending = pauseRead('read-retry.json'); beginImport(() => snapshot, pending);
        finishRead(pending, true);
        cy.get(panel).children('[role="alert"]').scrollIntoView().should('be.visible').and('contain.text', 'Snapshot file could not be read');
        ready(); cy.then(() => unchanged(before));
        upload(() => encoded(snapshot), pending.fileName); cy.then(() => imported(snapshot, before));
      });

      it('rejects malformed, unsupported and oversized files atomically, resets the input and permits same-name retries at the size boundary — ' + mode, () => {
        showMode();
        const faults = [
          { kind: 'malformed JSON', message: '' },
          { kind: 'unsupported version', message: 'Choose a version 1 Analytical Groups snapshot JSON file' },
          { kind: 'oversized file', message: 'Snapshot files must be at most 10 MB' },
        ];
        faults.forEach((fault, index) => {
          let before: Checkpoint, snapshot: any, reader: any;
          cy.window().then((win: any) => {
            before = checkpoint(win); snapshot = snapshotCopy(win, 'validation-retry-' + index, 'Retry after ' + fault.kind);
            reader = cy.spy(win.File.prototype, 'text');
          });
          upload(() => fault.kind === 'malformed JSON' ? '{invalid JSON'
            : fault.kind === 'unsupported version' ? encoded(snapshot, 2) : paddedJson(encoded(snapshot), snapshotFileLimit + 1));
          cy.get(panel).children('[role="alert"]').scrollIntoView().should('be.visible').and(alert => expect(alert.text().trim()).not.to.equal(''));
          if (fault.message) cy.get(panel).children('[role="alert"]').should('contain.text', fault.message);
          ready(); cy.then(() => unchanged(before));
          cy.then(() => {
            if (fault.kind === 'oversized file') expect(reader, 'oversized files are rejected before reading').not.to.have.been.called;
            else expect(reader).to.have.been.calledOnce;
            reader.restore();
          });
          upload(() => fault.kind === 'oversized file' ? paddedJson(encoded(snapshot), snapshotFileLimit) : encoded(snapshot));
          cy.then(() => imported(snapshot, before));
        });
      });
    });
  });
});
