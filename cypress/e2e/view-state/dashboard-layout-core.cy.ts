/// <reference types="cypress" />

import {
  visitAppAndAcceptEula,
} from '../../support/journey-helpers';
import {
  assertDashboardViewReady,
  assertOpenDashboardTabs,
  assertPaneRect,
  closeDashboardTab,
  dragGoldenLayoutSplitter,
  focusDashboardTab,
  loadDashboardSessionFixture,
  openDashboardViews,
} from '../../support/dashboard-helpers';
import { byTestId, testIds } from '../../support/selectors';

type PaneRect = {
  width: number;
  height: number;
};

const CORE_TABS = ['2D Network', 'Map', 'Bubble', 'Table'];

const readPaneRect = (selector: string): Cypress.Chainable<PaneRect> => {
  return cy.get(selector, { timeout: 15000 }).then(($element) => {
    const rect = $element.get(0)?.getBoundingClientRect();

    expect(rect, `pane rect for ${selector}`).to.exist;

    return {
      width: Number(rect?.width || 0),
      height: Number(rect?.height || 0),
    };
  });
};

const assertPaneDimensionChanged = (
  selector: string,
  dimension: keyof PaneRect,
  before: PaneRect,
  message: string,
): void => {
  // Keep the DOM read inside should: retries must measure the current pane,
  // rather than repeatedly checking a snapshot taken before its resize.
  cy.get(selector, { timeout: 15000 }).should(($element) => {
    const after = $element.get(0)!.getBoundingClientRect();
    expect(Math.abs(after[dimension] - before[dimension]), message).to.be.greaterThan(40);
  });
};

describe('Dashboard View State - Golden Layout mechanics', () => {
  beforeEach(() => {
    visitAppAndAcceptEula();
    loadDashboardSessionFixture('dashboard-layout-core.microbetrace');
    assertOpenDashboardTabs(CORE_TABS);
  });

  it('waits for a deferred layout resize before completing the splitter drag', () => {
    assertPaneRect('#cy', 200, 160);
    readPaneRect('#cy').as('beforeDeferredResize');

    cy.window().then((win) => {
      const requestFrame = win.requestAnimationFrame.bind(win);
      // Model a busy browser whose next paint takes longer than the old 50 ms
      // wait. The drag helper must wait for geometry, not an elapsed delay.
      cy.stub(win, 'requestAnimationFrame').callsFake((callback: FrameRequestCallback) => {
        return requestFrame((time) => { win.setTimeout(() => callback(time), 200); });
      });
    });

    dragGoldenLayoutSplitter(0, 140, 0);

    cy.get<PaneRect>('@beforeDeferredResize').then((before) => {
      // A single reading deliberately verifies the helper's completion contract.
      readPaneRect('#cy').then((after) => {
        expect(Math.abs(after.width - before.width), '2D width when the drag completes').to.be.greaterThan(40);
      });
    });
  });

  it('renders the core 2x2 dashboard, survives real splitter drags, and keeps sibling panes healthy across close/reopen', () => {
    CORE_TABS.forEach((viewName) => {
      focusDashboardTab(viewName);
    });

    cy.window().its('commonService.visuals.gisMap.lmap').should('exist');
    cy.window().its('commonService.visuals.gisMap.layers').should('exist');

    assertPaneRect('#cy', 200, 160);
    assertPaneRect('.mapStyle', 200, 160);
    assertPaneRect(byTestId(testIds.bubbleCanvas), 200, 160);
    assertPaneRect('.table-wrapper', 200, 160);

    readPaneRect('#cy').as('twoDRectBeforeVertical');
    readPaneRect('.mapStyle').as('mapRectBeforeVertical');

    dragGoldenLayoutSplitter(0, 140, 0);

    cy.get<PaneRect>('@twoDRectBeforeVertical').then((before) => {
      assertPaneDimensionChanged('#cy', 'width', before, '2D width changes after vertical drag');
    });

    cy.get<PaneRect>('@mapRectBeforeVertical').then((before) => {
      assertPaneDimensionChanged('.mapStyle', 'width', before, 'Map width changes after vertical drag');
    });

    readPaneRect('#cy').as('twoDRectBeforeHorizontal');
    readPaneRect(byTestId(testIds.bubbleCanvas)).as('bubbleRectBeforeHorizontal');

    dragGoldenLayoutSplitter(0, 0, 110);

    cy.get<PaneRect>('@twoDRectBeforeHorizontal').then((before) => {
      assertPaneDimensionChanged('#cy', 'height', before, '2D height changes after horizontal drag');
    });

    cy.get<PaneRect>('@bubbleRectBeforeHorizontal').then((before) => {
      assertPaneDimensionChanged(byTestId(testIds.bubbleCanvas), 'height', before, 'Bubble height changes after horizontal drag');
    });

    closeDashboardTab('Bubble');
    assertOpenDashboardTabs(['2D Network', 'Map', 'Table']);

    focusDashboardTab('2D Network');
    focusDashboardTab('Map');
    focusDashboardTab('Table');
    assertDashboardViewReady('Table');
    cy.get('.table-wrapper .p-datatable-tbody > tr', { timeout: 15000 })
      .should('have.length.greaterThan', 0);

    focusDashboardTab('2D Network');
    openDashboardViews(['Bubble']);
    assertOpenDashboardTabs(CORE_TABS);

    focusDashboardTab('Bubble');
    focusDashboardTab('2D Network');
    focusDashboardTab('Map');
    focusDashboardTab('Table');
    assertDashboardViewReady('Table');
    cy.get('.table-wrapper .p-datatable-tbody > tr', { timeout: 15000 })
      .should('have.length.greaterThan', 0);
  });
});
