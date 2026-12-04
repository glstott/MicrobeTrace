import { MicrobeTraceNextHomeComponent } from './microbe-trace-next-plugin.component';
import JSZip from 'jszip';

describe('Investigation save feedback and retries', () => {
  let component: any;
  beforeEach(() => {
    component = Object.create(MicrobeTraceNextHomeComponent.prototype);
    Object.assign(component, {
      saveFileName: 'complete-investigation', selectedSaveFileType: 'session', saveByCluster: false,
      displayStashDialog: true, sessionSaving: false, localSessionLinkSaving: false,
      reportPdfSaving: false, reportPdfError: '',
      cdref: { markForCheck: jasmine.createSpy('markForCheck') },
      commonService: { session: { data: { nodes: [{ _id: 'A' }] }, style: { widgets: { 'node-color': '#123456' } }, investigation: { calculations: { retained: 'previous output' } } } },
      buildSessionStash: jasmine.createSpy('capture').and.resolveTo({ session: { data: {} } }),
      saveGeneratedFile: jasmine.createSpy('download'),
    });
  });
  afterEach(() => {
    component.dismissSessionSaveNotice();
  });
  it('requires a new warning response for each incomplete report, supports cancellation, and records only affirmative exports',async()=>{
    const snapshot={investigation:{figures:[{id:'image',filename:'network.png',view:'2D Network',caption:''}]}};
    const acknowledged={...snapshot,acknowledged:true};component.buildSessionStash.and.resolveTo(snapshot);
    const acknowledge=jasmine.createSpy('acknowledge').and.resolveTo(acknowledged);
    component.commonService.investigationSessions={acknowledgeReportWarning:acknowledge};
    component.investigationPdf={create:jasmine.createSpy('PDF').and.resolveTo(new Blob(['PDF']))};
    const cancelled=component.downloadInvestigationPdf();await Promise.resolve();
    expect(component.reportWarningOpen).toBeTrue();expect(component.investigationPdf.create).not.toHaveBeenCalled();
    component.respondReportWarning('cancel');await cancelled;expect(acknowledge).not.toHaveBeenCalled();expect(component.saveGeneratedFile).not.toHaveBeenCalled();
    const allowed=component.downloadInvestigationPdf();await Promise.resolve();expect(component.reportWarningOpen).toBeTrue();
    component.respondReportWarning('export');await allowed;expect(acknowledge).toHaveBeenCalledWith(snapshot);expect(component.investigationPdf.create).toHaveBeenCalledWith(acknowledged);expect(component.saveGeneratedFile).toHaveBeenCalledTimes(1);
    const again=component.downloadInvestigationPdf();await Promise.resolve();expect(component.reportWarningOpen).toBeTrue();component.respondReportWarning('cancel');await again;
    expect(snapshot.investigation.figures[0].caption).toBe('');
  });
  it('rejects a warning acknowledgement if the investigation changed while awaiting a response',async()=>{
    component.buildSessionStash.and.resolveTo({investigation:{figures:[{id:'image',filename:'image.png',view:'Network'}]}});
    component.investigationPdf={create:jasmine.createSpy('PDF')};
    const pending=component.downloadInvestigationPdf();await Promise.resolve();component.commonService.session={};component.respondReportWarning('export');await pending;
    expect(component.investigationPdf.create).not.toHaveBeenCalled();expect(component.reportPdfError).toContain('investigation changed');
  });

  it('keeps an author’s focus when an entrance animation completes after editing starts', () => {
    const host = document.createElement('div'), field = document.createElement('input');
    host.append(field); document.body.append(host); field.focus();
    component.focusReportOnShow(); expect(document.activeElement).toBe(field);
    component.focusSaveOnShow(); expect(document.activeElement).toBe(field);
    host.remove();
  });
  it('preserves the blocked bundle name and cluster choice through caption review, without reusing them for another investigation', () => {
    component.cdref.detectChanges = jasmine.createSpy('detectChanges');
    component.commonService.session.investigation.figures = [{id:'caption-needed',filename:'view.png',view:'Network'}];
    component.selectedSaveFileType = 'bundle'; component.saveByCluster = true;
    component.reviewReportCaptions(); component.openInvestigationSave();
    expect(component.saveFileName).toBe('complete-investigation'); expect(component.saveByCluster).toBeTrue();
    expect(component.selectedSaveFileType).toBe('bundle'); expect(component.displayStashDialog).toBeTrue();
    component.reviewReportCaptions(); component.commonService.session = {...component.commonService.session};
    component.openInvestigationSave(); expect(component.saveFileName).toBe(''); expect(component.saveByCluster).toBeFalse();
  });

  it('captures once for PDF, blocks duplicate downloads and saves, and passes the captured snapshot to the renderer', async () => {
    let finish: (value: Blob) => void;
    const snapshot = { snapshotId: 'pdf-snapshot', provenance: { stateChecksum: 'captured-checksum' } };
    component.buildSessionStash.and.resolveTo(snapshot);
    const before = JSON.stringify(component.commonService.session);
    component.investigationPdf = { create: jasmine.createSpy('PDF').and.returnValue(new Promise<Blob>(resolve => finish = resolve)) };
    const pending = component.downloadInvestigationPdf();
    await Promise.resolve();
    expect(component.sessionSaveBusy).toBeTrue();
    await component.downloadInvestigationPdf();
    await component.DisplayStashDialog('Save');
    expect(component.buildSessionStash).toHaveBeenCalledTimes(1);
    expect(component.investigationPdf.create).toHaveBeenCalledOnceWith(snapshot);
    const pdf = new Blob(['%PDF-synthetic'], { type: 'application/pdf' }); finish(pdf);
    await pending;
    expect(component.saveGeneratedFile).toHaveBeenCalledOnceWith(pdf, 'reproducibility-report-pdf-snapshot.pdf');
    expect(component.sessionSaveNotice).toContain('Download prepared:');
    expect(component.sessionSaveBusy).toBeFalse();
    expect(JSON.stringify(component.commonService.session)).toBe(before);
  });

  it('keeps the investigation intact after a PDF error and permits a retry', async () => {
    const before = JSON.stringify(component.commonService.session);
    component.investigationPdf = { create: jasmine.createSpy('PDF').and.rejectWith(new Error('PDF could not be prepared.')) };
    await component.downloadInvestigationPdf();
    expect(component.reportPdfError).toBe('PDF could not be prepared.');
    expect(component.sessionSaveBusy).toBeFalse();
    expect(component.saveGeneratedFile).not.toHaveBeenCalled();
    expect(JSON.stringify(component.commonService.session)).toBe(before);
    component.buildSessionStash.and.resolveTo({ snapshotId: 'retry' });
    component.investigationPdf.create.and.resolveTo(new Blob(['%PDF-synthetic']));
    await component.downloadInvestigationPdf();
    expect(component.reportPdfError).toBe('');
    expect(component.saveGeneratedFile).toHaveBeenCalledTimes(1);
  });

  it('discards a late PDF when another investigation is opened during generation', async () => {
    let finish: (value: Blob) => void;
    let started: () => void;
    const begun = new Promise<void>(resolve => started = resolve);
    component.investigationPdf = { create: () => { started(); return new Promise<Blob>(resolve => finish = resolve); } };
    const pending = component.downloadInvestigationPdf();
    await begun;
    component.commonService.session = { data: { nodes: [{ _id: 'replacement' }] } };
    finish(new Blob(['%PDF-synthetic'])); await pending;
    expect(component.saveGeneratedFile).not.toHaveBeenCalled();
    expect(component.reportPdfError).toContain('investigation changed');
    expect(component.sessionSaveBusy).toBeFalse();
    expect(component.commonService.session.data.nodes[0]._id).toBe('replacement');
  });

  it('shows progress, rejects duplicate submissions and cancellation, then announces a prepared download', async () => {
    let completeCapture: (value: any) => void, captureStarted: () => void;
    const started = new Promise<void>(resolve => captureStarted = resolve);
    const pending = new Promise(resolve => completeCapture = resolve);
    component.buildSessionStash.and.callFake(() => { captureStarted(); return pending; });
    const first = component.DisplayStashDialog('Save');
    await started;
    expect(component.sessionSaveBusy).toBeTrue();
    expect(component.sessionSaveProgress).toBe('Preparing investigation…');
    await component.DisplayStashDialog('Save');
    await component.DisplayStashDialog('Cancel');
    expect(component.buildSessionStash).toHaveBeenCalledTimes(1);
    expect(component.displayStashDialog).toBeTrue();
    completeCapture({ session: { data: {} } });
    await first;
    expect(component.saveGeneratedFile).toHaveBeenCalledTimes(1);
    expect(component.sessionSaveBusy).toBeFalse();
    expect(component.sessionSaveProgress).toBe('');
    expect(component.sessionSaveNotice).toContain('Download prepared: complete-investigation.microbetrace');
    expect(component.displayStashDialog).toBeFalse();
  });

  it('keeps errors in the same dialog and allows a retry without changing the investigation', async () => {
    const session = component.commonService.session;
    const before = JSON.stringify(session);
    component.buildSessionStash.and.rejectWith(new Error('Snapshot could not be prepared.'));
    await component.DisplayStashDialog('Save');
    expect(component.sessionSaveError).toBe('Snapshot could not be prepared.');
    expect(component.sessionSaveNotice).toBe('');
    expect(component.sessionSaveBusy).toBeFalse();
    expect(component.displayStashDialog).toBeTrue();
    expect(component.saveFileName).toBe('complete-investigation');
    expect(component.saveGeneratedFile).not.toHaveBeenCalled();
    expect(component.commonService.session).toBe(session);
    expect(JSON.stringify(session)).toBe(before);
    component.buildSessionStash.and.resolveTo({ session: { data: {} } });
    await component.DisplayStashDialog('Save');
    expect(component.sessionSaveError).toBe('');
    expect(component.saveGeneratedFile).toHaveBeenCalledTimes(1);
    expect(component.displayStashDialog).toBeFalse();
  });

  it('awaits local-link storage and retains its existing error feedback on failure', async () => {
    component.selectedSaveFileType = 'local-link';
    component.localSessionLinkService = { save: jasmine.createSpy('storage').and.rejectWith(new Error('quota exceeded')) };
    spyOn(console, 'error');
    await component.DisplayStashDialog('Save');
    expect(component.localSessionLinkService.save).toHaveBeenCalledTimes(1);
    expect(component.localSessionLinkError).toContain('enough space');
    expect(component.sessionSaveBusy).toBeFalse();
    expect(component.displayStashDialog).toBeTrue();
    expect(component.saveGeneratedFile).not.toHaveBeenCalled();
  });

  it('recovers from bundle compression failure without downloading an incomplete archive', async () => {
    component.selectedSaveFileType = 'bundle';
    component.buildSessionStash.and.resolveTo({ session: { data: {} }, provenance: {} });
    component.commonService.investigationSessions = { readableRecord: () => '<h1>Record</h1>' };
    const compression = spyOn(JSZip.prototype, 'generateAsync').and.rejectWith(new Error('Bundle compression failed.'));
    await component.DisplayStashDialog('Save');
    expect(component.sessionSaveError).toBe('Bundle compression failed.');
    expect(component.displayStashDialog).toBeTrue();
    expect(component.sessionSaveBusy).toBeFalse();
    expect(component.saveGeneratedFile).not.toHaveBeenCalled();
    compression.and.callThrough();
    await component.DisplayStashDialog('Save');
    expect(component.saveGeneratedFile).toHaveBeenCalledTimes(1);
    const [blob, filename] = component.saveGeneratedFile.calls.mostRecent().args;
    const zip = await JSZip.loadAsync(blob);
    expect(filename).toBe('complete-investigation.zip');
    expect(Object.keys(zip.files)).toEqual(['complete-investigation.microbetrace', 'investigation-manifest.json', 'investigation-record.html']);
    expect(component.sessionSaveError).toBe('');
    expect(component.displayStashDialog).toBeFalse();
  });

  it('defaults each new Save dialog to the complete investigation bundle', () => {
    component.selectedSaveFileType = 'style'; component.saveByCluster = true;
    component.FileClick('Save Session');
    expect(component.selectedSaveFileType).toBe('bundle');
    expect(component.saveByCluster).toBeFalse();
    expect(component.displayStashDialog).toBeTrue();
  });

  it('includes original exported image files and passes those same images into the readable report', async () => {
    const caption = 'Three northern cases and their genetic relationships; the retained key explains the colors.';
    const figures = [{ id: 'first-image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,AQID', filename: 'same.png' },
      { id: 'second-image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,BAUG', filename: 'same.png' }].map(figure => ({...figure,view:'2D Network',caption,sha256:'b'.repeat(64),
        accessibilityReview:{title:'',caption,imageSha256:'b'.repeat(64),reviewedAt:'2026-11-13T12:00:00Z'}}));
    const evidenceId = 'a'.repeat(64);
    const figureEvidence = { [evidenceId]: { version: 1, data: { nodes: [{ _id: 'original-node' }], links: [] }, calculations: { original: { output: 'original result' } } } };
    const calculations = { 'network-statistics': { id: 'captured-run', output: { summary: { nodeCount: 6 } } } };
    const snapshot = { session: { data: {} }, investigation: { figures, figureEvidence, calculations }, provenance: {} };
    component.selectedSaveFileType = 'bundle';
    component.buildSessionStash.and.resolveTo(snapshot);
    const readableRecord = jasmine.createSpy('record').and.returnValue('<h1>Images</h1>');
    component.commonService.investigationSessions = { readableRecord };
    await component.DisplayStashDialog('Save');
    const zip = await JSZip.loadAsync(component.saveGeneratedFile.calls.mostRecent().args[0]);
    expect(Array.from(await zip.file('figures/first-image/same.png').async('uint8array'))).toEqual([1, 2, 3]);
    expect(Array.from(await zip.file('figures/second-image/same.png').async('uint8array'))).toEqual([4, 5, 6]);
    expect(readableRecord).toHaveBeenCalledWith(snapshot.provenance, figures, snapshot.investigation);
    expect(JSON.parse(await zip.file('complete-investigation.microbetrace').async('text')).investigation.figures).toEqual(figures);
    expect(JSON.parse(await zip.file(`figure-evidence/${evidenceId}.json`).async('text'))).toEqual(figureEvidence[evidenceId]);
  });

  it('waits for image preparation before capturing and rejects a replacement investigation during that wait', async () => {
    let finish: () => void;
    let started: () => void;
    let pending = new Promise<void>(resolve => finish = resolve);
    let begun = new Promise<void>(resolve => started = resolve);
    const capture = jasmine.createSpy('capture').and.callFake(stash => Promise.resolve(stash));
    component.homepageTabs = [];
    component.getSerializableDashboardLayout = () => undefined;
    component.getSerializableDashboardState = () => undefined;
    component.commonService.visuals = {};
    component.commonService.session.investigation.viewStates = {};
    component.commonService.investigationSessions = { capture };
    component.commonService.investigationCalculations = { flush: () => Promise.resolve(), refreshStatus: () => {} };
    component.exportService = { flushImageExports: () => { started(); return pending; } };
    const build = () => (MicrobeTraceNextHomeComponent.prototype as any).buildSessionStash.call(component);
    const first = build(); await begun;
    expect(capture).not.toHaveBeenCalled();
    component.commonService.session.investigation.figures = [{ id: 'finished-image' }];
    finish();
    expect((await first).session.investigation.figures).toEqual([{ id: 'finished-image' }]);
    pending = new Promise<void>(resolve => finish = resolve);
    begun = new Promise<void>(resolve => started = resolve);
    const second = build(); await begun;
    component.commonService.session = { ...component.commonService.session };
    finish();
    await expectAsync(second).toBeRejectedWithError(/investigation changed/);
    expect(capture).toHaveBeenCalledTimes(1);
  });

  it('clears bundle-only options when changing format and always writes a plain selected session', async () => {
    component.selectedSaveFileType = 'session'; component.saveByCluster = true;
    component.localSessionLinkUrl = 'old-local-link';
    component.onSaveFileTypeChanged();
    expect(component.saveByCluster).toBeFalse();
    expect(component.localSessionLinkUrl).toBeNull();
    // A stale programmatic flag cannot turn the explicitly chosen session into a ZIP.
    component.saveByCluster = true;
    await component.DisplayStashDialog('Save');
    const [blob, filename] = component.saveGeneratedFile.calls.mostRecent().args;
    expect(filename).toBe('complete-investigation.microbetrace');
    expect(JSON.parse(await blob.text())).toEqual({ session: { data: {} } });
    expect(component.buildSessionStash).toHaveBeenCalledTimes(1);
  });

  it('writes only style settings when the style format is selected', async () => {
    component.selectedSaveFileType = 'style';
    await component.DisplayStashDialog('Save');
    const [blob, filename] = component.saveGeneratedFile.calls.mostRecent().args;
    expect(filename).toBe('complete-investigation.style');
    expect(JSON.parse(await blob.text())).toEqual(component.commonService.session.style);
    expect(component.buildSessionStash).not.toHaveBeenCalled();
  });
});
