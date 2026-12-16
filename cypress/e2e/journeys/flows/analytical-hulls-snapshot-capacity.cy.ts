/// <reference types="cypress" />
import { hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { prepareDownload } from '../../../support/download-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const panel = '[data-testid="hull-history-comparisons"]';
const library = '[data-testid="hull-snapshot-library"]';
const historyKey = 'analyticalGroupSnapshots';
const historyOf = (win: any) => win.commonService.session.state[historyKey];
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const picker = (label: string) => cy.get(panel).contains('label', new RegExp('^' + label)).find('select');
const capture = (name: string) => {
  cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type(name);
  cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
  cy.get(panel).should('contain.text', 'Saved “' + name + '”');
};
const importSnapshot = (snapshot: any) => cy.get(panel).find('input[type="file"]').selectFile({
  contents: Cypress.Buffer.from(JSON.stringify({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot })),
  fileName: 'capacity-snapshot.json', mimeType: 'application/json',
}, { force: true });
const imported = (snapshot: any) => {
  importSnapshot(snapshot);
  cy.get(panel).should('contain.text', 'Imported “' + snapshot.name + '”');
  cy.get(panel).children('[role="alert"]').should('not.exist');
};
const importBackup = (name: string) => {
  cy.get(panel).find('input[type="file"]').selectFile(Cypress.config('downloadsFolder') + '/analytical-group-snapshot.json', { force: true });
  cy.get(panel).should('contain.text', 'Imported “' + name + '”');
  cy.get(panel).children('[role="alert"]').should('not.exist');
};
const row = (name: string) => {
  cy.get(library).find('input[type="search"]').clear().type(name);
  return cy.get(library).find('[data-snapshot-id]').filter((_, element) => element.querySelector('h4')?.textContent.trim() === name).should('have.length', 1);
};
const remove = (name: string) => row(name).find('button[aria-label="Delete snapshot ' + name + '"]').click();
const rename = (name: string, next: string) => {
  row(name).find('button[data-action="rename"]').click();
  cy.get(library).contains('label', /^New snapshot name/).find('input').clear().type(next);
  cy.get(library).contains('button', /^Save name$/).click();
};
const checkpoint = (win: any) => ({ history: historyOf(win),
  choices: clone(win.commonService.session.state.analyticalGroupsView.history),
  selected: [...win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()],
});
const unchanged = (before: ReturnType<typeof checkpoint>) => cy.window().should((win: any) => {
  expect(historyOf(win), 'failed operation preserves the history object').to.equal(before.history);
  expect(win.commonService.session.state.analyticalGroupsView.history).to.deep.equal(before.choices);
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(before.selected);
});
const captureFull = (name: string) => {
  cy.get(panel).contains('label', /^Snapshot name/).find('input').clear().type(name);
  cy.get(panel).contains('button', /^Save comparison snapshot$/).click();
  cy.get(panel).children('[role="alert"]').should('contain.text', 'Snapshot history is full');
  cy.get(panel).contains('button', /^Save comparison snapshot$/).should('not.be.disabled');
  cy.get(panel).find('input[type="file"]').should('not.be.disabled');
  cy.get(panel).contains('label', /^Snapshot name/).find('input').should('have.value', name).and('not.be.disabled');
};
const download = (snapshot: any, deleted = false) => {
  prepareDownload('analytical-group-snapshot.json');
  if (deleted) cy.get(library).contains('button', /^Deleted snapshot JSON$/).click();
  else row(snapshot.name).find('button[aria-label="Download snapshot ' + snapshot.name + ' JSON"]').click();
  cy.readFile(Cypress.config('downloadsFolder') + '/analytical-group-snapshot.json').should((value: any) => {
    expect(value).to.deep.equal({ format: 'microbetrace-analytical-snapshot', version: 1, snapshot });
  });
};
const seedCount = (count: number) => cy.window().then((win: any) => {
  const current = historyOf(win), seed = current.snapshots[0];
  win.commonService.session.state[historyKey] = { version: 1, snapshots: [...current.snapshots,
    ...Array.from({ length: count - current.snapshots.length }, (_, index) => ({ ...clone<any>(seed),
      id: 'capacity-' + String(index).padStart(3, '0'), name: 'Capacity ' + String(index).padStart(3, '0'), capturedAt: '2026-01-01T00:00:00.000Z',
    })),
  ] };
  win.commonService.visuals.microbeTrace.hulls.changes.next();
});

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups snapshot capacity and recovery — ' + renderer, () => {
    let history: any, defaultLimits: any;
    const byteLimit = (limit: number) => cy.window().then((win: any) => {
      // Scale the injected byte budget only; real validation, storage and UI actions remain active.
      history.limits = { ...defaultLimits, maxBytes: limit };
      win.commonService.visuals.microbeTrace.hulls.changes.next();
    });
    beforeEach(() => {
      history = undefined; defaultLimits = undefined;
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        const id = hulls.localCohortGroupId(hulls.createLocalCohort('Capacity cohort', ['A', 'B']));
        hulls.toggleCompare(id); hulls.configure(); hulls.selectRecords(['D']);
      });
      hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-comparison-analysis').select('snapshots');
      capture('Before'); capture('After');
      cy.get(library).contains('summary', /^Saved snapshots \(2\)$/).click();
      cy.get(library).find('.storage').should('contain.text', '2 / 100 snapshots');
      cy.get(library).find('meter').should('have.attr', 'max', '104857600');
      cy.get('app-analytical-group-history').then(element => cy.window().then((win: any) => {
        expect(win.ng?.getComponent, 'Angular development component access').to.be.a('function');
        history = win.ng.getComponent(element[0]).history; defaultLimits = history.limits;
        expect(defaultLimits).to.deep.equal({ maxBytes: 100 * 1024 * 1024, maxSnapshots: 100 });
        expect(history.usage().bytes).to.equal(new win.TextEncoder().encode(JSON.stringify(historyOf(win))).length);
      }));
    });
    afterEach(() => cy.then(() => { if (history && defaultLimits) history.limits = defaultLimits; }));

    (['tables', 'visualizations'] as const).forEach(mode => {
      const showMode = () => cy.get('[data-testid="hull-results-' + mode + '"]').click().should('have.attr', 'aria-pressed', 'true');

      it('enforces 100 snapshots atomically and recovers a rejected Undo through a downloaded backup — ' + mode, () => {
        showMode(); seedCount(100);
        cy.get(library).find('.storage').should('contain.text', '100 / 100 snapshots').and('not.have.class', 'over-limit');
        let full: ReturnType<typeof checkpoint>, before: any, after: any, replacement: any;
        cy.window().then((win: any) => {
          full = checkpoint(win); [before, after] = clone<any[]>(full.history.snapshots.slice(0, 2));
          replacement = { ...after, id: 'count-replacement', name: 'Replacement' };
        });
        captureFull('Count limit'); cy.then(() => unchanged(full));
        cy.then(() => importSnapshot(replacement));
        cy.get(panel).children('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(full));
        cy.then(() => imported(before)); cy.then(() => unchanged(full));
        remove('Before');
        picker('Before snapshot').find('option:selected').should('have.text', 'Unavailable saved snapshot');
        cy.get(library).find('.storage').should('contain.text', '99 / 100 snapshots');
        capture('Replacement');
        let refilled: ReturnType<typeof checkpoint>;
        cy.window().then((win: any) => { refilled = checkpoint(win); });
        cy.get(library).contains('button', /^Undo deletion$/).click();
        cy.get(library).find('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(refilled));
        cy.then(() => importSnapshot(replacement));
        cy.get(panel).children('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(refilled));
        cy.then(() => download(before, true));
        // Exported evidence can be reimported after explicitly freeing a slot.
        remove('Replacement'); importBackup('Before');
        cy.window().should((win: any) => {
          expect(historyOf(win).snapshots).to.have.length(100);
          expect(historyOf(win).snapshots.find((snapshot: any) => snapshot.id === before.id)).to.deep.equal(before);
          expect(historyOf(win).snapshots.find((snapshot: any) => snapshot.id === after.id)).to.deep.equal(after);
        });
      });

      it('enforces UTF-8 byte capacity for capture, import, rename and Undo and permits capture after freeing space — ' + mode, () => {
        showMode();
        let full: ReturnType<typeof checkpoint>, before: any, after: any, replacement: any, limit: number;
        cy.window().then((win: any) => {
          full = checkpoint(win); [before, after] = clone<any[]>(full.history.snapshots);
          limit = new win.TextEncoder().encode(JSON.stringify(full.history)).length;
          // Preserve byte size while changing identity, independently of the count limit.
          replacement = { ...after, id: 'replaced-' + after.id.slice(9), name: 'Other' };
        });
        cy.then(() => byteLimit(limit));
        cy.get(library).find('meter').should(meter => {
          expect(Number(meter.attr('max'))).to.equal(limit); expect((meter[0] as HTMLMeterElement).value).to.equal(limit);
        });
        captureFull('Byte limit'); cy.then(() => unchanged(full));
        cy.then(() => importSnapshot(replacement));
        cy.get(panel).children('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(full));
        cy.then(() => imported(before)); cy.then(() => unchanged(full));
        rename('Before', 'Après 🧬');
        cy.get(library).find('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(full));
        cy.get(library).contains('label', /^New snapshot name/).find('input').should('have.value', 'Après 🧬');
        cy.get(library).contains('button', /^Cancel rename$/).click();
        remove('After'); cy.then(() => imported(replacement));
        let refilled: ReturnType<typeof checkpoint>;
        cy.window().then((win: any) => {
          refilled = checkpoint(win); expect(history.usage().bytes).to.equal(limit); expect(history.usage().count).to.equal(2);
        });
        cy.get(library).contains('button', /^Undo deletion$/).click();
        cy.get(library).find('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(refilled));
        cy.then(() => download(after, true));
        remove('Other'); importBackup('After'); rename('Before', 'B');
        cy.window().should(() => expect(history.usage().bytes).to.equal(limit - 5));
        // There is room at preflight, but not enough to commit a whole new snapshot.
        let smallGap: ReturnType<typeof checkpoint>;
        cy.window().then((win: any) => { smallGap = checkpoint(win); });
        captureFull('Does not fit'); cy.then(() => unchanged(smallGap));
        remove('After'); capture('After');
        cy.window().should((win: any) => {
          const snapshots = historyOf(win).snapshots;
          expect(snapshots).to.have.length(2);
          expect(snapshots.find((snapshot: any) => snapshot.id === before.id)).to.deep.equal({ ...before, name: 'B' });
          expect(snapshots.find((snapshot: any) => snapshot.name === 'After').id).not.to.equal(after.id);
          expect(history.usage().bytes).to.be.at.most(limit);
        });
      });

      (['count', 'bytes'] as const).forEach(kind => {
        it('preserves an existing history over the ' + kind + ' limit and supports download, deletion, Undo and recovery — ' + mode, () => {
          showMode();
          if (kind === 'count') seedCount(101);
          else cy.window().then(() => byteLimit(history.usage().bytes - 1));
          cy.get(library).find('.storage').should('have.class', 'over-limit').and('contain.text', 'This existing history exceeds the current limit. It has been preserved.');
          let legacy: ReturnType<typeof checkpoint>, before: any, after: any, replacement: any;
          cy.window().then((win: any) => {
            legacy = checkpoint(win); [before, after] = clone<any[]>(legacy.history.snapshots.slice(0, 2));
            replacement = { ...after, id: 'replaced-' + after.id.slice(9), name: 'A' };
          });
          captureFull('Legacy addition'); cy.then(() => unchanged(legacy));
          cy.then(() => importSnapshot(replacement));
          cy.get(panel).children('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(legacy));
          cy.then(() => imported(before)); cy.then(() => unchanged(legacy)); cy.then(() => download(before));
          if (kind === 'bytes') {
            rename('Before', 'A longer legacy name');
            cy.get(library).find('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(legacy));
            cy.get(library).contains('button', /^Cancel rename$/).click();
          }
          remove('After');
          picker('After snapshot').find('option:selected').should('have.text', 'Unavailable saved snapshot');
          cy.get(library).find('.storage').should('not.have.class', 'over-limit');
          cy.get(library).contains('button', /^Undo deletion$/).click();
          cy.get(library).find('.storage').should('have.class', 'over-limit');
          picker('After snapshot').find('option:selected').should('contain.text', 'After');
          cy.window().should((win: any) => expect(historyOf(win)).to.deep.equal(legacy.history));
          if (kind === 'count') {
            rename('Before', 'B'); remove('After');
            // At 100 the warning clears, but another addition still requires a free slot.
            captureFull('Still full'); remove('Capacity 000'); capture('Recovered');
            cy.window().should((win: any) => {
              expect(historyOf(win).snapshots).to.have.length(100);
              expect(historyOf(win).snapshots.find((snapshot: any) => snapshot.id === before.id)).to.deep.equal({ ...before, name: 'B' });
            });
          } else {
            remove('After'); cy.then(() => imported(replacement));
            let refilled: ReturnType<typeof checkpoint>;
            cy.window().then((win: any) => { refilled = checkpoint(win); expect(history.usage().overLimit).to.equal(false); });
            cy.get(library).contains('button', /^Undo deletion$/).click();
            cy.get(library).find('[role="alert"]').should('contain.text', 'Snapshot history is full'); cy.then(() => unchanged(refilled));
            cy.then(() => download(after, true));
            remove('A'); rename('Before', 'B'); importBackup('After');
            cy.window().should((win: any) => {
              expect(historyOf(win).snapshots).to.deep.equal([{ ...before, name: 'B' }, after]);
              expect(history.usage().overLimit).to.equal(false);
            });
          }
          cy.get(library).find('.storage').should('not.have.class', 'over-limit');
        });
      });
    });
  });
});
