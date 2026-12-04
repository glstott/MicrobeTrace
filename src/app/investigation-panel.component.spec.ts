import { ReportCheckboxPickerComponent } from './report-checkbox-picker.component';
import { ReportTextLanguageComponent } from './report-text-language.component';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MultiSelectModule } from 'primeng/multiselect';
import { InvestigationPanelComponent } from './investigation-panel.component';
import { CommonService } from './contactTraceCommonServices/common.service';
import { InvestigationSessionService } from './contactTraceCommonServices/investigation-session.service';
import { InvestigationCalculationService } from './contactTraceCommonServices/investigation-calculation.service';
import { InvestigationFigureService } from './contactTraceCommonServices/investigation-figure.service';
import { createInvestigationWorkspace } from './contactTraceCommonServices/investigation-state';

describe('Investigation text editing', () => {
  let fixture: ComponentFixture<InvestigationPanelComponent>;
  let common: any;
  beforeEach(async () => {
    const investigation = createInvestigationWorkspace();
    investigation.cohorts = [{ id: 'review', name: 'Saved cohort', nodeIds: ['A'] }];
    investigation.annotations = [{ id: 'note', target: { type: 'investigation' }, text: 'Saved note',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }];
    const snapshots = new InvestigationSessionService();
    common = { session: { investigation, data: { nodes: [{ _id: 'A', seq: 'ACGT', selected: true, visible: true }], links: [] },
      style: { widgets: { 'link-threshold': 3 } }, state: {}, files: [], meta: {}, network: {} },
      investigationSessions: snapshots, investigationCalculations: new InvestigationCalculationService(snapshots) };
    await TestBed.configureTestingModule({ imports: [ReportTextLanguageComponent, ReportCheckboxPickerComponent, DatePipe, FormsModule, MultiSelectModule, NoopAnimationsModule], declarations: [InvestigationPanelComponent],
      providers: [{ provide: CommonService, useValue: common }] }).compileComponents();
    fixture = TestBed.createComponent(InvestigationPanelComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });
  afterEach(() => fixture?.destroy());
  it('runs named cohorts independently and exposes labelled comparisons without changing the combined selection', async () => {
    const panel = fixture.componentInstance, state = common.session.investigation;
    common.visuals = {};
    common.session.data.nodes.push({ _id: 'B', seq: 'ACGT', visible: false });
    state.cohorts.push({ id: 'second', name: 'Second cohort', nodeIds: ['A', 'B'] });
    state.scopes['network-statistics'] = 'cohort'; state.selectedCohortIds = ['review', 'second'];
    common.computeInvestigationStatistics = () => common.investigationCalculations.run(common.session, 'network-statistics',
      async input => ({ summary: { nodeCount: input.nodes.length, linkCount: input.links.length } }));
    panel.setToolsOpen(true); panel.setCalculationsOpen(true);
    panel.setCalculationCohort('network-statistics', 'review'); fixture.detectChanges();
    expect(panel.previews['network-statistics']).toContain('1 eligible nodes');
    await panel.run('network-statistics');
    panel.setCalculationCohort('network-statistics', 'second'); fixture.detectChanges();
    expect(panel.savedResult('network-statistics')).toBeUndefined();
    expect(panel.previews['network-statistics']).toContain('2 eligible nodes');
    await panel.run('network-statistics'); fixture.detectChanges();
    expect(state.selectedCohortIds).toEqual(['review', 'second']);
    expect(state.cohortResults.map(run => run.nodeIds)).toEqual([['A'], ['A', 'B']]);
    expect(panel.summary.completed).toBe(2);
    const table = fixture.nativeElement.querySelector('[data-testid="investigation-cohort-comparison"] table');
    expect(table.querySelectorAll('thead th').length).toBe(3);
    expect(table.textContent).toContain('Saved cohort'); expect(table.textContent).toContain('Second cohort');
    const picker = fixture.nativeElement.querySelector('#calculation-cohort-network-statistics');
    expect(fixture.nativeElement.querySelector('label[for="'+picker.id+'"]').textContent).toContain('Network statistics');
    panel.setCalculationCohort('network-statistics', 'review');
    expect(panel.savedResult('network-statistics').nodeIds).toEqual(['A']);
    expect(state.cohortResults.every(run => run.status === 'completed')).toBeTrue();
  });
  it('removes deleted cohort targets, retains stale results and restores the target on Undo', async () => {
    const panel = fixture.componentInstance, state = common.session.investigation;
    state.scopes.consensus = 'cohort'; panel.setCalculationCohort('consensus', 'review');
    await common.investigationCalculations.run(common.session, 'consensus', async () => ({ value: 'ACGT' }), undefined, { sequence: true });
    panel.deleteCohort('review');
    expect(state.calculationCohorts.consensus).toBeUndefined();
    expect(state.cohortResults[0].status).toBe('stale');
    expect(panel.cohortComparisons.consensus.cohorts[0].label).toContain('deleted cohort');
    const snapshot = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    await common.investigationSessions.prepare(snapshot);
    panel.undoLastChange();
    expect(state.calculationCohorts.consensus).toBe('review');
    expect(state.cohortResults[0].output).toEqual({ value: 'ACGT' });
  });
  it('distinguishes same-target note actions and restores deletion or cohort membership without losing selections',()=>{
    const panel=fixture.componentInstance, workspace=common.session.investigation;
    workspace.annotations.push({...workspace.annotations[0],id:'another'});panel.changed(false,false);fixture.detectChanges();
    const labels=Array.from(fixture.nativeElement.querySelectorAll('[data-testid="edit-investigation-note"]')).map((el:HTMLElement)=>el.getAttribute('aria-label'));
    expect(new Set(labels).size).toBe(2);
    const note=workspace.annotations[0];panel.deleteNote(note.id);expect(workspace.annotations.length).toBe(1);panel.undoLastChange();expect(workspace.annotations[0]).toBe(note);
    workspace.selectedCohortIds=['review'];panel.deleteCohort('review');expect(workspace.cohorts.length).toBe(0);panel.undoLastChange();expect(workspace.cohorts[0].nodeIds).toEqual(['A']);expect(workspace.selectedCohortIds).toEqual(['review']);
    const original=workspace.cohorts[0].nodeIds;common.session.data.nodes.push({_id:'B',selected:true});panel.replaceMembership(workspace.cohorts[0]);panel.undoLastChange();expect(workspace.cohorts[0].nodeIds).toBe(original);
  });

  it('keeps report context optional under collapsed tools, saves as typed, and leaves completed calculations unchanged', async () => {
    await common.investigationCalculations.run(common.session, 'network-statistics', async () => ({ value: 'completed output' }));
    const previous = JSON.stringify(common.session.investigation.calculations);
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    const details = fixture.nativeElement.querySelector('[data-testid="investigation-report-details"]') as HTMLDetailsElement;
    expect(details.closest('[data-testid="investigation-tools"]')).not.toBeNull();
    expect(details.open).toBeFalse();
    const title = fixture.nativeElement.querySelector('[data-testid="investigation-report-title"]') as HTMLInputElement;
    const summary = fixture.nativeElement.querySelector('[data-testid="investigation-report-summary"]') as HTMLTextAreaElement;
    title.value = 'Ward 1 investigation'; title.dispatchEvent(new Event('input'));
    summary.value = 'Question\n\nFindings and limitations'; summary.dispatchEvent(new Event('input'));
    fixture.detectChanges(); await fixture.whenStable();
    expect(common.session.investigation.report).toEqual({ title: title.value, summary: summary.value });
    expect(JSON.stringify(common.session.investigation.calculations)).toBe(previous);
    expect(resolve).not.toHaveBeenCalled();
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(saved.provenance.investigation.report.summary).toBe(summary.value);
  });

  it('disables report edits while saving, clears both fields back to defaults, and never carries text to a replacement session', async () => {
    const panel = fixture.componentInstance;
    panel.setReportText('title', 'Draft title'); panel.setReportText('summary', 'Draft summary');
    fixture.componentRef.setInput('saving', true); fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-report-title"]').disabled).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-report-summary"]').disabled).toBeTrue();
    panel.setReportText('title', 'Ignored'); expect(common.session.investigation.report.title).toBe('Draft title');
    fixture.componentRef.setInput('saving', false); fixture.detectChanges(); await fixture.whenStable();
    panel.setReportText('title', ''); panel.setReportText('summary', '');
    expect(common.session.investigation.report).toBeUndefined();
    panel.setReportText('title', 'Old investigation');
    common.session = { ...common.session, investigation: createInvestigationWorkspace() };
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-report-title"]').value).toBe('');
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-report-summary"]').value).toBe('');
  });

  it('shows named cohort choices and deduplicates overlapping hidden members without changing node selection or scopes', () => {
    common.session.data.nodes.push({ _id: 'B', visible: false, selected: false }, { _id: 'C', visible: true, selected: true }, { _id: 'D', visible: false, selected: false });
    common.session.investigation.cohorts = [{ id: 'left', name: 'Northern review', nodeIds: ['A', 'B', 'C'] }, { id: 'right', name: 'Southern review', nodeIds: ['B', 'C', 'D'] }];
    common.session.investigation.scopes = { consensus: 'full', 'network-statistics': 'visible' };
    fixture.componentInstance.changed();
    const selection = common.session.data.nodes.map(node => node.selected), scopes = JSON.stringify(common.session.investigation.scopes);
    const panel = fixture.componentInstance;
    expect(panel.cohortOptions.map(item => item.label)).toEqual(['Northern review (3 members)', 'Southern review (3 members)']);
    panel.setSelectedCohorts(['left', 'right', 'left']); fixture.detectChanges();
    expect(common.session.investigation.selectedCohortIds).toEqual(['left', 'right']);
    expect(panel.selectedCohortNodeCount).toBe(4);
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-cohort-selection-summary"]').textContent).toContain('2 cohorts selected · 4 unique nodes');
    expect(common.session.data.nodes.map(node => node.selected)).toEqual(selection);
    expect(JSON.stringify(common.session.investigation.scopes)).toBe(scopes);
    panel.toggleCohort('right', false); fixture.detectChanges();
    expect(common.session.investigation.selectedCohortIds).toEqual(['left']);
    expect(panel.selectedCohortNodeCount).toBe(3);
    panel.setSelectedCohorts(null); fixture.detectChanges();
    expect(common.session.investigation.selectedCohortIds).toEqual([]);
    expect(panel.selectedCohortNodeCount).toBe(0);
  });

  it('refreshes picker labels and membership counts after cohort edits, deletion, and investigation replacement', async () => {
    const panel = fixture.componentInstance;
    panel.setSelectedCohorts(['review']);
    const cohort = common.session.investigation.cohorts[0];
    panel.cohortNameDrafts.set(cohort, 'Updated review'); panel.renameCohort(cohort);
    expect(panel.cohortOptions[0].label).toBe('Updated review (1 member)');
    panel.deleteCohort('review');
    expect(panel.cohortOptions).toEqual([]); expect(panel.selectedCohortNodeCount).toBe(0);
    common.session = { ...common.session, investigation: createInvestigationWorkspace() };
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    panel.setSelectedCohorts(['review']);
    expect(common.session.investigation.selectedCohortIds).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('create one under Edit cohorts');
  });

  it('preserves a previous cohort result when picker changes make its recorded inputs stale', async () => {
    const panel = fixture.componentInstance;
    common.session.data.nodes.push({ _id: 'B', visible: false, selected: false });
    common.session.investigation.cohorts.push({ id: 'other', name: 'Other population', nodeIds: ['B'] });
    common.session.investigation.scopes['network-statistics'] = 'cohort';
    panel.setSelectedCohorts(['review']);
    const execute = jasmine.createSpy('execute').and.resolveTo({ value: 'original completed output' });
    await common.investigationCalculations.run(common.session, 'network-statistics', execute);
    const record = common.session.investigation.calculations['network-statistics'];
    const before = JSON.stringify(record.output), id = record.id;
    panel.setSelectedCohorts(['other']);
    expect(common.session.investigation.calculations['network-statistics'].id).toBe(id);
    expect(common.session.investigation.calculations['network-statistics'].status).toBe('stale');
    expect(JSON.stringify(common.session.investigation.calculations['network-statistics'].output)).toBe(before);
    expect(execute).toHaveBeenCalledTimes(1);
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(saved.investigation.selectedCohortIds).toEqual(['other']);
  });

  it('offers a complete save and PDF download with all optional controls collapsed', () => {
    const tools = fixture.nativeElement.querySelector('[data-testid="investigation-tools"]') as HTMLDetailsElement;
    expect(tools.open).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Save your complete investigation, report, and 0 exported images.');
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-save-details"]').open).toBeFalse();
    const button = fixture.nativeElement.querySelector('[data-testid="investigation-save"]') as HTMLButtonElement;
    expect(button.textContent.trim()).toBe('Download bundle (.zip)');
    for (const control of fixture.nativeElement.querySelectorAll('input[type="checkbox"], .scope-row select')) {
      expect((control as HTMLElement).closest('[data-testid="investigation-tools"]')).toBe(tools);
    }
  });

  it('requests a PDF without changing the investigation and prevents duplicate requests while preparing it', () => {
    const before = JSON.stringify(common.session);
    const download = jasmine.createSpy('download');
    fixture.componentInstance.downloadPdf.subscribe(download);
    const button = fixture.nativeElement.querySelector('[data-testid="investigation-download-pdf"]') as HTMLButtonElement;
    button.click();
    expect(download).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(common.session)).toBe(before);
    fixture.componentRef.setInput('saving', true);
    fixture.componentRef.setInput('pdfSaving', true);
    fixture.detectChanges(); button.click();
    expect(download).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBeTrue();
    expect(button.getAttribute('aria-busy')).toBe('true');
    fixture.componentRef.setInput('saving', false);
    fixture.componentRef.setInput('pdfSaving', false);
    fixture.componentRef.setInput('pdfError', 'PDF could not be prepared. Try again.');
    fixture.detectChanges();
    expect(button.disabled).toBeFalse();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-pdf-error"]').textContent).toContain('Try again');
  });

  it('requests a complete save without opening tools or changing existing investigation state', async () => {
    const before = JSON.stringify(common.session);
    const save = jasmine.createSpy('save');
    fixture.componentInstance.saveInvestigation.subscribe(save);
    fixture.nativeElement.querySelector('[data-testid="investigation-save"]').click();
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(common.session)).toBe(before);
    const captured = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(captured.investigation.cohorts).toEqual(common.session.investigation.cohorts);
    expect(captured.investigation.annotations).toEqual(common.session.investigation.annotations);
    expect(captured.investigation.scopes).toEqual(common.session.investigation.scopes);
  });

  it('summarizes saved results and linked/unlinked notes without requiring tools or blocking saves', async () => {
    await common.investigationCalculations.run(common.session, 'network-statistics', async () => ({ value: 'statistics' }));
    await common.investigationCalculations.run(common.session, 'consensus', async () => 'ACGT', undefined, { sequence: true });
    common.session.investigation.scopes.consensus = 'cohort';
    common.session.investigation.annotations.push({ id: 'unresolved', target: { type: 'node', id: 'missing' }, text: 'Retained note', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
    fixture.componentInstance.changed();
    fixture.detectChanges();
    const summary = fixture.nativeElement.querySelector('[data-testid="investigation-summary"]');
    expect(summary.textContent).toContain('1 completed result · 1 stale result · 1 linked note · 1 unlinked note');
    expect(summary.textContent).toContain('Calculation scope changed.');
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-save-details"]').textContent).toContain('including stale results and unlinked notes');
    expect(summary.closest('[data-testid="investigation-tools"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-save"]').disabled).toBeFalse();
    const captured = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(captured.investigation.calculations.consensus.output).toBe('ACGT');
    expect(captured.provenance.annotationResolution.unresolved).toBeFalse();
  });

  it('disables duplicate save requests while a save is being prepared', () => {
    const save = jasmine.createSpy('save');
    fixture.componentInstance.saveInvestigation.subscribe(save);
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-testid="investigation-save"]') as HTMLButtonElement;
    expect(button.disabled).toBeTrue();
    button.click();
    expect(save).not.toHaveBeenCalled();
  });

  async function addReviewImages() {
    // Prepare valid historical images before attaching them to the rendered fixture.
    const source = { ...common, session: { ...common.session, investigation: { ...common.session.investigation, figures: [], figureEvidence: {} } },
      investigationCalculations: { notifyChanged: () => {} } };
    const images = new InvestigationFigureService(source);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="20"><rect width="32" height="20" fill="blue"/></svg>';
    for (const view of ['2D Network', 'Map', 'Dashboard']) {
      await images.begin(view).record(new Blob([svg], { type: 'image/svg+xml' }), 'same.svg');
    }
    common.session.investigation.figures = source.session.investigation.figures;
    common.session.investigation.figureEvidence = source.session.investigation.figureEvidence;
    fixture.componentInstance.changed(false, false); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    return common.session.investigation.figures;
  }
  function imageCards(): HTMLElement[] { return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="investigation-image"]')); }
  function openImageReview(): void {
    const tools = fixture.nativeElement.querySelector('[data-testid="investigation-tools"]');
    if (!tools.open) {
      tools.querySelector(':scope > summary').click();
      tools.dispatchEvent(new Event('toggle'));
      fixture.detectChanges();
    }
    const review = fixture.nativeElement.querySelector('[data-testid="investigation-image-review"]');
    review.querySelector('summary').click();
    review.dispatchEvent(new Event('toggle'));
    fixture.detectChanges();
  }

  it('keeps image review collapsed until opened and renders thumbnails with export metadata and boundary controls', async () => {
    const images = await addReviewImages();
    const review = fixture.nativeElement.querySelector('[data-testid="investigation-image-review"]');
    const tools = fixture.nativeElement.querySelector('[data-testid="investigation-tools"]');
    expect(review.closest('[data-testid="investigation-tools"]')).toBe(tools);
    expect(tools.open).toBeFalse();
    expect(review.open).toBeFalse();
    expect(review.querySelector('summary').textContent).toContain('Review exported images (3)');
    expect(review.querySelector('img')).toBeNull();
    openImageReview();
    expect(review.open).toBeTrue();
    expect(imageCards().map(card => card.dataset.figureId)).toEqual(images.map(image => image.id));
    const thumbnail = imageCards()[0].querySelector('img');
    expect(thumbnail.getAttribute('src')).toBe(images[0].dataUrl);
    expect(thumbnail.alt).toBe('Image 1: 2D Network. Read the caption for a full description.');
    expect(document.getElementById(thumbnail.getAttribute('aria-describedby')!)!.textContent).toContain('No caption yet');
    expect(review.textContent).toContain('32 × 20 pixels');
    expect(review.textContent).toContain('UTC');
    expect(review.querySelector('time').getAttribute('datetime')).toBe(images[0].exportedAt);
    expect(imageCards()[0].querySelector<HTMLButtonElement>('[data-testid="investigation-image-up"]').disabled).toBeTrue();
    expect(imageCards()[2].querySelector<HTMLButtonElement>('[data-testid="investigation-image-down"]').disabled).toBeTrue();
    expect(tools.open).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-calculation-tools"]').open).toBeFalse();
  });

  it('reorders duplicate filenames by stable image ID without resolving calculations or changing the image bytes', async () => {
    await common.investigationCalculations.run(common.session, 'consensus', async () => 'ACGT');
    const [first, second, third] = await addReviewImages();
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    const previous = JSON.stringify(common.session.investigation.calculations);
    openImageReview();
    imageCards()[1].querySelector<HTMLButtonElement>('[data-testid="investigation-image-up"]').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(imageCards().map(card => card.dataset.figureId)).toEqual([second.id, first.id, third.id]);
    expect(common.session.investigation.figures).toEqual([second, first, third]);
    expect(fixture.componentInstance.status).toContain('position 1 of 3');
    expect(JSON.stringify(common.session.investigation.calculations)).toBe(previous);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('removes reviewed images, preserves shared supporting data, and moves keyboard focus to a remaining control', async () => {
    const [first, second, third] = await addReviewImages();
    const before = JSON.stringify(common.session.data);
    const archive = common.session.investigation.figureEvidence[first.evidenceId];
    openImageReview();
    imageCards()[0].querySelector<HTMLButtonElement>('[data-testid="investigation-image-remove"]').click();
    expect(common.session.investigation.figures).toEqual([second, third]);
    expect(common.session.investigation.figureEvidence[second.evidenceId]).toBe(archive);
    expect(document.activeElement).toBe(imageCards()[0].querySelector('[data-testid="investigation-image-remove"]'));
    imageCards()[1].querySelector<HTMLButtonElement>('[data-testid="investigation-image-remove"]').click();
    imageCards()[0].querySelector<HTMLButtonElement>('[data-testid="investigation-image-remove"]').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(common.session.investigation.figures).toEqual([]);
    expect(common.session.investigation.figureEvidence).toEqual({});
    const summary = fixture.nativeElement.querySelector('[data-testid="investigation-image-review"] summary');
    expect(document.activeElement).toBe(summary);
    expect(summary.textContent).toContain('(0)');
    expect(fixture.nativeElement.textContent).toContain('No exported images yet.');
    expect(JSON.stringify(common.session.data)).toBe(before);
    await expectAsync(common.investigationSessions.capture({ session: common.session, tabs: [] })).toBeResolved();
  });

  it('edits titles and multiline captions immediately by image ID and retains text when images move', async () => {
    const [first, second] = await addReviewImages();
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    const title = 'North region < 3 SNPs';
    const caption = 'Three linked cases.\nLimitations: incomplete sampling <script>text only</script>.';
    const context = JSON.stringify(first.context), data = JSON.stringify(common.session.data);
    openImageReview();
    await fixture.whenStable(); fixture.detectChanges();
    await edit('[data-testid="investigation-image-title"]', title, false);
    await edit('[data-testid="investigation-image-caption"]', caption, false);
    expect(first.title).toBe(title);
    expect(first.caption).toBe(caption);
    expect(second.title).toBeUndefined();
    expect(second.caption).toBeUndefined();
    const thumbnail = imageCards()[0].querySelector('img');
    expect(thumbnail.alt).toContain(title);
    expect(document.getElementById(thumbnail.getAttribute('aria-describedby')!)!.textContent).toBe(caption);
    expect(imageCards()[0].querySelector('script')).toBeNull();
    expect(JSON.stringify(first.context)).toBe(context);
    expect(JSON.stringify(common.session.data)).toBe(data);
    expect(resolve).not.toHaveBeenCalled();
    const captured = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(captured.investigation.figures[0].title).toBe(title);
    expect(captured.investigation.figures[0].caption).toBe(caption);
    imageCards()[0].querySelector<HTMLButtonElement>('[data-testid="investigation-image-down"]').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(imageCards()[1].dataset.figureId).toBe(first.id);
    expect(imageCards()[1].querySelector<HTMLInputElement>('[data-testid="investigation-image-title"]').value).toBe(title);
    expect(imageCards()[1].querySelector<HTMLTextAreaElement>('[data-testid="investigation-image-caption"]').value).toBe(caption);
  });

  it('focuses missing image review, records review from a native checkbox, and resets it after a description edit', async () => {
    const [first] = await addReviewImages();
    first.caption='Three cases with labelled relationships. Essential legend meanings are described.';
    fixture.componentInstance.focusCaptionIssues([{figureId:first.id,filename:first.filename,kind:'review',message:'Review image contrast and its description.'}]);
    await fixture.whenStable();fixture.detectChanges();
    const checkbox=imageCards()[0].querySelector<HTMLInputElement>('[data-testid="investigation-image-reviewed"]');
    expect(document.activeElement).toBe(checkbox);
    expect(checkbox.getAttribute('aria-describedby')).toContain('figure-review-error-'+first.id);
    checkbox.click();await fixture.whenStable();fixture.detectChanges();
    expect(first.accessibilityReview.imageSha256).toBe(first.sha256);
    await edit('[data-testid="investigation-image-caption"]',first.caption+' Changed finding.',false);
    expect(first.accessibilityReview).toBeUndefined();
    expect(checkbox.checked).toBeFalse();
  });

  it('prevents image edits during save and resets review when another investigation opens', async () => {
    const images = await addReviewImages();
    openImageReview();
    fixture.componentRef.setInput('saving', true); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    const before = JSON.stringify(common.session.investigation);
    for (const control of fixture.nativeElement.querySelectorAll('[data-testid="investigation-image"] :is(button, input, textarea)')) expect(control.disabled).toBeTrue();
    fixture.componentInstance.moveImage(images[1].id, -1);
    fixture.componentInstance.removeImage(images[1].id);
    fixture.componentInstance.setImageText(images[1].id, 'title', 'Must not be saved');
    fixture.componentInstance.setImageText(images[1].id, 'caption', 'Must not be saved');
    expect(JSON.stringify(common.session.investigation)).toBe(before);
    common.session = { ...common.session, investigation: createInvestigationWorkspace() };
    fixture.componentInstance.changed(false, false);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.imagesOpen).toBeFalse();
    expect(imageCards().length).toBe(0);
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-image-review"] summary').textContent).toContain('(0)');
    expect(images.length).toBe(3);
  });

  function reviewNotes() {
    return Array.from(fixture.nativeElement.querySelectorAll('#investigation-note-review textarea')) as HTMLTextAreaElement[];
  }
  function addReviewNote(id: string, type: 'investigation' | 'node' | 'edge' | 'cohort', targetId?: string, text = id) {
    common.session.investigation.annotations.push({ id, target: { type, ...(targetId ? { id: targetId } : {}) }, text,
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
  }

  it('opens the requested note group from the summary, clears old searches, and leaves saved membership intact', async () => {
    addReviewNote('orphan', 'cohort', 'removed-review', 'Retained methods');
    fixture.componentInstance.changed(false, false);
    fixture.componentInstance.setNoteSearch('previous search');
    fixture.detectChanges();
    const before = JSON.stringify(common.session);
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    fixture.nativeElement.querySelector('[data-testid="investigation-unlinked-notes"]').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-tools"]').open).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-note-tools"]').open).toBeTrue();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[aria-label="Search notes"]'));
    expect(fixture.componentInstance.noteSearch).toBe('');
    expect(fixture.componentInstance.noteFilter).toBe('unlinked');
    expect(reviewNotes().map(input => input.value)).toEqual(['Retained methods']);
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-note-count"]').textContent).toContain('Showing 1 of 2 notes');
    fixture.nativeElement.querySelector('[data-testid="investigation-linked-notes"]').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(reviewNotes().map(input => input.value)).toEqual(['Saved note']);
    expect(resolve).not.toHaveBeenCalled();
    expect(JSON.stringify(common.session)).toBe(before);
    const captured = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(captured.investigation.annotations).toEqual(common.session.investigation.annotations);
    expect('noteFilter' in captured.investigation).toBeFalse();
    expect('noteSearch' in captured.investigation).toBeFalse();
  });

  it('searches text, stable IDs, hidden target names, relationship endpoints and cohort names with combined filters', async () => {
    common.session.data.nodes[0].name = 'Case Alpha';
    common.session.data.nodes.push({ _id: 'B', name: 'Case Beta', visible: false });
    common.session.data.links.push({ id: 'edge-AB', source: 'A', target: 'B', name: 'Field contact' });
    addReviewNote('hidden-note', 'node', 'B', 'Follow up next week');
    addReviewNote('edge-note', 'edge', 'edge-AB', 'Relationship methods');
    addReviewNote('cohort-note', 'cohort', 'review', 'Review methods');
    addReviewNote('orphan-note', 'node', 'missing-node', 'Retained methods');
    const panel = fixture.componentInstance;
    panel.changed(false, false); panel.showNotes('linked');
    const search = async (query: string, ids: string[]) => {
      await edit('[aria-label="Search notes"]', query, false);
      expect(reviewNotes().map(input => input.getAttribute('data-note-id'))).toEqual(ids);
    };
    await search('  FOLLOW UP  ', ['hidden-note']);
    await search('case beta', ['hidden-note', 'edge-note']);
    await search('edge-AB', ['edge-note']);
    await search('field contact', ['edge-note']);
    await search('saved cohort', ['cohort-note']);
    await search('orphan-note', []);
    expect(fixture.nativeElement.textContent).toContain('No notes match these filters.');
    const filter = fixture.nativeElement.querySelector('[aria-label="Show notes"]') as HTMLSelectElement;
    filter.value = 'unlinked'; filter.dispatchEvent(new Event('change'));
    await fixture.whenStable(); fixture.detectChanges();
    expect(reviewNotes().map(input => input.value)).toEqual(['Retained methods']);
    fixture.nativeElement.querySelector('#investigation-note-review button').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(filter.value).toBe('all');
    expect(reviewNotes().length).toBe(5);
    expect(fixture.nativeElement.querySelector('[aria-label="Search notes"]').value).toBe('');
  });

  it('updates filtered membership after adding, editing, deleting notes or removing a cohort without changing other notes', async () => {
    addReviewNote('cohort-note', 'cohort', 'review', 'Cohort methods');
    const panel = fixture.componentInstance;
    panel.changed(false, false); panel.showNotes('unlinked');
    expect(panel.filteredNotes.length).toBe(0);
    panel.deleteCohort('review'); fixture.detectChanges(); await fixture.whenStable();
    expect(reviewNotes().map(input => input.value)).toEqual(['Cohort methods']);
    panel.setNoteSearch('cohort methods');
    const note = common.session.investigation.annotations[1];
    panel.noteDrafts.set(note, 'Revised methods'); panel.updateNote(note);
    fixture.detectChanges(); await fixture.whenStable(); expect(reviewNotes().length).toBe(0);
    panel.clearNoteFilters(); panel.setNoteSearch('revised');
    fixture.detectChanges(); await fixture.whenStable(); expect(reviewNotes().map(input => input.value)).toEqual(['Revised methods']);
    panel.deleteNote('cohort-note'); fixture.detectChanges(); await fixture.whenStable();
    expect(reviewNotes().length).toBe(0);
    panel.noteText = 'Revised investigation methods'; panel.addNote(); fixture.detectChanges(); await fixture.whenStable();
    expect(reviewNotes().map(input => input.value)).toEqual(['Revised investigation methods']);
    expect(common.session.investigation.annotations[0].text).toBe('Saved note');
    expect(panel.summary.linkedNotes).toBe(2);
    expect(panel.summary.unlinkedNotes).toBe(0);
  });

  it('clears note filters when another investigation opens and explains empty groups', async () => {
    const panel = fixture.componentInstance;
    panel.showNotes('unlinked'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No notes match these filters.');
    panel.setNoteSearch('missing');
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    common.session = (await common.investigationSessions.prepare(saved)).session;
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(panel.noteFilter).toBe('all'); expect(panel.noteSearch).toBe('');
    expect(reviewNotes().map(input => input.value)).toEqual(['Saved note']);
    panel.deleteNote('note'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No notes saved yet.');
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-note-count"]').textContent).toContain('Showing 0 of 0 notes');
  });

  async function edit(selector: string, value: string, commit = true) {
    const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    if (commit) input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    return input;
  }

  it('keeps an empty cohort-name draft from invalidating file or local-link snapshots', async () => {
    const input = await edit('[data-testid="cohort-name"]', '   ');
    expect(common.session.investigation.cohorts[0].name).toBe('Saved cohort');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('previous cohort name will be saved');
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    const restored = await common.investigationSessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(restored.session.investigation.cohorts[0].name).toBe('Saved cohort');
    await edit('[data-testid="cohort-name"]', '  Revised cohort  ');
    expect(common.session.investigation.cohorts[0].name).toBe('Revised cohort');
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });
  it('keeps empty note drafts out of saved state and changes timestamps only on valid edits', async () => {
    const input = await edit('[data-note-id="note"]', '');
    const note = common.session.investigation.annotations[0];
    expect(note.text).toBe('Saved note');
    expect(note.updatedAt).toBe('2026-01-01T00:00:00Z');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(saved.investigation.annotations[0].text).toBe('Saved note');
    await edit('[data-note-id="note"]', 'Revised note');
    expect(note.text).toBe('Revised note');
    expect(Date.parse(note.updatedAt)).toBeGreaterThan(Date.parse('2026-01-01T00:00:00Z'));
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });
  it('does not persist uncommitted edits or reuse their drafts in another investigation', async () => {
    await edit('[data-testid="cohort-name"]', 'Uncommitted name', false);
    await edit('[data-note-id="note"]', 'Uncommitted note', false);
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(saved.investigation.cohorts[0].name).toBe('Saved cohort');
    expect(saved.investigation.annotations[0].text).toBe('Saved note');
    common.session = (await common.investigationSessions.prepare(saved)).session;
    expect(fixture.componentInstance.workspace).toBe(common.session.investigation);
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="cohort-name"]').value).toBe('Saved cohort');
    expect(fixture.nativeElement.querySelector('[data-note-id="note"]').value).toBe('Saved note');
  });

  it('offers names and distinct stable IDs for duplicate names, including hidden targets', async () => {
    common.session.style.widgets['node-label-variable'] = '_id';
    common.session.data.nodes[0].name = 'Alex';
    common.session.data.nodes.push({ _id: 'B', name: 'Alex', visible: false, selected: false });
    const panel = fixture.componentInstance;
    panel.setNoteTargetType('node');
    expect(panel.noteTargetOptions).toEqual([{ id: 'A', label: 'Alex [A]' }, { id: 'B', label: 'Alex [B] (hidden)' }]);
    panel.noteTargetIds = ['B']; panel.noteText = 'Review hidden case.';
    panel.addNote();
    expect(panel.summary.linkedNotes).toBe(2);
    expect(panel.summary.unlinkedNotes).toBe(0);
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    const restored = await common.investigationSessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(restored.session.investigation.annotations.slice(-1)[0].target).toEqual({ type: 'node', id: 'B' });
    common.session.data.nodes[1].name = 'Renamed case'; panel.changed();
    expect(panel.noteTargetOptions[1].label).toBe('Renamed case [B] (hidden)');
    expect(common.session.investigation.annotations.slice(-1)[0].target.id).toBe('B');
  });

  it('copies a node selection once and saves one note per target without changing selection', () => {
    common.session.data.nodes.push({ _id: 'B', name: 'Hidden case', visible: false, selected: true });
    const panel = fixture.componentInstance, before = JSON.stringify(common.session.data.nodes);
    panel.useNoteSelection('node');
    expect(panel.noteTargetIds).toEqual(['A', 'B']);
    expect(JSON.stringify(common.session.data.nodes)).toBe(before);
    common.session.data.nodes.forEach(node => node.selected = false);
    common.session.data.nodes[0].visible = false;
    panel.noteTargetIds.push('A'); panel.noteText = 'Selection at note creation'; panel.addNote();
    const notes = common.session.investigation.annotations.slice(1);
    expect(notes.map(note => note.target)).toEqual([{ type: 'node', id: 'A' }, { type: 'node', id: 'B' }]);
    expect(new Set(notes.map(note => note.id)).size).toBe(2);
    expect(notes.every(note => note.text === 'Selection at note creation')).toBeTrue();
    expect(panel.status).toContain('2 notes saved');
  });

  it('chooses relationships by endpoint names and deduplicates real edge selections across views', () => {
    common.session.data.nodes[0].name = 'First case';
    common.session.data.nodes.push({ _id: 'B', name: 'Second case' });
    common.session.data.links = [{ id: 'AB', source: { _id: 'A' }, target: 'B', visible: false, origin: ['Contacts'] }];
    common.visuals = { twoD: { getSelectedInvestigationEdgeIds: () => ['AB', 'AB', 'stale-edge'] },
      waterfall: { getSelectedInvestigationEdgeIds: () => ['AB'] } };
    const panel = fixture.componentInstance; panel.useNoteSelection('edge');
    expect(panel.noteTargetIds).toEqual(['AB']);
    expect(panel.noteTargetOptions[0].label).toBe('First case — Second case [AB] (hidden)');
    panel.noteText = 'Review this relationship'; panel.addNote();
    expect(common.session.investigation.annotations.slice(-1)[0].target).toEqual({ type: 'edge', id: 'AB' });
  });

  it('rejects missing targets atomically and retains the text for correction', () => {
    const panel = fixture.componentInstance; panel.setNoteTargetType('node');
    panel.noteTargetIds = ['A', 'removed']; panel.noteText = 'Do not partially save this note';
    const before = JSON.stringify(common.session.investigation.annotations); panel.addNote();
    expect(JSON.stringify(common.session.investigation.annotations)).toBe(before);
    expect(panel.noteText).toBe('Do not partially save this note');
    expect(panel.error).toContain('no notes were saved');
    panel.noteTargetIds = []; panel.addNote();
    expect(panel.error).toContain('Choose at least one target');
    expect(JSON.stringify(common.session.investigation.annotations)).toBe(before);
  });

  it('resets targets when changing target type and never falls back to the investigation', () => {
    const panel = fixture.componentInstance; panel.setNoteTargetType('node');
    panel.noteTargetIds = ['A']; panel.noteText = 'Keep text when changing type';
    panel.setNoteTargetType('cohort');
    expect(panel.noteTargetIds).toEqual([]);
    expect(panel.noteText).toBe('Keep text when changing type');
    panel.addNote(); expect(common.session.investigation.annotations.length).toBe(1);
    panel.useNoteSelection('edge'); expect(panel.error).toContain('Select at least one edge');
  });

  it('keeps a named cohort note attached by ID and retains it when its cohort disappears', async () => {
    const panel = fixture.componentInstance; panel.setNoteTargetType('cohort');
    expect(panel.noteTargetOptions).toEqual([{ id: 'review', label: 'Saved cohort [review]' }]);
    panel.noteTargetIds = ['review']; common.session.investigation.cohorts[0].name = 'Renamed cohort';
    panel.noteText = 'Cohort methods'; panel.addNote();
    const note = common.session.investigation.annotations.slice(-1)[0];
    expect(note.target).toEqual({ type: 'cohort', id: 'review' });
    panel.deleteCohort('review'); expect(panel.resolved(note)).toBeFalse();
    expect(panel.summary.unlinkedNotes).toBe(1);
    expect(panel.summary.linkedNotes).toBe(1);
    const saved = await common.investigationSessions.capture({ session: common.session, tabs: [] });
    expect(saved.provenance.annotationResolution[note.id]).toBeFalse();
  });

  it('discards target drafts when another investigation opens, even before the next refresh', async () => {
    const panel = fixture.componentInstance; panel.setNoteTargetType('node');
    panel.noteTargetIds = ['A']; panel.noteText = 'Draft belongs to previous investigation';
    common.session = (await common.investigationSessions.prepare(await common.investigationSessions.capture({ session: common.session, tabs: [] }))).session;
    panel.addNote(); expect(common.session.investigation.annotations.length).toBe(1);
    expect(panel.noteTargetIds).toEqual([]); expect(panel.noteText).toBe('');
    expect(panel.error).toContain('investigation changed');
  });

  it('renders a selected target name as plain text without active markup', async () => {
    const panel = fixture.componentInstance; common.session.data.nodes[0].name = '<img src=x onerror=alert(1)>';
    panel.setNoteTargetType('node'); panel.noteTargetIds = ['A'];
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const picker = fixture.nativeElement.querySelector('[data-testid="note-target-picker"]');
    picker.querySelector('button').click(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(picker.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(picker.querySelector('img')).toBeNull();
  });

  it('defers previews until both tool sections open and performs no repeated idle resolutions', fakeAsync(() => {
    const panel = fixture.componentInstance;
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    tick(6000);
    expect(resolve).not.toHaveBeenCalled();
    panel.setToolsOpen(true);
    expect(resolve).not.toHaveBeenCalled();
    panel.setCalculationsOpen(true);
    expect(Object.keys(panel.previews).length).toBe(panel.operations.length);
    expect(resolve).toHaveBeenCalledTimes(panel.operations.length);
    tick(6000);
    expect(resolve).toHaveBeenCalledTimes(panel.operations.length);
    panel.setToolsOpen(false);
    common.session.data.nodes.push({ _id: 'B', seq: 'AAAA', visible: true });
    common.investigationCalculations.notifyChanged(common.session);
    tick(0);
    expect(resolve).toHaveBeenCalledTimes(panel.operations.length);
    panel.setToolsOpen(true);
    expect(panel.previews.consensus).toContain('2 eligible sequences');
    expect(resolve).toHaveBeenCalledTimes(2 * panel.operations.length);
  }));

  it('coalesces graph changes while leaving unrelated presentation and outcome notifications cheap', fakeAsync(() => {
    const panel = fixture.componentInstance;
    panel.setToolsOpen(true); panel.setCalculationsOpen(true);
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    for (let i = 0; i < 5; i++) common.investigationCalculations.notifyChanged(common.session);
    tick(0);
    expect(resolve).toHaveBeenCalledTimes(panel.operations.length);
    common.investigationCalculations.notifyChanged(common.session, 'outcome');
    common.investigationCalculations.notifyChanged(common.session, 'presentation');
    tick(0);
    expect(resolve).toHaveBeenCalledTimes(panel.operations.length);
    common.session.data.nodes.push({ _id: 'B', seq: 'AAAA', visible: true });
    common.investigationCalculations.notifyChanged(common.session);
    panel.noteText = 'Note committed while graph refresh is queued';
    panel.addNote();
    tick(0);
    expect(panel.previews.consensus).toContain('2 eligible sequences');
    expect(resolve).toHaveBeenCalledTimes(2 * panel.operations.length);
  }));

  it('updates stale status and selection shortcuts while previews remain collapsed', async () => {
    await common.investigationCalculations.run(common.session, 'network-statistics', async () => 'statistics');
    await fixture.whenStable();
    const panel = fixture.componentInstance;
    common.session.data.nodes[0].selected = false;
    $(document).trigger('node-selected');
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(panel.noteSelection.nodes).toBe(0);
    expect(panel.summary.stale).toBe(1);
    expect(panel.previews).toEqual({});
    expect(common.session.investigation.calculations['network-statistics'].staleReasons).toContain('Selected nodes changed.');
  });

  it('refreshes when analytical settings change outside the panel and stops after destruction', async () => {
    await common.investigationCalculations.run(common.session, 'network-statistics', async () => 'statistics');
    await fixture.whenStable();
    common.session.style.widgets['link-threshold'] = 2;
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.componentInstance.summary.stale).toBe(1);
    fixture.destroy();
    const resolve = spyOn(common.investigationCalculations, 'resolve').and.callThrough();
    common.investigationCalculations.notifyChanged(common.session);
    $(document).trigger('node-selected');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(resolve).not.toHaveBeenCalled();
  });

  it('explains a skipped run and retains the earlier completed result', async () => {
    const calculations = common.investigationCalculations;
    await calculations.run(common.session, 'pairwise-distances', async () => ({ value: 'previous distances' }), undefined, { sequence: true });
    const original = common.session.investigation.calculations['pairwise-distances'];
    common.computeLinks = () => calculations.run(common.session, 'pairwise-distances',
      async () => ({ skipped: { message: 'The sequence pair count exceeds the browser limit.' } }), undefined, { sequence: true });
    common.updateNetworkVisuals = jasmine.createSpy('update network');
    await fixture.componentInstance.run('pairwise-distances');
    fixture.detectChanges();
    expect(fixture.componentInstance.status).toContain('Calculation skipped.');
    expect(fixture.componentInstance.status).toContain('exceeds the browser limit');
    expect(fixture.componentInstance.status).toContain('Previous completed result retained.');
    expect(fixture.componentInstance.status).not.toContain('Calculation finished.');
    expect(fixture.componentInstance.error).toBe('');
    expect(fixture.nativeElement.querySelector('[data-testid="investigation-run-outcome"]').textContent).toContain('Last attempt skipped: The sequence pair count exceeds the browser limit.');
    expect(common.session.investigation.calculations['pairwise-distances']).toBe(original);
    expect(common.updateNetworkVisuals).not.toHaveBeenCalled();
  });

  it('reports cancellation without applying a late consensus result or overwriting a replacement session', async () => {
    const original = common.session;
    let release: (value: string) => void;
    common.computeConsensus = () => common.investigationCalculations.run(original, 'consensus',
      () => new Promise<string>(resolve => release = resolve), undefined, { sequence: true }, () => common.session);
    const pending = fixture.componentInstance.run('consensus');
    common.session = { ...original, data: { ...original.data, consensus: 'replacement consensus' }, investigation: createInvestigationWorkspace() };
    fixture.detectChanges();
    release('old consensus'); await pending; await fixture.whenStable();
    expect(common.session.data.consensus).toBe('replacement consensus');
    expect(fixture.componentInstance.status).toBe('');
    expect(fixture.componentInstance.error).toBe('');
    expect(fixture.componentInstance.running).toBeNull();
  });

  it('reports an input-change cancellation while retaining the previous result', async () => {
    const calculations = common.investigationCalculations, session = common.session;
    await calculations.run(session, 'consensus', async () => 'previous consensus', undefined, { sequence: true });
    const previous = session.investigation.calculations.consensus;
    let release: (value: string) => void;
    common.computeConsensus = () => calculations.run(session, 'consensus',
      () => new Promise<string>(resolve => release = resolve), undefined, { sequence: true });
    const pending = fixture.componentInstance.run('consensus');
    session.data.nodes[0].seq = 'TTTT';
    release('discard this result'); await pending;
    expect(fixture.componentInstance.status).toContain('Calculation cancelled');
    expect(fixture.componentInstance.error).toBe('');
    expect(session.investigation.calculations.consensus).toBe(previous);
    expect(session.data.consensus).toBeUndefined();
  });

  it('identifies reuse of a completed tree without claiming a replacement calculation', async () => {
    const calculations = common.investigationCalculations, session = common.session;
    session.data.nodes.push({ _id: 'B', seq: 'AAAA', visible: true });
    await calculations.run(session, 'tree', async () => ({ value: '(A:1,B:1);' }), undefined, { unpruned: true });
    const previous = session.investigation.calculations.tree;
    common.visuals = {};
    common.computeTree = jasmine.createSpy('tree cache').and.resolveTo(previous.output.value);
    await fixture.componentInstance.run('tree');
    expect(fixture.componentInstance.status).toContain('Using the previously completed result');
    expect(session.investigation.calculations.tree).toBe(previous);
    expect(session.data.newickString).toBe('(A:1,B:1);');
  });
});
