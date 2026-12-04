/// <reference types="cypress" />
import JSZip from 'jszip';
import { goToTableView, installSaveAsCaptureHook, selectSaveFormat, writeCapturedDownloadToDisk } from '../../support/journey-helpers';

const panel = '[data-testid="investigation-panel"]';
function openReport(): void { cy.get('[data-testid="app-reproducibility-report-button"]').click(); }
function openImages(): void {
  cy.get('[data-testid="investigation-tools"] > summary').click();
  cy.get('[data-testid="investigation-image-review"] > summary').click();
}
function exportImage(): void {
  cy.get('#tool-btn-container button[title="Export Screen"]:visible').first().click();
  cy.get('#network-export').click();
  cy.window({timeout:30000}).should((win:any) => expect(win.commonService.session.investigation.figures).to.have.length(1));
  cy.contains('.p-dialog-title','Export Network Image').should('not.exist');
}
function checkAccessibility(context: string): void {
  cy.get(context).should('exist').and(elements => {
    for (let element: Element | null = elements[0]; element; element = element.parentElement) expect(Number(getComputedStyle(element).opacity), 'settled audit visibility').to.equal(1);
  });
  cy.readFile('node_modules/axe-core/axe.min.js', {log:false}).then(source => { cy.intercept('GET', '/__report-axe.js', {body:source, headers:{'content-type':'application/javascript'}}); });
  cy.window().then(win => new Promise<void>((resolve, reject) => {
    if ((win as any).axe) return resolve();
    const script = win.document.createElement('script'); script.src = '/__report-axe.js'; script.onload = () => resolve(); script.onerror = reject; win.document.head.append(script);
  }));
  cy.window().then(async (win:any) => {
    const result = await win.axe.run(win.document.querySelector(context), {runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
    expect(result.violations.map((violation:any) => ({id:violation.id, nodes:violation.nodes.map((node:any) => node.target)})), 'WCAG 2.0 A/AA violations').to.deep.equal([]);
  });
}
function openSave(name: string): void {
  cy.get('[data-testid="app-file-menu-button"]').click(); cy.contains('button[mat-menu-item]', /^Save$/).click();
  cy.get('#stash-name').clear().type(name);
}
function checkWarningInFront(): void {
  cy.get('.report-warning-dialog:visible button').should(buttons => {
    for (const button of buttons.toArray()) {
      const rect = button.getBoundingClientRect();
      const top = button.ownerDocument.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      expect(top === button || button.contains(top), `${button.textContent?.trim() || 'Close'} is not covered by its owner`).to.equal(true);
    }
  });
  cy.get('#report-warning-cancel').should('be.focused');
}

describe('Reproducibility Report accessibility', () => {
  beforeEach(() => {
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', {force:true});
    cy.window({timeout:30000}).should((win:any) => {
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true); expect(win.commonService.session.tabLoaded).to.equal(true);
      expect(win.commonService.session.data.nodes).to.have.length(6);
    }); installSaveAsCaptureHook();
  });
  it('checks collapsed and expanded populated tools, operation-specific names and associated eligible inputs', () => {
    openReport(); checkAccessibility(panel);
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-tools"] > details > summary').each(summary => cy.wrap(summary).click());
    cy.get('.scope-row').each(row => {
      cy.wrap(row).find('button').invoke('attr','aria-label').should('match', /^Run .+/);
      cy.wrap(row).find('select').invoke('attr','aria-describedby').then(id => cy.get('#' + id).should('not.be.empty'));
    }); checkAccessibility(panel);
    cy.viewport(390,844); checkAccessibility(panel);
  });
  it('keeps empty authoring sections usable and labels the empty selection popup', () => {
    cy.window().then((win:any) => { const workspace = win.commonService.session.investigation;
      workspace.cohorts = []; workspace.selectedCohortIds = []; workspace.annotations = []; workspace.calculations = {};
    }); openReport(); cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-tools"] > details > summary').each(summary => cy.wrap(summary).click());
    cy.get('[data-testid="investigation-cohort-picker"] > button').should('be.disabled');
    cy.get(panel).should('contain','No notes saved yet.').and('contain','No exported images yet.'); checkAccessibility(panel);
  });
  it('warns about missing PDF captions, focuses requested review, and preserves standalone saving', () => {
    exportImage(); openReport(); cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.get('.report-warning-dialog:visible').should('contain','Section 508');
    checkWarningInFront();
    checkAccessibility('.report-warning-dialog:visible');
    cy.contains('.report-warning-dialog:visible button','Review images').click();
    cy.window().should((win:any) => expect(win.__mtCapturedDownloads.filter((file:any)=>file.fileName.endsWith('.pdf'))).to.have.length(0));
    cy.get('[data-testid="investigation-image-caption"]').should('be.focused').and('have.attr','aria-invalid','true')
      .invoke('attr','aria-describedby').then(ids => cy.get('#' + ids!.split(' ').pop()).should('contain','Describe'));
    checkAccessibility(panel);
    cy.contains(`${panel} button`, 'Save standalone session instead').click();
    cy.get('#session-stash-modal p-select').should('contain','Session (.microbetrace)');
    cy.get('#stash-name').clear().type('captionless-session'); cy.get('#stash-data').click();
    cy.get('[data-testid="session-save-notice"]').should('contain','captionless-session.microbetrace');
  });
  it('keeps the warning above the report when both open in the same update', () => {
    exportImage();
    let pendingWarning: Promise<unknown>;
    cy.window().then(async (win:any) => {
      const common = win.commonService, root = common.visuals.microbeTrace;
      const snapshot = await common.investigationSessions.capture({session:common.session,tabs:[]});
      // Isolate the opening race from asynchronous camera/checksum preparation.
      root.investigationOpen = true;
      pendingWarning = root.prepareReportExport(snapshot, common.session);
      root.cdref.detectChanges();
    });
    checkWarningInFront();
    cy.get('#report-warning-cancel').type('{esc}');
    cy.get('.report-warning-dialog').should('not.exist');
    cy.get(panel).should('be.visible');
    cy.then(async () => { expect(await pendingWarning).to.equal(undefined); });
    cy.window().should((win:any) => expect(win.__mtCapturedDownloads.filter((file:any) => /\.(pdf|zip)$/.test(file.fileName))).to.have.length(0));
  });
  it('requires a warning response before exporting an unfinished PDF, then warns again on the next export', () => {
    exportImage();openReport();
    cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.get('.report-warning-dialog:visible').should('contain','Section 508');
    cy.get('#report-warning-cancel').should('be.focused').type('{esc}');
    cy.get('.report-warning-dialog').should('not.exist');
    cy.window().should((win:any)=>expect(win.__mtCapturedDownloads.filter((file:any)=>file.fileName.endsWith('.pdf'))).to.have.length(0));
    cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.contains('.report-warning-dialog:visible button','Export anyway').click();
    cy.window({timeout:60000}).should((win:any)=>{
      const pdf=win.__mtCapturedDownloads.find((file:any)=>file.fileName.endsWith('.pdf'));
      expect(pdf,'explicitly acknowledged report').to.exist;
      expect(win.atob(pdf.dataUrl.split(',')[1]).slice(0,5)).to.equal('%PDF-');
      expect(win.commonService.session.investigation.report?.accessibilityOverride).to.equal(undefined);
    });
    cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.get('.report-warning-dialog:visible').should('be.visible');cy.contains('.report-warning-dialog:visible button','Cancel').click();
  });
  it('records an affirmative bundle acknowledgement in matching session/manifest metadata while leaving the open investigation unchanged', () => {
    exportImage();let before:string;cy.window().then((win:any)=>before=JSON.stringify(win.commonService.session.investigation));
    openSave('acknowledged-report');selectSaveFormat('bundle');cy.get('#stash-data').click();
    cy.get('.report-warning-dialog:visible').should('contain','Section 508');checkAccessibility('.report-warning-dialog:visible');
    cy.contains('.report-warning-dialog:visible button','Export anyway').click();
    const path=`${Cypress.config('downloadsFolder')}/acknowledged-report.zip`;writeCapturedDownloadToDisk('acknowledged-report.zip',path);
    cy.readFile(path,'base64',{log:false}).then(async encoded=>{
      const zip=await JSZip.loadAsync(encoded,{base64:true});
      const session=JSON.parse(await zip.file('acknowledged-report.microbetrace')!.async('text'));
      const manifest=JSON.parse(await zip.file('investigation-manifest.json')!.async('text'));
      expect(manifest.stateChecksum).to.equal(session.provenance.stateChecksum);
      expect(session.investigation.report.accessibilityOverride).to.deep.equal(manifest.investigation.report.accessibilityOverride);
      expect(manifest.investigation.report.accessibilityOverride.reason).to.contain('Export anyway');
      expect(await zip.file('investigation-record.html')!.async('text')).to.contain('Accessibility review incomplete');
    });
    cy.window().should((win:any)=>expect(JSON.stringify(win.commonService.session.investigation)).to.equal(before));
  });
  it('preserves a warned bundle filename, offers an explicit session route, and permits browser-local links', () => {
    exportImage(); openSave('preserved-name'); selectSaveFormat('bundle'); cy.get('#stash-data').click();
    cy.get('.report-warning-dialog:visible').should('contain','Section 508'); cy.contains('.report-warning-dialog:visible button','Cancel').click(); cy.get('#stash-name').should('have.value','preserved-name');
    checkAccessibility('#session-stash-modal');
    cy.contains('#session-stash-modal button','Review report images').click();
    cy.get('[data-testid="investigation-image-caption"]').should('be.focused');
    cy.get('[data-testid="investigation-save"]').click();
    cy.get('#stash-name').should('have.value','preserved-name');
    cy.get('#session-stash-modal p-select').should('contain','Investigation bundle (.zip)');
    cy.get('#stash-data').click(); cy.get('.report-warning-dialog:visible').should('be.visible'); cy.contains('.report-warning-dialog:visible button','Cancel').click();
    cy.contains('#session-stash-modal button','Choose standalone session').click();
    cy.get('#stash-name').should('have.value','preserved-name'); cy.get('#stash-data').click();
    cy.get('[data-testid="session-save-notice"]').should('contain','preserved-name.microbetrace');
    openSave('local-captionless'); selectSaveFormat('local-link'); cy.get('#stash-data').click(); cy.get('#local-session-link-url').should('be.visible');
  });
  it('requires explicit image review after a caption, focuses its checkbox, and invalidates review after edits', () => {
    exportImage();openReport();openImages();
    cy.get('[data-testid="investigation-image-caption"]').type('Three northern cases are labelled A, B and C; captured data lists sources and selections.');
    cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.get('.report-warning-dialog:visible').should('contain','Review');
    cy.contains('.report-warning-dialog:visible button','Review images').click();
    cy.get('[data-testid="investigation-image-reviewed"]').should('be.focused').and('have.attr','aria-invalid','true').check();
    cy.window().then((win:any)=>expect(win.commonService.session.investigation.figures[0].accessibilityReview).to.exist);
    cy.get('[data-testid="investigation-image-caption"]').type(' Updated description.');
    cy.get('[data-testid="investigation-image-reviewed"]').should('not.be.checked');
    cy.window().then((win:any)=>expect(win.commonService.session.investigation.figures[0].accessibilityReview).not.to.exist);
    checkAccessibility(panel);
  });
  it('supports native checkbox searching and pagination by keyboard, keeps hidden selections and restores focus on Escape', () => {
    cy.window().then((win:any) => {
      const workspace = win.commonService.session.investigation;
      workspace.cohorts = Array.from({length:121},(_,index)=>({id:'test-'+index,name:'Review '+String(index).padStart(3,'0'),nodeIds:['D']}));
      workspace.selectedCohortIds = ['test-0'];
    }); openReport(); cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-calculation-tools"] > summary').click();
    const picker = '[data-testid="investigation-cohort-picker"]';
    cy.get(`${picker} > button`).focus().type('{enter}'); cy.get(`${picker} input[type=search]`).should('be.focused');
    cy.get(`${picker} input[type=checkbox]`).should('have.length',50);
    checkAccessibility(picker);
    cy.contains(`${picker} button`,'Next page').focus().type('{enter}'); cy.get(`${picker} input[type=checkbox]`).first().focus().type(' ');
    cy.get(`${picker} input[type=search]`).type('Review 120'); cy.get(`${picker} input[type=checkbox]`).should('have.length',1).focus().type(' ');
    cy.get(`${picker} input[type=search]`).type('{esc}'); cy.get(`${picker} > button`).should('be.focused');
    cy.window().should((win:any)=>expect(win.commonService.session.investigation.selectedCohortIds).to.deep.equal(['test-0','test-50','test-120']));
    cy.get('[data-testid="investigation-cohort-selection-summary"]').should('contain','1 unique node');
  });
  it('keeps keyboard focus on retained controls after image reorder/deletion and announces the actions', () => {
    exportImage(); cy.window().then((win:any) => {
      const figures = win.commonService.session.investigation.figures;
      figures.push({...figures[0],id:'second-image',filename:'second.png'});
    }); openReport(); openImages();
    cy.get('[data-testid="investigation-image-down"]').first().click();
    cy.get('[data-testid="investigation-image-title"]').last().should('be.focused');
    cy.get('[data-testid="investigation-image-remove"]').last().click();
    cy.get('[data-testid="investigation-image-remove"]').should('be.focused');
    cy.get('[data-testid="investigation-image-remove"]').click();
    cy.get('#investigation-image-review-title').should('be.focused'); checkAccessibility(panel);
  });
  it('restores focus after cohort/note deletion and layer reordering, with contextual action names', () => {
    openReport(); cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-cohort-tools"] > summary').click();
    cy.get('[aria-label="Delete cohort Left review"]').click(); cy.get('[data-testid="cohort-name"]').should('be.focused');
    cy.get('[data-testid="investigation-layer-tools"] > summary').click();
    cy.get('[data-testid="layer-name"]').first().invoke('val').then(name=>{
      cy.get('button[aria-label]').filter((_,button)=>button.getAttribute('aria-label') === `Move layer ${name} down`).click();
      cy.get('[data-testid="layer-name"]').eq(1).should('be.focused').and('have.value',name);
    });
    cy.get('[data-testid="investigation-note-tools"] > summary').click();
    cy.get('button[aria-label^="Delete note "]').first().click();
    cy.get('[data-testid="edit-investigation-note"]').first().should('be.focused'); checkAccessibility(panel);
  });
  it('names dataset, column and filter controls and the cohort dialog close action', () => {
    goToTableView(); cy.get('[aria-label="Table dataset"]').should('exist');
    cy.get('.table-wrapper select.filterType').each(select=>cy.wrap(select).invoke('attr','aria-label').should('match',/filter operator$/));
    cy.get('.table-wrapper input.p-column-filter').each(input=>cy.wrap(input).invoke('attr','aria-label').should('match',/filter value$/));
    checkAccessibility('.table-wrapper'); cy.get('[data-testid="table-create-cohort"]').click();
    cy.get('[aria-label="Close create cohort dialog"]').should('be.visible'); checkAccessibility('.report-cohort-dialog');
    cy.get('[aria-label="Close create cohort dialog"]').focus().type('{enter}');
    cy.get('[data-testid="table-create-cohort"]').should('be.focused');
  });
  it('exports a described offline HTML report with labelled keyboard-focusable scrolling regions at narrow widths', () => {
    exportImage(); openReport(); openImages();
    cy.get('[data-testid="investigation-image-caption"]').type('Three visible northern cases are circles. Solid lines show eligible genetic or contact relationships; colors distinguish the saved source layers.');
    cy.get('[data-testid="investigation-image-reviewed"]').check();
    cy.get(`${panel}`).closest('.p-dialog').find('.p-dialog-close-button').click();
    openSave('accessible-report'); selectSaveFormat('bundle'); cy.get('#stash-data').click();
    const path = `${Cypress.config('downloadsFolder')}/accessible-report.zip`; writeCapturedDownloadToDisk('accessible-report.zip',path);
    cy.readFile(path,'base64',{log:false}).then(async encoded => {
      const zip = await JSZip.loadAsync(encoded,{base64:true}), html = await zip.file('investigation-record.html')!.async('text');
      cy.intercept('GET','/__accessible-report.html',{body:html,headers:{'content-type':'text/html'}});
    }); cy.visit('/__accessible-report.html'); checkAccessibility('main');
    cy.get('table').each(table=>{cy.wrap(table).find('caption').should('not.be.empty'); cy.wrap(table).parent().should('have.attr','tabindex','0').and('have.attr','aria-labelledby');});
    cy.get('#figures img').should('have.attr','aria-describedby');
    cy.get('details summary').each(summary => cy.wrap(summary).click()); checkAccessibility('main');
    cy.viewport(390,844); checkAccessibility('main');
    // Native Arrow Right movement is checked in the standalone Chrome/Edge report
    // with Playwright. Cypress's iframe key delivery did not trigger default scrolling.
    cy.get('.table-scroll:visible').filter((_,element)=>element.scrollWidth > element.clientWidth + 1).first()
      .focus().should('be.focused').and('have.attr','role','region').and('have.attr','aria-labelledby');
  });
  it('retains a focused download-dismiss control until the user leaves it', () => {
    openSave('focus-notice'); selectSaveFormat('session'); cy.get('#stash-data').click();
    cy.get('[aria-label="Dismiss download notification"]').focus(); cy.wait(5500);
    cy.get('[aria-label="Dismiss download notification"]').should('be.focused').type('{enter}');
    cy.get('[data-testid="session-save-notice"]').should('not.exist');
  });
  it('reports generation failure, preserves the completed result, and offers standalone saving without a PDF fallback', () => {
    let before: string;
    cy.window().then((win:any) => {
      before = JSON.stringify(win.commonService.session.investigation.calculations);
      const component = win.ng.getComponent(win.document.querySelector('contact-trace'));
      cy.stub(component.investigationPdf,'create').rejects(new win.Error('Synthetic PDF generation failure.'));
    }); openReport(); cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.get('[data-testid="investigation-pdf-error"]').should('contain','Synthetic PDF generation failure.');
    cy.window().should((win:any) => {
      expect(JSON.stringify(win.commonService.session.investigation.calculations)).to.equal(before);
      expect(win.__mtCapturedDownloads).to.have.length(0);
    }); checkAccessibility(panel);
    cy.contains(`${panel} button`,'Save standalone session instead').click();
    cy.get('#session-stash-modal p-select').should('contain','Session (.microbetrace)');
  });
});
