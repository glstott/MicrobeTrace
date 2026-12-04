/// <reference types="cypress" />

import { closeDashboardTab, openDashboardViews } from '../../support/dashboard-helpers';
import { leaveHullWorkspace, openHullWorkspace } from '../../support/analytical-hulls-helpers';
import { assertTwoDRendererReady, TWO_D_RENDERER_CASES } from '../../support/twod-renderer-harness';

// Hold the asynchronous layout boundary so closing during a render is
// deterministic, including on machines where a small fixture renders instantly.
const holdLayout = (key: string): void => {
  cy.window().then((win: any) => {
    const view = win.commonService.visuals.twoD;
    // Both renderer paths run their asynchronous force ticks here. Sigma's
    // clustered layout can bypass precomputePositionsWithD3 entirely.
    const original = view.runStoppedD3Ticks.bind(view);
    const state = win[key] = { started: false, settled: false };
    // Reuse one gate when a render performs multiple force-layout passes.
    const gate = new Promise<void>(resolve => state.release = resolve);
    view.runStoppedD3Ticks = async (...args: any[]) => {
      state.started = true;
      await gate;
      return original(...args);
    };
    state.finished = view.sigmaActive ? view.updateLayout() : view._rerender();
    state.finished.then(() => state.settled = true, () => state.settled = true);
  });
  cy.window().should((win: any) => {
    expect(win[key].started, 'layout is pending').to.equal(true);
    expect(win[key].settled, 'requested render remains pending at the layout gate').to.equal(false);
    expect(win.commonService.session.network.rendering, 'render is active').to.equal(true);
  });
};

const releaseLayout = (key: string): void => {
  cy.window().then((win: any) => {
    win[key].release();
    return win[key].finished;
  });
};

const assertProcessingFinished = (): void => {
  cy.window().should((win: any) => {
    const app = win.commonService.visuals.microbeTrace;
    expect(app.displayloadingInformationModal, 'processing dialog closed').to.equal(false);
    expect(app.store.networkRenderedValue, 'render completed or cancelled').to.equal(true);
    expect(win.commonService.session.network.rendering, 'no render pending').to.equal(false);
  });
};

TWO_D_RENDERER_CASES.forEach(({ label, mode }) => {
  describe('2D render cancellation — ' + label, () => {
    beforeEach(() => {
      cy.visit('/?skipEula=1&renderer=' + mode);
      cy.get('[data-testid="app-sample-dataset-button"]', { timeout: 60000 }).should('be.visible').click();
      cy.get('#overlay').should('not.be.visible');
      assertTwoDRendererReady(mode);
      assertProcessingFinished();
    });

    it('releases processing immediately when closed during layout and keeps other views usable after resizing', () => {
      holdLayout('__retiredLayout');
      closeDashboardTab('2D Network');
      assertProcessingFinished();
      openHullWorkspace('results');
      cy.get('[data-testid="analytical-hulls-results"]').should('be.visible').and('contain.text', '33 included / 33 loaded');
      cy.viewport(480, 800);
      openHullWorkspace('configuration');
      cy.get('#hull-view-configuration p-accordion-header').first().should('be.visible');
      releaseLayout('__retiredLayout');
      assertProcessingFinished();
      cy.viewport(1280, 720);
      leaveHullWorkspace();
      openDashboardViews(['Table']);
      cy.get('.table-wrapper').should('be.visible');
      openDashboardViews(['2D Network']);
      assertTwoDRendererReady(mode);
      assertProcessingFinished();
    });

    it('does not let a cancelled layout clear the rendering state of a reopened network', () => {
      holdLayout('__retiredLayout');
      closeDashboardTab('2D Network');
      assertProcessingFinished();
      openDashboardViews(['2D Network']);
      assertTwoDRendererReady(mode);
      // Canvas can exist before reopening finishes and flushes its deferred update.
      assertProcessingFinished();
      holdLayout('__currentLayout');
      releaseLayout('__retiredLayout');
      cy.window().should((win: any) => {
        expect(win.commonService.session.network.rendering, 'reopened render remains active').to.equal(true);
        expect(win.commonService.visuals.microbeTrace.store.networkRenderedValue, 'reopened render remains unfinished').to.equal(false);
      });
      releaseLayout('__currentLayout');
      assertTwoDRendererReady(mode);
      assertProcessingFinished();
    });

    if (mode === 'sigma') {
      it('cancels a fallback queued for a hidden tab when that network is closed', () => {
        // Settings overlays the active view; another view must hide the network.
        openDashboardViews(['Table']);
        openHullWorkspace('results');
        cy.window().then((win: any) => {
          // Exercise the renderer-recovery path without depending on a GPU failure.
          win.commonService.visuals.twoD.fallbackFromSigma('Simulated display recovery');
        });
        cy.window().should((win: any) => {
          expect(win.commonService.visuals.twoD.rerenderOnActive, 'fallback waits for the hidden tab').to.equal(true);
          expect(win.commonService.visuals.microbeTrace.store.networkRenderedValue).to.equal(false);
        });
        closeDashboardTab('2D Network');
        assertProcessingFinished();
        openHullWorkspace('configuration');
        cy.get('#hull-view-configuration p-accordion-header').first().should('be.visible');
      });
    }
  });
});
