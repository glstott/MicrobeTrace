/// <reference types="cypress" />
import { hullConfiguration, hullGroups, leaveHullWorkspace, openHullWorkspace, waitForHullNetwork } from '../../../support/analytical-hulls-helpers';
import { openTwoDSettingsDialog, saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical group boundary appearance — ' + renderer, () => {
    const appearance = '[data-testid="hull-polygon-appearance"]';
    const workspace = '[data-testid="hull-inspector"]';
    const workspaceAppearance = () => cy.get(workspace).find(appearance);
    const expandAppearance = () => workspaceAppearance().then(panel => {
      if (!panel.prop('open')) cy.wrap(panel).find('summary').click();
    });
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch', { timeout: 20000 }).should('not.be.disabled').click();
      waitForProcessingDialogToClear(); waitForHullNetwork();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category'); waitForHullNetwork();
      hullConfiguration('Display options');
    });
    it('shows controls only for enabled expanded boundaries, including cohort-only display', () => {
      workspaceAppearance().should('not.exist');
      cy.get(workspace).contains('label', 'Draw Group By hulls').find('input').check(); waitForHullNetwork();
      workspaceAppearance().should('exist');
      cy.get(workspace).contains('label', 'Draw Group By hulls').find('input').uncheck(); waitForHullNetwork();
      workspaceAppearance().should('not.exist');
      cy.window().then((win: any) => win.commonService.visuals.microbeTrace.hulls.createLocalCohort('Appearance cohort', ['A', 'B']));
      waitForHullNetwork(); workspaceAppearance().should('exist');
      cy.get(workspace).contains('label', 'Draw cohort hulls alongside Group By hulls').find('input').uncheck();
      workspaceAppearance().should('not.exist');
      cy.get(workspace).contains('label', 'Draw cohort hulls alongside Group By hulls').find('input').check(); waitForHullNetwork();
      leaveHullWorkspace(); openTwoDSettingsDialog();
      cy.get('@twoDSettings').contains('[role="tab"]', 'Grouping').click();
      cy.get('@twoDSettings').find(appearance).should('exist');
      cy.get('@twoDSettings').contains('p-accordion-header', /^Labels$/).should('be.visible');
    });
    it('applies presets without changing colors and synchronizes exact edits and the preview across panels', () => {
      cy.get(workspace).contains('label', 'Draw Group By hulls').find('input').check(); waitForHullNetwork();
      expandAppearance();
      workspaceAppearance().within(() => {
        cy.get('select').select('custom');
        cy.get('input[type="color"]').invoke('val', '#ff0000').trigger('input').trigger('change');
        cy.contains('label', 'Match border to boundary color').find('input').uncheck();
        cy.get('input[id$="-border-color"]').invoke('val', '#000000').trigger('input').trigger('change');
        const presets = [
          { name: 'Subtle', fill: '8', opacity: '35', width: '1', padding: '8' },
          { name: 'Outline-only', fill: '0', opacity: '85', width: '2', padding: '8' },
          { name: 'Presentation', fill: '22', opacity: '100', width: '3', padding: '12' },
        ];
        presets.forEach(preset => {
          cy.contains('button', new RegExp('^' + preset.name + '$')).click().should('have.attr', 'aria-pressed', 'true');
          cy.get('input[id$="-fillOpacity-value"]').should('have.value', preset.fill);
          cy.get('input[id$="-borderOpacity-value"]').should('have.value', preset.opacity);
          cy.get('input[id$="-borderWidth-value"]').should('have.value', preset.width);
          cy.get('input[id$="-padding-value"]').should('have.value', preset.padding);
          cy.get('polygon').should('have.length', 2).each(polygon => {
            cy.wrap(polygon).should('have.attr', 'fill', '#ff0000').and('have.attr', 'stroke', '#000000');
          });
        });
        cy.get('input[id$="-fillOpacity-value"]').clear().type('12.5', { delay: 0 }).blur();
        cy.get('input[id$="-fillOpacity"]').should('have.value', '12.5');
        cy.get('input[id$="-fillOpacity-value"]').clear().blur().should('have.value', '12.5');
        cy.get('input[id$="-borderWidth-value"]').clear().type('2.75', { delay: 0 }).blur();
        cy.get('[role="status"]').should('contain.text', 'Current style: Custom');
        cy.get('polygon').first().should('have.attr', 'fill-opacity', '0.125').and('have.attr', 'stroke-width', '2.75');
      });
      leaveHullWorkspace(); openTwoDSettingsDialog();
      cy.get('@twoDSettings').contains('[role="tab"]', 'Grouping').click();
      cy.get('@twoDSettings').find(appearance).find('summary').click();
      cy.get('@twoDSettings').find(appearance).within(() => {
        cy.get('input[id$="-fillOpacity-value"]').should('have.value', '12.5');
        cy.get('input[id$="-borderWidth-value"]').should('have.value', '2.75');
        cy.get('polygon').first().invoke('attr', 'points').then(before => {
          cy.get('input[id$="-padding-value"]').clear().type('30', { delay: 0 }).blur();
          cy.get('polygon').first().should('not.have.attr', 'points', before);
        });
        cy.contains('button', /^Outline-only$/).click();
      });
      cy.get('@twoDSettings').find('button.p-dialog-close-button').click(); waitForHullNetwork();
      openHullWorkspace('configuration'); expandAppearance();
      workspaceAppearance().within(() => {
        cy.contains('button', /^Outline-only$/).should('have.attr', 'aria-pressed', 'true');
        cy.get('input[id$="-fillOpacity-value"]').should('have.value', '0');
        cy.get('input[id$="-borderWidth-value"]').should('have.value', '2');
        cy.get('polygon').first().should('have.attr', 'fill-opacity', '0').and('have.attr', 'stroke', '#000000');
      });
    });
    it('synchronizes live styles, preserves analysis and selection, and restores and resets session styling', () => {
      leaveHullWorkspace(); openTwoDSettingsDialog();
      cy.get('@twoDSettings').contains('[role="tab"]', 'Grouping').click();
      cy.get('@twoDSettings').find(appearance).should('not.exist');
      cy.get('@twoDSettings').contains('p-accordion-header', /^Controls$/).click();
      cy.get('#polygons-show-toggle').contains('Show').click(); waitForHullNetwork();
      cy.get('@twoDSettings').find(appearance).should('exist').find('summary').click();
      let revision: string, summary: any, groupId: string;
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        hulls.selectRecords(['A']); revision = hulls.context.revision; groupId = hulls.groups[0].id; summary = hulls.summary(groupId);
      });
      cy.get('@twoDSettings').find(appearance).within(() => {
        cy.get('select').select('custom');
        cy.get('input[type="color"]').invoke('val', '#ff0000').trigger('input').trigger('change');
        cy.get('input[id$="-fillOpacity"]').invoke('val', '40').trigger('input').trigger('change');
        cy.get('input[id$="-borderWidth"]').invoke('val', '4').trigger('input').trigger('change');
        cy.get('input[id$="-padding"]').invoke('val', '24').trigger('input').trigger('change');
        cy.contains('label', 'Match border to boundary color').find('input').uncheck();
        cy.get('input[id$="-border-color"]').invoke('val', '#000000').trigger('input').trigger('change');
      });
      cy.get('@twoDSettings').find('button.p-dialog-close-button').click(); waitForHullNetwork();
      cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        expect(hulls.polygonAppearance).to.include({ colorMode: 'custom', color: '#ff0000', fillOpacity: .4, borderWidth: 4, padding: 24, borderColor: '#000000' });
        expect(hulls.context.revision).to.equal(revision); expect(hulls.summary(groupId)).to.equal(summary);
        expect(hulls.selectedOriginalIds()).to.deep.equal(['A']);
      });
      cy.get('[data-testid="' + (renderer === 'sigma' ? 'network-group-hull-overlay' : 'analytical-hull-overlay') + '"]').should((elements: JQuery<HTMLCanvasElement>) => {
        const canvas = elements[0], pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
        let red = 0, black = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 0) {
          if (pixels[i] > 200 && pixels[i + 1] < 30 && pixels[i + 2] < 30) red++;
          if (pixels[i] < 30 && pixels[i + 1] < 30 && pixels[i + 2] < 30) black++;
        }
        expect(red, 'custom red polygon fill').to.be.greaterThan(0); expect(black, 'custom black polygon border').to.be.greaterThan(0);
      });
      openHullWorkspace('configuration'); expandAppearance();
      workspaceAppearance().find('input[id$="-fillOpacity"]').should('have.value', '40');
      workspaceAppearance().find('input[id$="-padding"]').should('have.value', '24');
      const name = 'analytical-appearance-' + renderer + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      leaveHullWorkspace(); saveSessionFromFileMenu(name);
      cy.readFile(path, 'utf8').then(text => {
        const saved = JSON.parse(String(text));
        expect(saved.session.style.widgets['analytical-group-appearance']).to.include({ fillOpacity: .4, color: '#ff0000', borderColor: '#000000', padding: 24 });
        cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
        cy.get('#fileDropRef', { timeout: 15000 }).selectFile(path, { force: true });
        waitForProcessingDialogToClear(); waitForHullNetwork();
        openHullWorkspace('configuration'); expandAppearance();
        workspaceAppearance().find('input[id$="-fillOpacity"]').should('have.value', '40');
        workspaceAppearance().contains('button', 'Reset boundary appearance').click();
        workspaceAppearance().find('input[id$="-fillOpacity"]').should('have.value', '18');
        workspaceAppearance().find('input[id$="-borderWidth"]').should('have.value', '1.5');
        cy.window().should((win: any) => {
          expect(win.commonService.visuals.microbeTrace.hulls.polygonAppearance).to.include({ colorMode: 'group', borderColor: null, padding: 8 });
        });
      });
    });
  });
});
