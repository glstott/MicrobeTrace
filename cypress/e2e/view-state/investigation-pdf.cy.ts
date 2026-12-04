/// <reference types="cypress" />
import { installSaveAsCaptureHook, writeCapturedDownloadToDisk } from '../../support/journey-helpers';

describe('Reproducibility report PDF download', () => {
  it('downloads a PDF with PNG/SVG exports while preserving original figures and completed calculations', () => {
    const title = 'Café αβ: published investigation review';
    const identifier = 'INVESTIGATION_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_END';
    const sequence = 'ACGT'.repeat(45), checksum = '0123456789abcdef'.repeat(4);
    const caption = 'Synthetic network: cases are circles and lines show genetic or contact relationships. Color meanings follow the retained legend.';
    const pdfPath = `${Cypress.config('downloadsFolder')}/investigation-pdf/${Date.now()}/reproducibility-report.pdf`;
    let captured: { snapshotId: string; stateChecksum: string; figureChecksums: string[] };
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace', { force: true });
    cy.window({ timeout: 30000 }).should((win: any) => {
      expect(win.commonService.session.network.isFullyLoaded).to.equal(true);
      expect(win.commonService.session.tabLoaded).to.equal(true);
      expect(win.commonService.pendingDashboardRestore).not.to.exist;
      expect(win.commonService.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
    });
    installSaveAsCaptureHook();
    for (const [index, type] of ['png', 'svg'].entries()) {
      cy.get('#tool-btn-container button[title="Export Screen"]:visible').first().click();
      cy.contains('.p-dialog-title', 'Export Network Image').parents('.p-dialog').as('imageExport');
      cy.get('@imageExport').find('#network-export-filetype').click();
      cy.contains('li[role="option"]', new RegExp(`^${type}$`)).click();
      cy.get('@imageExport').find('#network-export').click();
      cy.window({ timeout: 30000 }).should((win: any) => expect(win.commonService.session.investigation.figures).to.have.length(index + 1));
    }
    cy.get('[data-testid="app-reproducibility-report-button"]').click();
    cy.get('[data-testid="investigation-tools"] > summary').click();
    cy.get('[data-testid="investigation-report-details"] > summary').click();
    cy.get('[data-testid="investigation-report-title"]').focus().should('be.focused').type(title);
    cy.get('[data-testid="investigation-report-summary"]').type(`Question and saved findings.\n\nLimitations: Synthetic data.\nAudit identifier: ${identifier}\nChecksum: ${checksum}\nSequence: ${sequence}`, { delay: 0 });
    cy.get('[data-testid="investigation-image-review"] > summary').click();
    cy.get('[data-testid="investigation-image-title"]').first().type('Published network');
    cy.get('[data-testid="investigation-image-caption"]').each($input => cy.wrap($input).type(caption));
    cy.get('[data-testid="investigation-image-reviewed"]').each($checkbox => cy.wrap($checkbox).check());
    let before: string;
    cy.window({log:false}).then((win: any) => {
      before = JSON.stringify(win.commonService.session.investigation);
      // Observe metadata from the real captured snapshot, while leaving generation unchanged.
      const service = win.commonService.visuals.microbeTrace.investigationPdf, create = service.create.bind(service);
      service.create = snapshot => {
        captured = {snapshotId:snapshot.snapshotId,stateChecksum:snapshot.provenance.stateChecksum,
          figureChecksums:snapshot.investigation.figures.map(figure=>figure.sha256)};
        return create(snapshot);
      };
    });
    cy.get('[data-testid="investigation-download-pdf"]').click();
    cy.window({ timeout: 60000 }).should((win: any) => {
      const pdf = (win.__mtCapturedDownloads || []).find((file: any) => file.fileName.endsWith('.pdf'));
      expect(pdf, 'prepared PDF download').to.exist;
      expect(pdf.fileName).to.match(/^reproducibility-report-[a-f0-9-]+\.pdf$/);
      expect(pdf.fileName).to.equal(`reproducibility-report-${captured.snapshotId}.pdf`);
      expect(pdf.dataUrl).to.match(/^data:application\/pdf;base64,/);
      expect(win.atob(pdf.dataUrl.split(',')[1]).slice(0, 5)).to.equal('%PDF-');
      expect(JSON.stringify(win.commonService.session.investigation) === before, 'investigation unchanged after download').to.equal(true);
    });
    cy.window({log:false}).then((win:any) => { const pdf = win.__mtCapturedDownloads.find((file:any)=>file.fileName.endsWith('.pdf')); writeCapturedDownloadToDisk(pdf.fileName, pdfPath); });
    cy.then(()=>cy.task('pdf:validateReport', {filePath:pdfPath,expected:{title,language:'en',figureCount:2,
      text:[title,caption,'Saved numerical findings','Exported visualizations','Limitations: Synthetic data.'],
      literals:[identifier,sequence,checksum,captured.snapshotId,captured.stateChecksum,...captured.figureChecksums],
      headings:['Exported visualizations','Saved numerical findings','Calculations'],
    }}, {timeout:180000})).then((result:any)=>{
      expect(result.passed).to.equal(true);expect(result.tags['/Figure']).to.equal(2);
      expect(result.pdfUaRules,'PDF/UA rules evaluated').to.be.greaterThan(0);
    });
    cy.get('[data-testid="investigation-download-pdf"]').should('be.enabled').and('have.attr', 'aria-busy', 'false');
    cy.get('[data-testid="investigation-pdf-error"]').should('not.exist');
  });
});
