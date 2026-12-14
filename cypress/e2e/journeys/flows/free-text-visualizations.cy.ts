/// <reference types="cypress" />

import { visitAppAndAcceptEula } from '../../../support/journey-helpers';
import { prepareDownload } from '../../../support/download-helpers';

const hostSelector = (kind: string) => `app-visualization-annotations[kind="${kind}"]:visible`;
const component = (element: Element): any => (element.ownerDocument.defaultView as any).ng.getComponent(element);
const openView = (kind: string): void => {
  cy.get('#top-toolbar').contains('button', 'View').click({ force: true });
  cy.contains('button[mat-menu-item]', new RegExp('^' + kind + '$')).click({ force: true });
  if (kind === 'Analytical Hulls') cy.get('#hull-task-results').click({ force: true });
};

/** Set up meaningful marks; existing view suites cover each settings dialog. */
function prepareView(kind: string, renderer = 'cytoscape-canvas'): void {
  visitAppAndAcceptEula({ skipDemoSession: false, dismissWelcomeOverlay: true, extraQuery: { renderer } });
  if (kind !== '2D Network') openView(kind);
  cy.get(hostSelector(kind), { timeout: 30000 }).first().then(async host => {
    const c = component(host[0]), v = c.view;
    const dateField = v.commonService?.session.data.nodeFields.find((field: string) =>
      /date/i.test(field) && v.commonService.session.data.nodes.some((node: any) => v.commonService.hasValidTimelineDateValue(node[field])));
    if (kind === 'Gantt Chart') {
      v.GanttEntryName = 'Collection'; v.GanttStartVariable = dateField; v.GanttEndVariable = dateField; v.createGanttEntry();
    }
    if (kind === 'Sankey') { v.SankeyFieldNames = ['State', 'WHO_class']; v.updateGraph(); }
    if (kind === 'Epi Curve') { v.SelectedDateFieldVariable = dateField; v.widgets['epiCurve-date-fields'][0] = dateField; v.refresh(); }
    if (kind === 'Transmission Chain Explorer') {
      v.widgets['transmission-chain-date-field'] = dateField; v.widgets['transmission-chain-y-axis-field'] = 'State'; await v._rerender();
    }
    if (kind === 'Map') {
      v.commonService.session.data.nodes.forEach((node: any, i: number) => { node.annotationTestLat = 30 + i * .5; node.annotationTestLng = -110 + i * .7; });
      v.SelectedLatitude = 'annotationTestLat'; v.SelectedLongitude = 'annotationTestLng'; v.onDataChange(null); v.lmap.setView([30, -110], 10);
    }
    v.cdref?.detectChanges(); c.refresh();
  });
  cy.get('body').then(body => {
    const closeButtons = body.find('.p-dialog:visible button.p-dialog-close-button');
    if (closeButtons.length) cy.wrap(closeButtons).each(button => cy.wrap(button).click({ force: true }));
  });
  cy.get(hostSelector(kind)).first().should(host => {
    const c = component(host[0]); c.refresh();
    expect(c.rect.width, kind + ' surface').to.be.greaterThan(0);
    expect(c.adapter.items().length, kind + ' available item targets').to.be.greaterThan(0);
  }).as('annotations');
}

function addNote(mode: 'fixed' | 'item' | 'position', text: string): void {
  cy.get('@annotations').parent().find('[data-testid="annotation-add"]').click({ force: true });
  cy.get('@annotations').find('[data-testid="annotation-text"]').type(text, { delay: 0, parseSpecialCharSequences: false });
  cy.get('@annotations').find('[data-testid="annotation-size"]').clear().type('18');
  cy.get('@annotations').find('[data-testid="annotation-color"]').invoke('val', '#123abc').trigger('input');
  cy.get('@annotations').find('[data-testid="annotation-placement"]').select(mode);
  if (mode === 'item') {
    cy.get('@annotations').find('[data-testid="annotation-item"] option').eq(1).invoke('val').then(key => {
      cy.get('@annotations').find('[data-testid="annotation-item"]').select(String(key));
    });
  }
  cy.get('@annotations').find('[data-testid="annotation-save"]').click({ force: true });
  cy.get('@annotations').find('[role="dialog"]').should('not.exist');
}

describe('Free text across graphical visualizations', () => {
  const views = ['2D Network', 'Bubble', 'Transmission Chain Explorer', 'Map', 'Epi Curve', 'Heatmap', 'Gantt Chart', 'Phylogenetic Tree', 'Alignment View', 'Sankey', 'Analytical Hulls'];
  const cases = [...views.map(kind => ({ kind, renderer: 'cytoscape-canvas' })), { kind: '2D Network', renderer: 'sigma' }];
  cases.forEach(({ kind, renderer }) => {
    it(`adds, formats, moves and cancels edits in ${kind} (${renderer}) with every placement`, () => {
      prepareView(kind, renderer);
      (['fixed', 'item', 'position'] as const).forEach(mode => addNote(mode, `${kind} ${mode}\nPlain <text> & Unicode Δ`));
      cy.get('@annotations').find('[data-annotation-id]').should('have.length', 3);
      cy.get('@annotations').find('.annotation-note text').should(texts => {
        Array.from(texts).forEach(text => { expect(text.getAttribute('font-size')).to.equal('18'); expect(text.getAttribute('fill')).to.equal('#123abc'); });
      });
      if (kind === 'Analytical Hulls') {
        // Result cards share a scrolling workspace. Scroll the native plot rather
        // than asking Cypress to scroll an absolutely positioned SVG overlay.
        cy.get('@annotations').then(host => component(host[0]).adapter.surface().scrollIntoView({ block: 'center' }));
        cy.get('@annotations').should(host => { component(host[0]).refresh(); expect(host.find('.annotation-note').first()).to.be.visible; });
      }
      // Keyboard events target the focused note; they do not require a mouse hit
      // at its center (which can be under a toolbar in a scrolling chart).
      cy.get('@annotations').find('.annotation-note').first().focus().should('have.focus')
        .trigger('keydown', { key: 'ArrowRight', force: true, scrollBehavior: false });
      cy.get('@annotations').should(host => {
        const c = component(host[0]), fixed = c.records.find((note: any) => note.anchor.kind === 'fixed');
        expect(fixed.anchor.x).to.be.greaterThan(.15);
        expect(c.records.every((note: any) => c.resolve(note) !== null)).to.equal(true);
      });
      cy.get('@annotations').find('.annotation-note').first().focus().should('have.focus')
        .trigger('keydown', { key: 'Enter', force: true, scrollBehavior: false });
      cy.get('@annotations').find('[data-testid="annotation-text"]').clear().type('Uncommitted edit');
      cy.get('@annotations').contains('button', /^Cancel$/).click({ force: true });
      cy.get('@annotations').should(host => expect(component(host[0]).records.some((note: any) => note.text === 'Uncommitted edit')).to.equal(false));

      if (kind === 'Epi Curve') cy.get('@annotations').then(host => {
        const c = component(host[0]), v = c.view, original = v.widgets['epiCurve-cumulative'];
        v.widgets['epiCurve-cumulative'] = !original; v.setCumulative(!original); c.refresh();
        expect(c.rendered, 'notes hidden in a different cumulative mode').to.have.length(0);
        expect(c.records, 'notes retained with their original mode').to.have.length(3);
        v.widgets['epiCurve-cumulative'] = original; v.setCumulative(original); c.refresh();
        expect(c.rendered, 'notes restored with the original cumulative mode').to.have.length(3);
      });

      if (kind === 'Heatmap' || kind === 'Analytical Hulls' || kind === '2D Network' && renderer === 'cytoscape-canvas') {
        const filename = kind === 'Analytical Hulls' ? 'analytical-hulls-sizes.svg' : 'free-text-' + kind.toLowerCase().replace(/ /g, '-') + '.svg';
        prepareDownload(filename);
        cy.get('@annotations').then(async host => {
          const v = component(host[0]).view;
          if (kind === 'Heatmap') { v.SelectedNetworkExportFileTypeVariable = 'svg'; v.SelectedImageFilenameVariable = filename.slice(0, -4); await v.saveImage(); }
          else if (kind === 'Analytical Hulls') { v.downloadSvg(); }
          else { v.SelectedNetworkExportFileTypeListVariable = 'svg'; v.SelectedNetworkExportFilenameVariable = filename.slice(0, -4); await v.exportVisualization(null); }
        });
        cy.readFile(Cypress.config('downloadsFolder') + '/' + filename, 'utf8', { timeout: 30000 }).should(svg => {
          const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
          expect(doc.querySelectorAll('[data-annotation-export]')).to.have.length(1);
          expect(doc.querySelector('[data-annotation-export]')?.textContent).to.include(kind + ' fixed').and.include(kind + ' item').and.include(kind + ' position');
          expect(doc.querySelector('.annotation-resize')).to.equal(null);
        });
      }
    });
  });

  ['cytoscape-canvas', 'sigma'].forEach(renderer => {
    it(`keeps font size, retains unavailable targets and restores original settings (${renderer})`, () => {
      prepareView('2D Network', renderer);
      addNote('fixed', 'Fixed note'); addNote('item', 'Item note');
      cy.get('@annotations').then(host => {
        const c = component(host[0]), v = c.view, note = c.records.find((n: any) => n.anchor.kind === 'item');
        const before = c.resolve(note), fixed = c.resolve(c.records.find((n: any) => n.anchor.kind === 'fixed'));
        if (v.sigmaActive) { const camera = v.sigmaRenderer.getRenderer().getCamera(); camera.setState({ ratio: camera.getState().ratio / 2 }); }
        else v.cy.zoom(v.cy.zoom() * 2);
        c.refresh();
        expect(c.resolve(c.records.find((n: any) => n.anchor.kind === 'fixed'))).to.deep.equal(fixed);
        expect(c.resolve(note)).not.to.deep.equal(before);
        expect(note.fontSize).to.equal(18);
        if (v.sigmaActive) {
          const graph = v.sigmaRenderer.getDisplayGraph(), id = note.anchor.key.slice(5), attributes = { ...graph.getNodeAttributes(id) };
          graph.dropNode(id); c.refresh(); expect(c.resolve(note)).to.equal(null);
          graph.addNode(id, attributes);
        } else { const node = v.cy.getElementById(note.anchor.key.slice(5)); node.hide(); c.refresh(); expect(c.resolve(note)).to.equal(null); node.show(); }
        c.refresh(); expect(c.resolve(note)).not.to.equal(null); expect(c.records).to.have.length(2);
        const widgets = v.commonService.session.style.widgets, original = widgets['default-distance-metric'];
        widgets['default-distance-metric'] = 'different metric'; c.refresh(); expect(c.rendered).to.have.length(0); expect(c.records).to.have.length(2);
        widgets['default-distance-metric'] = original; c.refresh(); expect(c.rendered).to.have.length(2);
      });
    });
  });

  it('retains committed notes through view close/reopen and the saved-session loader', () => {
    prepareView('2D Network'); addNote('fixed', 'Saved fixed note'); addNote('item', 'Saved item note'); addNote('position', 'Saved position note');
    cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click({ force: true }); openView('2D Network');
    cy.get(hostSelector('2D Network')).should(host => { const c = component(host[0]); c.refresh(); expect(c.rendered).to.have.length(3); });
    cy.window().then(async (win: any) => {
      const saved = JSON.parse(JSON.stringify(win.commonService.session));
      await win.commonService.applySession(saved, true);
    });
    cy.get(hostSelector('2D Network'), { timeout: 30000 }).should(host => {
      const c = component(host[0]); c.refresh(); expect(c.rendered).to.have.length(3); expect(c.records.map((n: any) => n.text)).to.deep.equal(['Saved fixed note', 'Saved item note', 'Saved position note']);
    });
  });
});
