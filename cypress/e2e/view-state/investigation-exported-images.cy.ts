/// <reference types="cypress" />
import JSZip from 'jszip';
import { installSaveAsCaptureHook, writeCapturedDownloadToDisk } from '../../support/journey-helpers';
import { reviewSyntheticFigure } from '../../support/investigation-export-helpers';

describe('Exported visualization images in reproducibility reports', () => {
  for (const mode of ['dashboard', 'network-png', 'network-svg']) {
    it(`rejects changes during ${mode} capture and retries using the updated inputs and completed result`, () => {
      cy.visit('/?skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', {force:true});
      cy.window({timeout:30000,log:false}).should((win:any) => {
        expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
        expect(win.commonService.pendingDashboardRestore).not.to.exist;
        expect(win.commonService.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
      });
      installSaveAsCaptureHook();
      cy.window({log:false}).then((win:any) => {
        const network=win.commonService.visuals.twoD, original=network.exportRendererComposite.bind(network);
        win.__captureRace={paused:false,restore:()=>network.exportRendererComposite=original};
        network.exportRendererComposite=async (...args:any[]) => {
          const bitmap=await original(...args); win.__captureRace.paused=true;
          await new Promise(resolve=>win.__captureRace.resume=resolve); return bitmap;
        };
      });
      const start=()=>{
        if(mode==='dashboard') {
          cy.get('[data-testid="app-file-menu-button"]').click(); cy.get('[data-testid="app-file-menu-export-dashboard"]').click();
          cy.get('[data-testid="dashboard-export-confirm"]').click();
        } else {
          cy.get('#tool-btn-container button[title="Export Screen"]:visible').first().click();
          cy.contains('.p-dialog-title','Export Network Image').parents('.p-dialog').as('raceExport');
          if(mode==='network-svg') {cy.get('@raceExport').find('#network-export-filetype').click();cy.contains('li[role="option"]',/^svg$/).click();}
          cy.get('@raceExport').find('#network-export').click();
        }
      };
      start();
      cy.window({timeout:30000,log:false}).should((win:any)=>expect(win.__captureRace.paused).to.equal(true)).then((win:any)=>{
        // Simulate a worker completing while renderer readback is still in flight.
        const common=win.commonService, previous=common.session.investigation.calculations['network-statistics'];
        common.session.investigation.calculations['network-statistics']={...previous,id:'completed-during-capture'};
        common.session.data.nodes[0].Region='Changed during capture';
        common.invalidateInvestigationInputs(); common.updateNetworkVisuals(false,true); win.__captureRace.resume();
      });
      cy.get('[data-testid="image-export-error"]',{timeout:30000}).should('contain','changed while capturing');
      cy.window({log:false}).then(async (win:any)=>{
        const common=win.commonService;
        await common.visuals.microbeTrace.exportService.flushImageExports(common.session);
        await common.investigationCalculations.flush();
        expect(common.session.investigation.figures).to.have.length(0);
        expect(win.__mtCapturedDownloads).to.have.length(0);
        expect(common.session.investigation.calculations['network-statistics'].id).to.equal('completed-during-capture');
        expect(common.session.data.nodes[0].Region).to.equal('Changed during capture');
        win.__captureRace.restore();
      });
      let version:number|undefined, stableSince=0;
      cy.window({log:false}).should((win:any)=>{
        const common=win.commonService, current=common.investigationCalculations.changeVersion(common.session);
        if(current!==version){version=current;stableSince=Date.now();}
        expect(Date.now()-stableSince,'wait for pending investigation updates to settle').to.be.greaterThan(250);
        expect(common.visuals.twoD.isRendererExportPending()).to.equal(false);
      });
      start();
      cy.window({timeout:30000,log:false}).should((win:any)=>{
        expect(win.commonService.session.investigation.figures).to.have.length(1);
        expect(win.__mtCapturedDownloads).to.have.length(1);
      }).then((win:any)=>{
        const workspace=win.commonService.session.investigation, figure=workspace.figures[0];
        expect(figure.context.calculationIds).to.include('completed-during-capture');
        expect(workspace.figureEvidence[figure.evidenceId].data.nodes[0].Region).to.equal('Changed during capture');
        expect(win.__mtCapturedDownloads[0].dataUrl).to.equal(figure.dataUrl);
        expect(win.__mtCapturedDownloads[0].fileName).to.equal(figure.filename);
      });
    });
  }

  it('waits for dashboard fades and retains WebGL nodes and both mixed-source key colors', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', { force: true });
    cy.window({ timeout: 30000, log: false }).should((win: any) => {
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
      expect(win.commonService.pendingDashboardRestore).not.to.exist;
      expect(win.commonService.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
    });
    cy.contains('.lm_tab', '2D Network').click();
    installSaveAsCaptureHook();
    cy.get('[data-testid="app-file-menu-button"]').click();
    cy.get('[data-testid="app-file-menu-export-dashboard"]').click();
    cy.get('[data-testid="dashboard-export-filename"]').clear().type('Dashboard source colors');
    let before: string;
    cy.window({ log: false }).then((win: any) => {
      before = JSON.stringify({ data: win.commonService.session.data, calculations: win.commonService.session.investigation.calculations });
      win.__dashboardFadeFinished = false;
      win.jQuery('#visualwrapper').stop(true, true).css('opacity', 0).animate({ opacity: 1 }, 1000, () => win.__dashboardFadeFinished = true);
    });
    cy.get('[data-testid="dashboard-export-confirm"]').click();
    cy.window({ timeout: 30000, log: false }).should((win: any) => {
      expect(win.__mtCapturedDownloads).to.have.length(1);
      expect(win.__dashboardFadeFinished, 'capture waits for the loading fade').to.equal(true);
      expect(win.commonService.session.investigation.figures).to.have.length(1);
    }).then(async (win: any) => {
      const figure = win.commonService.session.investigation.figures[0];
      expect(figure.filename).to.equal('Dashboard source colors.png');
      expect(win.__mtCapturedDownloads[0].dataUrl).to.equal(figure.dataUrl);
      expect(JSON.stringify({ data: win.commonService.session.data, calculations: win.commonService.session.investigation.calculations })).to.equal(before);
      const image = new win.Image(); image.src = figure.dataUrl; await image.decode();
      const canvas = win.document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0);
      const wrapper = win.document.getElementById('visualwrapper').getBoundingClientRect();
      const network = win.document.getElementById('sigma-network').getBoundingClientRect();
      const keyCell = Array.from(win.document.querySelectorAll('td[data-value="Duo-Link"]') as NodeListOf<HTMLElement>)
        .find(cell => cell.getBoundingClientRect().width > 0)!;
      expect(keyCell, 'visible mixed-source key row').to.exist;
      const key = keyCell.closest('tr')!.querySelector('.style-key-table__duo-swatch')!.getBoundingClientRect();
      const count = (rect: DOMRect, color: number[]) => {
        const x = Math.max(0, Math.floor(rect.left - wrapper.left) - 2), y = Math.max(0, Math.floor(rect.top - wrapper.top) - 2);
        const pixels = context.getImageData(x, y, Math.ceil(rect.width) + 4, Math.ceil(rect.height) + 4).data;
        let matches = 0;
        for (let i = 0; i < pixels.length; i += 4) if (color.every((value, channel) => Math.abs(pixels[i + channel] - value) < 4)) matches++;
        return matches;
      };
      // Restrict each check to its own region: colors elsewhere in the key cannot mask missing nodes or the Duo-Link swatch.
      expect(count(network, [255, 127, 0]), 'orange network nodes').to.be.greaterThan(100);
      expect(count(network, [31, 120, 180]), 'blue network node').to.be.greaterThan(50);
      expect(count(key, [31, 120, 180]), 'genetic source in mixed key').to.be.greaterThan(30);
      expect(count(key, [166, 206, 227]), 'contact source in mixed key').to.be.greaterThan(30);
      expect(win.document.querySelector('#sigma-network canvas'), 'live renderer is unchanged').to.exist;
    });
  });

  it('retains exact repeated PNG/SVG exports in the bundle and embeds them offline', () => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', { force: true });
    cy.window({ timeout: 30000, log: false }).should((win: any) => {
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
      expect(win.commonService.session.tabLoaded).to.equal(true);
      expect(win.commonService.pendingDashboardRestore).not.to.exist;
      expect(win.commonService.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
    });
    installSaveAsCaptureHook();
    for (const [index, type] of ['png', 'png', 'svg'].entries()) {
      cy.get('#tool-btn-container button[title="Export Screen"]:visible').first().click();
      cy.contains('.p-dialog-title', 'Export Network Image').parents('.p-dialog').as('imageExport');
      cy.get('@imageExport').find('#network-export-filename').clear({waitForAnimations:false}).type('repeated-image',{waitForAnimations:false});
      cy.get('@imageExport').find('#network-export-filetype').click();
      cy.contains('li[role="option"]', new RegExp(`^${type}$`)).click();
      cy.get('@imageExport').find('#network-export').click({waitForAnimations:false});
      cy.window({ timeout: 30000, log: false }).should((win: any) => expect(win.commonService.session.investigation.figures).to.have.length(index + 1));
    }
    cy.get('[data-testid="app-view-menu-button"]').click();
    cy.contains('button[mat-menu-item]', /^Heatmap$/).click();
    cy.get('#heatmap svg').should('be.visible');
    cy.get('#heatmap').parent().parent().find('button[title="Export Screen"]').click();
    cy.contains('.p-dialog-title', 'Export Heatmap').parents('.p-dialog').as('heatmapExport');
    cy.get('@heatmapExport').find('#tree-image-filename').clear().type('heatmap-report');
    cy.get('@heatmapExport').find('#network-export-filetype').click();
    cy.contains('li[role="option"]', /^svg$/).click();
    cy.get('@heatmapExport').find('#export-tree').click();
    let expected: any[], expectedEvidence: any, originalRunId: string, replacementRunId: string, recordHtml: string;
    cy.window({ timeout: 30000, log: false }).should((win: any) => expect(win.commonService.session.investigation.figures).to.have.length(4));
    cy.get('@heatmapExport').find('button.p-dialog-close-button').click();
    cy.window({ timeout: 30000, log: false }).should((win: any) => expect(win.__mtCapturedDownloads).to.have.length(4));
    cy.window({ log: false }).then((win: any) => {
      for (const figure of win.commonService.session.investigation.figures) {
        figure.caption = `${figure.view}: synthetic cases and relationships are shown using the retained legend. Values describe the saved investigation population.`;
        reviewSyntheticFigure(figure, win);
      }
      expected = JSON.parse(JSON.stringify(win.commonService.session.investigation.figures));
      expectedEvidence = JSON.parse(JSON.stringify(win.commonService.session.investigation.figureEvidence));
      originalRunId = win.commonService.session.investigation.calculations['network-statistics'].id;
      const downloads = win.__mtCapturedDownloads;
      for (const figure of expected) {
        expect(downloads.some((file: any) => file.fileName === figure.filename && file.dataUrl.split(',')[1] === figure.dataUrl.split(',')[1]), figure.filename).to.equal(true);
        expect(figure.width).to.be.greaterThan(0); expect(figure.height).to.be.greaterThan(0);
      }
      expect(new Set(expected.map(figure => figure.id)).size).to.equal(4);
    });
    cy.get('[data-testid="app-reproducibility-report-button"]').click();
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-calculation-tools"] > summary').click();
    cy.get('#scope-network-statistics').select('full');
    cy.contains('.scope-row', 'Network statistics').contains('button', /^Run$/).click();
    cy.window({ timeout: 30000, log: false }).should((win: any) => {
      const current = win.commonService.session.investigation;
      expect(current.calculations['network-statistics'].id).not.to.equal(originalRunId);
      expect(current.figureEvidence).to.deep.equal(expectedEvidence);
    }).then((win: any) => replacementRunId = win.commonService.session.investigation.calculations['network-statistics'].id);
    cy.get('[data-testid="investigation-panel"]').closest('.p-dialog').find('button.p-dialog-close-button').click();
    cy.get('[data-testid="app-file-menu-button"]').click(); cy.contains('button[mat-menu-item]', /^Save$/).click();
    cy.get('#stash-name').clear().type('report-with-images'); cy.get('#stash-data').click();
    const path = `${Cypress.config('downloadsFolder')}/report-with-images.zip`;
    writeCapturedDownloadToDisk('report-with-images.zip', path);
    cy.readFile(path, 'base64', {log:false}).then({ timeout: 60000 }, async encoded => {
      const zip = await JSZip.loadAsync(encoded, { base64: true });
      const snapshot = JSON.parse(await zip.file('report-with-images.microbetrace')!.async('text'));
      const manifest = JSON.parse(await zip.file('investigation-manifest.json')!.async('text'));
      const html = await zip.file('investigation-record.html')!.async('text');
      recordHtml = html;
      const document = new DOMParser().parseFromString(html, 'text/html');
      const findings = document.querySelector('#findings [data-operation="network-statistics"]');
      expect(findings?.getAttribute('data-run-id'), 'numerical findings use the current saved run').to.equal(replacementRunId);
      expect(findings?.textContent, 'numerical findings show the saved scope').to.include('Scope when run: Full network');
      const nodeRow = Array.from(findings!.querySelectorAll('tbody tr')).find(row => row.firstElementChild?.textContent === 'Nodes');
      expect(nodeRow?.children[1].textContent, 'readable saved node count').to.equal(String(snapshot.investigation.calculations['network-statistics'].output.summary.nodeCount));
      const historicalFindings = document.querySelector('#figure-evidence [data-operation="network-statistics"]');
      expect(historicalFindings?.getAttribute('data-run-id'), 'figure findings use the original saved run').to.equal(originalRunId);
      expect(historicalFindings?.textContent, 'historical numerical findings identify status at image export').to.include('Status at image export:');
      expect(Cypress._.isEqual(snapshot.investigation.figures, expected), 'saved images match the exact original records').to.equal(true);
      expect(snapshot.investigation.figureEvidence).to.deep.equal(expectedEvidence);
      expect(document.querySelectorAll('#figures img')).to.have.length(4);
      expect(document.querySelector('#figure-evidence').textContent).to.include(originalRunId).and.not.include(replacementRunId);
      for (const [id, evidence] of Object.entries(expectedEvidence)) {
        const summary = manifest.investigation.figureEvidence[id];
        expect(summary).not.to.have.property('data');
        expect(JSON.parse(await zip.file(summary.path)!.async('text'))).to.deep.equal(evidence);
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(await zip.file(summary.path)!.async('uint8array'))));
        expect(Array.from(digest, value => value.toString(16).padStart(2, '0')).join('')).to.equal(id);
      }
      for (const [index, figure] of expected.entries()) {
        expect(document.querySelectorAll('#figures img')[index].getAttribute('src') === figure.dataUrl, `embedded image bytes: ${figure.id}`).to.equal(true);
        const summary = manifest.investigation.figures[index];
        expect(summary).not.to.have.property('dataUrl');
        expect(await zip.file(summary.path)!.async('base64') === figure.dataUrl.split(',')[1], `bundle image bytes: ${figure.id}`).to.equal(true);
      }
    });
    cy.document().then(document => {
      const frame = document.createElement('iframe');
      frame.dataset.testid = 'standalone-evidence-report'; frame.style.width = '390px'; frame.style.height = '850px';
      frame.srcdoc = recordHtml; document.body.appendChild(frame);
    });
    cy.get('iframe[data-testid="standalone-evidence-report"]').should($frame => {
      expect(($frame[0] as HTMLIFrameElement).contentDocument?.querySelector('#figure-evidence')).to.exist;
    }).then($frame => {
      const document = ($frame[0] as HTMLIFrameElement).contentDocument!;
      document.querySelectorAll('details').forEach(details => details.open = true);
    });
    cy.get('iframe[data-testid="standalone-evidence-report"]').should($frame => {
      const frame = $frame[0] as HTMLIFrameElement;
      expect(frame.contentDocument!.documentElement.scrollWidth).to.be.at.most(frame.contentWindow!.innerWidth);
    }).then($frame => $frame.remove());
  });

  it('reopens the inspected multi-view bundle with exact image records and completed results', () => {
    const path = `${Cypress.config('downloadsFolder')}/report-with-images.zip`;
    let saved: any;
    cy.readFile(path, 'base64', {log:false}).then(async encoded => {
      const zip = await JSZip.loadAsync(encoded, {base64:true});
      saved = JSON.parse(await zip.file('report-with-images.microbetrace')!.async('text'));
      expect(saved.investigation.figures).to.have.length(4);
    });
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile(path, {force:true});
    cy.window({timeout:60000,log:false}).should((win:any)=>{
      const session = win.commonService.session;
      expect(session.network.isFullyLoaded).to.equal(true); expect(session.tabLoaded).to.equal(true);
      expect(session.data.nodes.length).to.equal(saved.session.data.nodes.length);
      const actual = JSON.parse(JSON.stringify(session.investigation.figures));
      expect(Cypress._.isEqual(actual, saved.investigation.figures), 'reopened exact multi-view figure records').to.equal(true);
      expect(Cypress._.isEqual(JSON.parse(JSON.stringify(session.investigation.figureEvidence)), saved.investigation.figureEvidence), 'historical inputs and outputs preserved').to.equal(true);
      for (const [operation,run] of Object.entries(saved.investigation.calculations) as Array<[string,any]>) {
        expect(session.investigation.calculations[operation].id).to.equal(run.id);
        expect(Cypress._.isEqual(JSON.parse(JSON.stringify(session.investigation.calculations[operation].output)),run.output), 'completed output preserved').to.equal(true);
      }
    });
  });

  it('saves reviewed titles and multiline captions, preserves image evidence, and reopens the retained image', () => {
    const title = 'Northern cluster < 3 SNPs';
    const caption = 'Three linked cases.\nLimitations: incomplete sampling <script>text only</script> & uncertain dates.';
    const filename = `reviewed-caption-${Date.now()}`;
    const path = `${Cypress.config('downloadsFolder')}/${filename}.zip`;
    let originals: any[], expected: any, evidence: any, calculations: any, removedId: string;
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', { force: true });
    cy.window({ timeout: 30000, log: false }).should((win: any) => {
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
      expect(win.commonService.session.tabLoaded).to.equal(true);
      expect(win.commonService.pendingDashboardRestore).not.to.exist;
      expect(win.commonService.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
    });
    installSaveAsCaptureHook();
    for (let index = 0; index < 2; index++) {
      cy.get('#tool-btn-container button[title="Export Screen"]:visible').first().click();
      cy.contains('.p-dialog-title', 'Export Network Image').parents('.p-dialog').as('captionExport');
      cy.get('@captionExport').find('#network-export-filename').clear().type('same-image');
      cy.get('@captionExport').find('#network-export').click({waitForAnimations:false});
      cy.window({ timeout: 30000, log: false }).should((win: any) => expect(win.commonService.session.investigation.figures).to.have.length(index + 1));
    }
    cy.window({ log: false }).then((win: any) => {
      const workspace = win.commonService.session.investigation;
      originals = JSON.parse(JSON.stringify(workspace.figures));
      evidence = JSON.parse(JSON.stringify(workspace.figureEvidence));
      calculations = JSON.parse(JSON.stringify(workspace.calculations));
      expect(originals[0].filename).to.equal(originals[1].filename);
      expect(originals[0].id).not.to.equal(originals[1].id);
      removedId = originals[1].id;
    });
    cy.get('[data-testid="app-reproducibility-report-button"]').click();
    // The dialog moves focus after its entrance animation; finish that step before typing.
    cy.get('[data-testid="investigation-save"]').should('be.focused');
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-image-review"]').should('have.prop', 'open', false).children('summary').click();
    cy.get('[data-testid="investigation-image"] img').should('have.length', 2).each($image => {
      cy.wrap($image).scrollIntoView().should('be.visible').and($element => expect(($element[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0));
    });
    cy.get('[data-testid="investigation-image-title"]').first().type(title);
    cy.get('[data-testid="investigation-image-caption"]').first().type(caption, { parseSpecialCharSequences: false });
    cy.get('[data-testid="investigation-image-reviewed"]').first().check();
    cy.window().should((win: any) => {
      const figure = win.commonService.session.investigation.figures[0];
      expect(figure.title).to.equal(title);
      expect(figure.caption).to.equal(caption);
    });
    cy.get('[data-testid="investigation-image-down"]').first().click();
    cy.get('[data-testid="investigation-image-title"]').eq(1).should('have.value', title);
    cy.get('[data-testid="investigation-image-caption"]').eq(1).should('have.value', caption);
    cy.get('[data-testid="investigation-image-remove"]').first().click();
    cy.get('[data-testid="investigation-image"]').should('have.length', 1);
    cy.get('[data-testid="investigation-image-review"] > summary').should('contain', '(1)');
    cy.window({ log: false }).then((win: any) => {
      const workspace = win.commonService.session.investigation;
      expected = { ...originals[0], title, caption, accessibilityReview: workspace.figures[0].accessibilityReview };
      expect(Cypress._.isEqual(JSON.parse(JSON.stringify(workspace.figures)), [expected]), 'review preserves the exact original image and edited text').to.equal(true);
      expect(workspace.figureEvidence).to.deep.equal(evidence);
      expect(workspace.calculations).to.deep.equal(calculations);
    });
    cy.viewport(390, 844);
    cy.get('[data-testid="investigation-image-caption"]').scrollIntoView().should('be.visible');
    cy.get('[data-testid="investigation-panel"]').closest('.p-dialog').find('.p-dialog-content').should($content => {
      expect($content[0].scrollWidth).to.be.at.most($content[0].clientWidth + 1);
    });
    cy.viewport(1280, 720);
    cy.get('[data-testid="investigation-save"]').click();
    cy.get('#stash-name').clear().type(filename);
    cy.get('#stash-data').click();
    writeCapturedDownloadToDisk(`${filename}.zip`, path);
    cy.readFile(path, 'base64', {log:false}).then({ timeout: 60000 }, async encoded => {
      const zip = await JSZip.loadAsync(encoded, { base64: true });
      const snapshot = JSON.parse(await zip.file(`${filename}.microbetrace`)!.async('text'));
      const manifest = JSON.parse(await zip.file('investigation-manifest.json')!.async('text'));
      const document = new DOMParser().parseFromString(await zip.file('investigation-record.html')!.async('text'), 'text/html');
      expect(Cypress._.isEqual(snapshot.investigation.figures, [expected]), 'saved reviewed image matches exactly').to.equal(true);
      expect(snapshot.investigation.figureEvidence).to.deep.equal(evidence);
      expect(manifest.investigation.figures[0]).to.include({ title, caption, id: expected.id, sha256: expected.sha256 });
      expect(document.querySelector('#figures h3')!.textContent).to.equal('Image 1: ' + title);
      expect(document.querySelector('.figure-caption')!.textContent).to.equal(caption);
      expect(document.querySelector('#figures script')).not.to.exist;
      expect(await zip.file(manifest.investigation.figures[0].path)!.async('base64') === expected.dataUrl.split(',')[1], 'reviewed image bytes match the original download').to.equal(true);
      expect(Object.keys(zip.files).filter(name => name.startsWith(`figures/${removedId}.`))).to.have.length(0);
    });
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile(path, { force: true });
    cy.window({ timeout: 30000, log: false }).should((win: any) => {
      const workspace = win.commonService.session.investigation;
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
      expect(win.commonService.session.tabLoaded).to.equal(true);
      expect(Cypress._.isEqual(JSON.parse(JSON.stringify(workspace.figures)), [expected]), 'reopened reviewed image matches exactly').to.equal(true);
      expect(workspace.figureEvidence).to.deep.equal(evidence);
      expect(workspace.calculations).to.deep.equal(calculations);
    });
    cy.get('[data-testid="app-reproducibility-report-button"]').click();
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-image-review"] > summary').click();
    cy.get('[data-testid="investigation-image-title"]').should('have.value', title);
    cy.get('[data-testid="investigation-image-caption"]').should('have.value', caption);
  });
});
