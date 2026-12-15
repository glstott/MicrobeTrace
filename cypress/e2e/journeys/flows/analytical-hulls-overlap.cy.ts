/// <reference types="cypress" />
import { leaveHullWorkspace, openHullWorkspace, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const chooser = '[data-testid="hull-boundary-chooser"]';
const shared = '[data-testid="hull-shared-records"]';
const hullsOf = (win: any) => win.commonService.visuals.microbeTrace.hulls;
const selected = (ids: string[]) => cy.window().should((win: any) => expect(hullsOf(win).selectedOriginalIds().sort()).to.deep.equal(ids));
const seed = (left: string[], right: string[]) => {
  cy.window().then((win: any) => {
    const hulls = hullsOf(win);
    win.commonService.session.style.widgets['polygons-show'] = false;
    hulls.createLocalCohort('Overlap Alpha', left); hulls.createLocalCohort('Overlap Beta', right);
    hulls.selectRecords(['A']);
  });
  waitForHullNetwork();
};

/** Locate a rendered boundary surface, excluding record hit targets and floating controls. */
function clickBoundaries(count: number): void {
  let point: { x: number; y: number }, selector: string;
  const contains = (p: { x: number; y: number }, polygon: Array<{ x: number; y: number }>) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i], b = polygon[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  cy.window().should((win: any) => {
    const view = win.commonService.visuals.twoD;
    selector = view.sigmaActive ? '#sigma-network' : '#cy';
    const host = win.document.querySelector(selector), width = host.clientWidth, height = host.clientHeight;
    const polygons = view.sigmaActive
      ? view.sigmaRenderer.groupHulls.map(group => view.sigmaRenderer.viewportHullPolygon(group))
      : (view.hullOverlay?.polygons || []).map(entry => entry.points);
    const recordHitAreas = view.sigmaActive
      ? view.sigmaRenderer.getGraph().nodes().map(id => {
        const p = view.sigmaRenderer.getRenderer().graphToViewport(view.sigmaRenderer.getGraph().getNodeAttributes(id));
        return { x1: p.x - 28, x2: p.x + 28, y1: p.y - 28, y2: p.y + 28 };
      })
      : view.cy.nodes(':visible').filter(node => !node.isParent()).map(node => node.renderedBoundingBox({ includeLabels: false, includeOverlays: false }));
    point = undefined;
    for (let y = 75; y < height - 35 && !point; y += 6) for (let x = 35; x < width - 35; x += 6) {
      if ((x > width - 290 && y < 125) || (x > width - 240 && y > height - 155)) continue;
      const candidate = { x, y };
      const matches = polygons.filter(polygon => contains(candidate, polygon));
      const corners = [{ x: x - 4, y: y - 4 }, { x: x + 4, y: y - 4 }, { x: x - 4, y: y + 4 }, { x: x + 4, y: y + 4 }];
      if (matches.length === count && matches.every(polygon => corners.every(corner => contains(corner, polygon)))
        && recordHitAreas.every(box => x < box.x1 - 6 || x > box.x2 + 6 || y < box.y1 - 6 || y > box.y2 + 6)) { point = candidate; break; }
    }
    expect(point, count + '-boundary surface away from records').to.exist;
  });
  cy.then(() => cy.get(selector).click(point.x, point.y));
}

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Overlapping group navigation — ' + renderer, () => {
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear(); waitForHullNetwork();
    });

    it('offers every overlapping boundary, preserves selection on dismissal, and inspects the chosen or sole group', () => {
      seed(['A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D']);
      clickBoundaries(2);
      cy.get(chooser).should('be.visible').and('contain.text', '2 group boundaries');
      cy.get(chooser).contains('button', /^Inspect Overlap Alpha$/).should('exist');
      cy.get(chooser).contains('button', /^Inspect Overlap Beta$/).should('exist');
      cy.get(chooser).find(shared).should('contain.text', '4 included / 4 loaded records'); selected(['A']);
      cy.get(chooser).contains('button', /^Inspect shared records$/).click();
      cy.get(chooser).find('tbody td').then(cells => expect([...cells].map(cell => cell.textContent)).to.deep.equal(['A', 'B', 'C', 'D']));
      cy.get('[aria-label="Close overlapping groups"]').click(); cy.get(chooser).should('not.exist'); selected(['A']);

      clickBoundaries(2); cy.get(chooser).should('be.visible');
      cy.window().then((win: any) => { const hulls = hullsOf(win); hulls.state.showCohorts = false; hulls.configure(); });
      cy.get(chooser).should('not.exist'); selected(['A']);
      cy.window().then((win: any) => { const hulls = hullsOf(win); hulls.state.showCohorts = true; hulls.configure(); });
      waitForHullNetwork(); clickBoundaries(2);
      cy.get(chooser).contains('button', /^Inspect Overlap Alpha$/).focus().type('{enter}');
      cy.get(chooser).should('not.exist');
      cy.get('#hull-task-groups').should('have.attr', 'aria-selected', 'true');
      cy.get('[aria-label="Group details"]').should('be.visible').and('contain.text', 'Overlap Alpha'); selected(['A']);
      cy.window().then((win: any) => { const hulls = hullsOf(win); hulls.deleteLocalCohort(hulls.state.cohorts.find(cohort => cohort.name === 'Overlap Beta')); });
      leaveHullWorkspace(); waitForHullNetwork(); clickBoundaries(1);
      cy.get('[aria-label="Group details"]').should('be.visible').and('contain.text', 'Overlap Alpha');
      cy.get(chooser).should('not.exist'); selected(['A']);
    });

    it('inspects exact intersections and safely combines selection, filters and unresolved groups with 2D closed', () => {
      seed(['A', 'B', 'C'], ['B', 'C', 'D']); openHullWorkspace('groups');
      cy.get('[data-testid="hull-inspector"] input[type=checkbox][aria-label^="Compare Overlap"]').check();
      cy.contains('button', /^Compare \(2\)$/).click();
      cy.get(shared).should('be.visible').and('contain.text', '2 included / 2 loaded records');
      cy.window().then((win: any) => cy.wrap({ revision: hullsOf(win).context.revision, config: structuredClone(hullsOf(win).state.config) }).as('analysisBefore'));
      cy.get(shared).contains('button', /^Inspect shared records$/).click();
      cy.get(shared).find('tbody td').then(cells => expect([...cells].map(cell => cell.textContent)).to.deep.equal(['B', 'C']));
      cy.get(shared).find('input[type=search]').type('C');
      cy.get(shared).find('tbody td').should('have.length', 1).and('have.text', 'C');
      cy.get(shared).contains('button', /^Select shared records$/).click(); selected(['B', 'C']);
      cy.get(shared).should('contain.text', '2 original records selected across views.');
      cy.window().then((win: any) => hullsOf(win).selectRecords(['A']));
      cy.get(shared).find('select').select('add'); cy.get(shared).contains('button', /^Select shared records$/).click(); selected(['A', 'B', 'C']);
      cy.get(shared).find('select').select('remove'); cy.get(shared).contains('button', /^Select shared records$/).click(); selected(['A']);
      cy.get('@analysisBefore').then((before: any) => cy.window().should((win: any) => {
        expect(hullsOf(win).context.revision).to.equal(before.revision); expect(hullsOf(win).state.config).to.deep.equal(before.config);
      }));
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.get(shared).should('be.visible');
      cy.get(shared).find('select').select('replace'); cy.get(shared).contains('button', /^Select shared records$/).click(); selected(['B', 'C']);
      const filter = (value: string) => cy.window().then((win: any) => {
        win.commonService.setNetworkSubsetFilterState({ node: { enabled: true, field: 'Case ID', operator: 'equals', value } });
        hullsOf(win).sync(); hullsOf(win).changes.next();
      });
      filter('C1'); cy.get(shared).should('contain.text', '1 included / 2 loaded records');
      cy.get(shared).contains('button', /^Select shared records$/).click(); selected(['B']);
      filter('absent'); cy.get(shared).should('contain.text', '0 included / 2 loaded records');
      cy.get(shared).contains('button', /^Select shared records$/).should('be.disabled'); selected(['B']);
      cy.window().then((win: any) => { const hulls = hullsOf(win); hulls.state.compared = [...hulls.state.compared, 'unresolved:previous-session']; hulls.changes.next(); });
      cy.get(shared).should('contain.text', 'Remove or replace unresolved comparisons');
      cy.get(shared).contains('button', /^Select shared records$/).should('not.exist'); selected(['B']);
    });
  });
});
