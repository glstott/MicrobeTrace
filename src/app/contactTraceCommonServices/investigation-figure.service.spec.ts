import { InvestigationFigureService } from './investigation-figure.service';
import { InvestigationSessionService } from './investigation-session.service';
import { InvestigationCalculationService } from './investigation-calculation.service';
import { createInvestigationWorkspace, investigationChecksum, investigationCopy, investigationFigureBytes, investigationFigurePath, investigationFigureSummary } from './investigation-state';

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="20"><rect width="32" height="20" fill="blue"/></svg>';
describe('Exported investigation figures', () => {
  let common: any, images: InvestigationFigureService, sessions: InvestigationSessionService;
  beforeEach(() => {
    sessions = new InvestigationSessionService();
    common = { session: { data: { nodes: [{ _id: 'A', name: 'Original case', visible: true }], links: [] },
      state: {}, style: { widgets: { 'link-threshold': 3 } }, files: [], meta: {}, network: {}, investigation: createInvestigationWorkspace() },
      investigationSessions: sessions, investigationCalculations: { notifyChanged: jasmine.createSpy('notifyChanged') } };
    images = new InvestigationFigureService(common);
  });
  it('keeps saves waiting during view preparation and records the state actually rendered after it settles', async () => {
    let ready: () => void, flushed = false;
    const preparing = images.prepare('Dashboard', {}, () => new Promise<void>(resolve => ready = resolve));
    const saved = images.flush(common.session).then(() => flushed = true);
    await Promise.resolve(); expect(flushed).toBeFalse();
    common.session.data.nodes[0].name = 'Ready for capture'; ready();
    const image = await preparing; expect(flushed).toBeFalse();
    await image.record(new Blob([svg], {type:'image/svg+xml'}), 'settled.svg'); await saved;
    expect(common.session.investigation.figures[0].context.inputChecksum).toBe(await investigationChecksum(common.session.data));
    expect(common.session.investigation.figureEvidence[common.session.investigation.figures[0].evidenceId].data.nodes[0].name).toBe('Ready for capture');
  });
  it('releases a failed or replaced preparation and never attaches it to another investigation', async () => {
    await expectAsync(images.prepare('Dashboard',{},async () => {throw new Error('Not ready');})).toBeRejectedWithError('Not ready');
    await images.flush(common.session);
    let ready: () => void; const old = common.session;
    const preparing = images.prepare('Dashboard',{},() => new Promise<void>(resolve => ready = resolve));
    common.session = { ...old, investigation:createInvestigationWorkspace() }; ready();
    await expectAsync(preparing).toBeRejectedWithError(/investigation changed/); await images.flush(old);
    expect(common.session.investigation.figures).toEqual([]);
  });
  it('keeps the original export options through asynchronous preparation and renderer handoff', async () => {
    let ready: () => void;
    const options = {filename:'original',filetype:'png',scale:2};
    const preparing = images.prepare('Dashboard',options,()=>new Promise<void>(resolve=>ready=resolve));
    options.filename='another export'; options.scale=5; ready();
    const image=await preparing;
    expect(image.options).toEqual({filename:'original',filetype:'png',scale:2});
    expect(Object.isFrozen(image.options)).toBeTrue();
    await image.record(new Blob([svg],{type:'image/svg+xml'}),'original.svg');
    expect(common.session.investigation.figures[0].context.options.scale).toBe(2);
    expect(common.session.investigation.figures[0].context.options.filename).toBe('original');
  });
  for (const [name, change] of Object.entries({
    data: () => common.session.data.nodes[0].name = 'Edited during capture',
    filters: () => common.session.state.excludedNodeIds = ['A'],
    settings: () => common.session.style.widgets['link-threshold'] = 99,
    selection: () => common.session.data.nodes[0].selected = true,
    cohorts: () => common.session.investigation.cohorts.push({ id:'late', name:'Late cohort', nodeIds:['A'] }),
    layers: () => common.session.investigation.edgeLayers.push({ id:'late', source:'Contacts', name:'Contacts', enabled:true }),
    calculations: () => common.session.investigation.calculations['network-statistics'] = { id:'replacement-result', status:'completed', output:{count:1} },
  })) {
    it(`rejects ${name} changes during rendering without downloading or changing retained evidence`, async () => {
      await images.begin('Dashboard').record(new Blob([svg], {type:'image/svg+xml'}), 'previous.svg');
      const previous = investigationCopy(common.session.investigation.figures), evidence = investigationCopy(common.session.investigation.figureEvidence);
      const image = images.beginCapture('Dashboard'), download = jasmine.createSpy('download'); (window as any).__mtTestSaveAs = download;
      try {
        change();
        await expectAsync(image.save(new Blob([svg], {type:'image/svg+xml'}), 'changed.svg')).toBeRejectedWithError(/changed while capturing/);
        await images.flush(common.session);
        expect(download).not.toHaveBeenCalled();
        expect(common.session.investigation.figures).toEqual(previous);
        expect(common.session.investigation.figureEvidence).toEqual(evidence);
      } finally { delete (window as any).__mtTestSaveAs; }
    });
  }
  it('detects camera and rendered-label changes even without a change notification', async () => {
    const root = document.createElement('div'); root.innerHTML = '<svg><text>Original label</text></svg>'; document.body.append(root);
    const camera = { centerX:1, centerY:2, graphUnitsPerPixel:3 };
    common.visuals = { twoD: { rootHtmlElement:root, captureInvestigationState: () => ({camera,nodes:[],viewState:{}}) } };
    try {
      const first = images.beginCapture('Dashboard'); camera.centerX = 9;
      expect(() => first.completeCapture()).toThrowError(/changed while capturing/);
      const second = images.beginCapture('Dashboard'); root.querySelector('text').textContent = 'Updated label';
      await expectAsync(second.record(new Blob([svg], {type:'image/svg+xml'}), 'changed.svg')).toBeRejectedWithError(/changed while capturing/);
      expect(common.session.investigation.figures).toEqual([]); await images.flush(common.session);
    } finally { root.remove(); }
  });
  it('detects notified changes that are reverted before rendering finishes', async () => {
    const changes = new InvestigationCalculationService(sessions); common.investigationCalculations = changes;
    const before = JSON.stringify(common.session), image = images.beginCapture('Dashboard');
    common.session.data.nodes[0].name = 'Temporary value'; changes.notifyChanged(common.session, 'inputs');
    common.session.data.nodes[0].name = 'Original case'; changes.notifyChanged(common.session, 'inputs');
    expect(JSON.stringify(common.session)).toBe(before);
    expect(() => image.completeCapture()).toThrowError(/changed while capturing/); await images.flush(common.session);
  });
  it('allows later edits and result completion once every image source has been captured', async () => {
    const changes = new InvestigationCalculationService(sessions); common.investigationCalculations = changes;
    const image = images.beginCapture('Dashboard'); image.completeCapture();
    common.session.data.nodes[0].name = 'Later edit'; changes.notifyChanged(common.session, 'inputs');
    common.session.investigation.calculations['network-statistics'] = {id:'later-result'}; changes.notifyChanged(common.session, 'inputs');
    await image.record(new Blob([svg], {type:'image/svg+xml'}), 'completed.svg');
    const figure = common.session.investigation.figures[0];
    expect(common.session.investigation.figureEvidence[figure.evidenceId].data.nodes[0].name).toBe('Original case');
    expect(figure.context.calculationIds).toEqual([]);
    expect(common.session.data.nodes[0].name).toBe('Later edit');
    expect(common.session.investigation.calculations['network-statistics'].id).toBe('later-result');
  });
  it('releases a rejected prepared export and retries against the current investigation', async () => {
    const image = await images.prepare('Dashboard',{},async () => {});
    const saveWaiting = images.flush(common.session);
    common.session.data.nodes[0].name = 'New input';
    expect(() => image.completeCapture()).toThrowError(/changed while capturing/); await saveWaiting;
    const retry = await images.prepare('Dashboard',{},async () => {});
    const work = retry.record(new Blob([svg], {type:'image/svg+xml'}),'retry.svg');
    // record() seals the already supplied bytes synchronously, before hashing/decoding.
    common.session.data.nodes[0].name = 'Edited after capture';
    await work; await images.flush(common.session);
    const figure = common.session.investigation.figures[0];
    expect(common.session.investigation.figureEvidence[figure.evidenceId].data.nodes[0].name).toBe('New input');
    expect(common.session.investigation.figures.length).toBe(1);
  });
  it('does not download a sealed image if another investigation opens while its metadata is prepared', async () => {
    const image = images.beginCapture('Map'), download = jasmine.createSpy('download'); (window as any).__mtTestSaveAs = download;
    try {
      const saving = image.save(new Blob([svg], {type:'image/svg+xml'}), 'old.svg');
      common.session = { ...common.session, investigation:createInvestigationWorkspace() }; await saving;
      expect(download).not.toHaveBeenCalled(); expect(common.session.investigation.figures).toEqual([]);
    } finally { delete (window as any).__mtTestSaveAs; }
  });
  it('marks caption-language edits for review, persists passage languages, and rejects invalid saved tags', async () => {
    await images.begin('2D Network').record(new Blob([svg],{type:'image/svg+xml'}),'original.svg');
    const figure=common.session.investigation.figures[0];images.setText(figure.id,'caption','Deux cas reliés par une relation génétique.');images.setReview(figure.id,true);
    expect(images.setCaptionLanguage(figure.id,'fr-ca')).toBeTrue();expect(figure.captionLanguage).toBe('fr-CA');expect(figure.accessibilityReview).toBeUndefined();
    images.setReview(figure.id,true);expect(figure.accessibilityReview.captionLanguage).toBe('fr-CA');
    common.session.investigation.report={summary:'Deux cas.',summaryLanguage:'fr'};
    common.session.investigation.annotations=[{id:'note',text:'Deux cas.',language:'fr',target:{type:'investigation'},createdAt:'2026-11-13T12:00:00Z',updatedAt:'2026-11-13T12:00:00Z'}];
    const saved=await sessions.capture({session:common.session,tabs:[]}), loaded=await sessions.prepare(saved);
    expect(loaded.session.investigation.report.summaryLanguage).toBe('fr');expect(loaded.session.investigation.annotations[0].language).toBe('fr');
    const invalid=investigationCopy(saved);invalid.investigation.figures[0].captionLanguage='bad_tag';
    await expectAsync(sessions.prepare(invalid)).toBeRejectedWithError(/metadata/);
    const altered=investigationCopy(saved);altered.investigation.figures[0].captionLanguage='es';await expectAsync(sessions.prepare(altered)).toBeRejectedWithError(/checksum|match/);
  });
  it('records an export-only warning against an intact captured snapshot and never changes the live investigation',async()=>{
    await images.begin('2D Network').record(new Blob([svg],{type:'image/svg+xml'}),'original.svg');
    const saved=await sessions.capture({session:common.session,tabs:[]}),before=JSON.stringify(saved),live=JSON.stringify(common.session);
    const acknowledged=await sessions.acknowledgeReportWarning(saved);
    expect(acknowledged.investigation.report.accessibilityOverride.reason).toContain('Export anyway');
    expect(acknowledged.provenance.investigation.report).toEqual(acknowledged.investigation.report);
    await expectAsync(sessions.prepare(acknowledged)).toBeResolved();
    expect(JSON.stringify(saved)).toBe(before);expect(JSON.stringify(common.session)).toBe(live);
    const invalid=investigationCopy(saved);invalid.provenance.stateChecksum='a'.repeat(64);
    await expectAsync(sessions.acknowledgeReportWarning(invalid)).toBeRejectedWithError(/checksum/);
  });
  it('downloads a described-image package with unchanged original bytes and escaped offline historical data', async () => {
    await images.begin('2D Network').record(new Blob([svg],{type:'image/svg+xml'}),'North cases — final.svg');
    const figure=common.session.investigation.figures[0];images.setText(figure.id,'caption','<script>plain text</script> describes a blue rectangle; no analytical encodings.');images.setReview(figure.id,true);
    const before=JSON.stringify(common.session),hook=jasmine.createSpy('download');(window as any).__mtTestSaveAs=hook;
    try{
      await images.downloadDescribedImage(figure.id);const zip=await (await import('jszip')).default.loadAsync(hook.calls.mostRecent().args[0]);
      const path = `figures/${figure.id}/North cases — final.svg`;
      expect(await zip.file(path)!.async('string')).toBe(svg);
      expect(JSON.parse(await zip.file('image-record.json')!.async('string')).path).toBe(path);
      const document=new DOMParser().parseFromString(await zip.file('image-description.html')!.async('string'),'text/html');
      expect(document.querySelector('script')).toBeNull();expect(document.querySelector('figcaption')!.textContent).toBe(figure.caption);
      expect(document.querySelector('img')!.src).toBe(figure.dataUrl);expect(zip.file('supporting-record.json')).toBeTruthy();
      expect(JSON.stringify(common.session)).toBe(before);
    }finally{delete (window as any).__mtTestSaveAs;}
  });
  it('records author review against exact image/text, invalidates edits, and downloads originals without changing evidence', async () => {
    await images.begin('2D Network').record(new Blob([svg], {type:'image/svg+xml'}), 'original.svg');
    const figure = common.session.investigation.figures[0];
    expect(images.setReview(figure.id,true)).toBeFalse();
    images.setText(figure.id,'caption','A synthetic blue rectangle; there are no analytical encodings.');
    const evidence = JSON.stringify(common.session.investigation.figureEvidence), bytes=investigationFigureBytes(figure);
    expect(images.setReview(figure.id,true)).toBeTrue();
    const saved=await sessions.capture({session:common.session,tabs:[]});
    const loaded=await sessions.prepare(saved);
    expect(loaded.session.investigation.figures[0].accessibilityReview).toEqual(figure.accessibilityReview);
    expect(saved.provenance.investigation.figures[0].accessibilityReview.imageSha256).toBe(figure.sha256);
    for (const review of [null, [], {}, { ...figure.accessibilityReview, reviewedAt: 'invalid' },
      { ...figure.accessibilityReview, imageSha256: 'invalid' }, { ...figure.accessibilityReview, title: 42 }]) {
      const invalid = investigationCopy(saved);
      invalid.investigation.figures[0].accessibilityReview = review;
      await expectAsync(sessions.prepare(invalid)).toBeRejectedWithError(/review.*metadata/);
    }
    const altered = investigationCopy(saved);
    altered.investigation.figures[0].accessibilityReview.reviewedAt = '2026-11-12T12:00:00Z';
    await expectAsync(sessions.prepare(altered)).toBeRejectedWithError(/checksum|match/);
    images.setText(figure.id,'title','Changed title');
    expect(figure.accessibilityReview).toBeUndefined();
    const hook=jasmine.createSpy('download');(window as any).__mtTestSaveAs=hook;
    try { await images.downloadOriginal(figure.id); expect(hook).toHaveBeenCalledTimes(1);
      expect(new Uint8Array(await hook.calls.mostRecent().args[0].arrayBuffer())).toEqual(bytes);
      expect(hook.calls.mostRecent().args[1]).toBe('original.svg');
    } finally { delete (window as any).__mtTestSaveAs; }
    expect(JSON.stringify(common.session.investigation.figureEvidence)).toBe(evidence);
  });
  it('freezes visible view labels and table keys before later DOM changes', async () => {
    const root=document.createElement('div');
    root.innerHTML='<svg width="100" height="40"><text x="0" y="20">Cases per week</text></svg><table><thead><tr><th>Source</th><th>Count</th></tr></thead><tbody><tr><td>Contacts</td><td>0</td></tr></tbody></table>';
    document.body.append(root);common.visuals={epiCurve:{rootHtmlElement:root}};
    try {
      const capture=images.begin('Epi Curve');root.querySelector('text').textContent='Changed later';
      root.querySelector('tbody td').textContent='Wrong current source';
      await capture.record(new Blob([svg],{type:'image/svg+xml'}),'chart.svg');
      const pane=common.session.investigation.figures[0].context.options.readableView.panes[0];
      expect(pane.labels).toEqual(['Cases per week']);
      expect(pane.tables[0].rows).toEqual([['Contacts','0']]);
    } finally {root.remove();}
  });
  it('freezes inputs and settings at export, round-trips exact bytes, and embeds the figure offline with compact manifest metadata', async () => {
    const originalChecksum = await investigationChecksum(common.session.data);
    const image = images.begin('2D Network', { scale: 2 });
    common.session.data.nodes[0].name = 'Changed later'; common.session.style.widgets['link-threshold'] = 9;
    await image.record(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), '<methods>.svg');
    const figure = common.session.investigation.figures[0];
    figure.caption ||= 'Synthetic network of cases and relationships, with colors explained by the retained legend.';
    images.setReview(figure.id, true);
    expect(figure.context.inputChecksum).toBe(originalChecksum);
    expect(figure.context.settings['link-threshold']).toBe(3);
    expect(figure.width).toBe(32); expect(figure.height).toBe(20);
    expect(new TextDecoder().decode(investigationFigureBytes(figure))).toBe(svg);
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    expect(saved.schemaVersion).toBe(5);
    expect('dataUrl' in saved.provenance.investigation.figures[0]).toBeFalse();
    expect(saved.provenance.investigation.figures[0].path).toBe(investigationFigurePath(figure));
    const restored = await sessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(restored.session.investigation.figures).toEqual([figure]);
    saved.provenance.investigation.figures.forEach(image => image.caption ||= 'Synthetic network of cases and relationships, with colors explained by the retained legend.');
    const html = sessions.readableRecord(saved.provenance, saved.investigation.figures);
    const document = new DOMParser().parseFromString(html, 'text/html');
    expect(document.querySelector('#figures img').getAttribute('src')).toBe(figure.dataUrl);
    expect(document.querySelector('#figures').textContent).toContain('<methods>.svg');
    expect(document.querySelector('#figures').textContent).toContain('2D Network');
    expect(document.querySelector('#figures').textContent).toContain(figure.sha256);
    expect(document.querySelector('#figures svg')).toBeNull();
    expect(document.querySelector('#figures methods')).toBeNull();
    expect(common.investigationCalculations.notifyChanged).toHaveBeenCalledWith(common.session, 'presentation');
  });
  it('retains repeated filenames and supports PNG, JPEG and SVG with distinct stable identities', async () => {
    const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 12;
    canvas.getContext('2d').fillRect(0, 0, 16, 12);
    for (const mime of ['image/png', 'image/jpeg']) await images.begin('Dashboard').record(canvas.toDataURL(mime), 'same-name');
    await images.begin('Timeline').record(new Blob([svg], { type: 'image/svg+xml' }), 'same-name');
    const figures = common.session.investigation.figures;
    expect(figures.map(figure => figure.mimeType)).toEqual(['image/png', 'image/jpeg', 'image/svg+xml']);
    expect(new Set(figures.map(figure => figure.id)).size).toBe(3);
    expect(new Set(figures.map(investigationFigurePath)).size).toBe(3);
    await expectAsync(sessions.prepare(await sessions.capture({ session: common.session, tabs: [] }))).toBeResolved();
  });
  it('loads historical ID-named image paths without rewriting their checksums, then captures chosen filenames', async () => {
    await images.begin('Dashboard').record(new Blob([svg], { type: 'image/svg+xml' }), 'Chosen figure.svg');
    for (const version of [4, 5] as const) {
      const saved = await sessions.capture({ session: common.session, tabs: [] });
      saved.schemaVersion = saved.provenance.schemaVersion = version;
      const figure = saved.investigation.figures[0];
      saved.provenance.investigation.figures[0].path = `figures/${figure.id}.svg`;
      saved.provenance.stateChecksum = await investigationChecksum((sessions as any).checksumPayload(saved));
      const before = JSON.stringify(saved);
      const restored = await sessions.prepare(saved);
      expect(JSON.stringify(saved)).toBe(before);
      expect((await sessions.capture(restored)).provenance.investigation.figures[0].path).toBe(`figures/${figure.id}/Chosen figure.svg`);
      saved.provenance.investigation.figures[0].path = '../unexpected.svg';
      saved.provenance.stateChecksum = await investigationChecksum((sessions as any).checksumPayload(saved));
      await expectAsync(sessions.prepare(saved)).toBeRejectedWithError(/manifest/);
    }
  });
  it('captures current camera and axis settings without later renderer changes modifying the recorded state', async () => {
    const axes = { xaxis: { autorange: false, range: [2, 4] }, yaxis: { autorange: true } };
    const camera = { centerX: 10, centerY: 20, graphUnitsPerPixel: 2 };
    common.visuals = { heatmap: { captureInvestigationViewState: () => axes },
      twoD: { captureInvestigationState: () => ({ camera, viewState: { renderer: 'sigma' }, nodes: [{ id: 'A', x: 5, y: 6 }] }) } };
    const capture = images.begin('Dashboard');
    axes.xaxis.range[0] = 99; camera.centerX = 99;
    await capture.record(new Blob([svg], { type: 'image/svg+xml' }), 'dashboard.svg');
    const states = common.session.investigation.figures[0].context.viewStates;
    expect(states.Heatmap.xaxis.range).toEqual([2, 4]);
    expect(states['2D Network'].camera.centerX).toBe(10);
    expect(states['2D Network'].positions).toEqual([{ id: 'A', x: 5, y: 6 }]);
    expect(common.session.investigation.viewStates).toEqual({});
  });
  it('waits for pending images when saving and settles cancelled and failed exports without adding a figure', async () => {
    const cancelled = images.begin('Heatmap');
    let flushed = false;
    const pending = images.flush(common.session).then(() => flushed = true);
    await Promise.resolve(); expect(flushed).toBeFalse();
    cancelled.cancel(); await pending; expect(flushed).toBeTrue();
    const failed = images.begin('Heatmap');
    await expectAsync(failed.record(new Blob(['bad'], { type: 'text/html' }), 'bad.html')).toBeRejectedWithError(/format/);
    await expectAsync(images.flush(common.session)).toBeResolved();
    expect(common.session.investigation.figures).toEqual([]);
    const empty = images.begin('Heatmap');
    await expectAsync(empty.record(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>'], { type: 'image/svg+xml' }), 'empty.svg')).toBeRejected();
    await expectAsync(images.flush(common.session)).toBeResolved();
    expect(common.session.investigation.figures).toEqual([]);
  });
  it('does not attach late images to a newly opened investigation', async () => {
    const original = common.session, capture = images.begin('Map');
    const work = capture.record(new Blob([svg], { type: 'image/svg+xml' }), 'map.svg');
    common.session = { ...original, investigation: createInvestigationWorkspace() };
    await work; await images.flush(original);
    expect(original.investigation.figures).toEqual([]);
    expect(common.session.investigation.figures).toEqual([]);
    expect(common.investigationCalculations.notifyChanged).not.toHaveBeenCalled();
  });
  it('hands the original image bytes to the download hook and retains historical memberships when targets later disappear', async () => {
    const hook = jasmine.createSpy('download');
    (window as any).__mtTestSaveAs = hook;
    try {
      const canvas = document.createElement('canvas'); canvas.width = 12; canvas.height = 8;
      await images.begin('Gantt Chart').save(canvas.toDataURL('image/png'), 'chart.png');
      expect(hook).toHaveBeenCalledTimes(1);
      const blob = hook.calls.mostRecent().args[0] as Blob;
      expect(blob.type).toBe('image/png');
      expect(new Uint8Array(await blob.arrayBuffer())).toEqual(investigationFigureBytes(common.session.investigation.figures[0]));
      common.session.data.nodes = [{ _id: 'B', visible: true }];
      const restored = await sessions.prepare(await sessions.capture({ session: common.session, tabs: [] }));
      expect(restored.session.investigation.figures[0].context.nodeIds).toEqual(['A']);
      expect(restored.session.data.nodes[0]._id).toBe('B');
    } finally { delete (window as any).__mtTestSaveAs; }
  });
  it('rejects altered image bytes, unsafe sources, duplicate identities and incomplete current-schema image state', async () => {
    await images.begin('Map').record(new Blob([svg], { type: 'image/svg+xml' }), 'map.svg');
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    for (const mutate of [
      (stash: any) => stash.investigation.figures[0].dataUrl = 'https://example.com/image.svg',
      (stash: any) => stash.investigation.figures[0].id = '../escape',
      (stash: any) => stash.investigation.figures.push(investigationCopy(stash.investigation.figures[0])),
      (stash: any) => delete stash.investigation.figures,
    ]) { const changed = investigationCopy(saved); mutate(changed); await expectAsync(sessions.prepare(changed)).toBeRejected(); }
    const changed = investigationCopy(saved);
    changed.investigation.figures[0].dataUrl = `data:image/svg+xml;base64,${btoa(svg.replace('blue', 'red'))}`;
    changed.provenance.stateChecksum = await investigationChecksum((sessions as any).checksumPayload(changed));
    await expectAsync(sessions.prepare(changed)).toBeRejectedWithError(/image checksum/);
    expect(common.session.investigation.figures[0].dataUrl).toBe(saved.investigation.figures[0].dataUrl);
  });
  it('loads schema 3 without images and upgrades on the next save without inventing historical images', async () => {
    const old = await sessions.capture({ session: common.session, tabs: [] });
    old.schemaVersion = old.provenance.schemaVersion = 3;
    delete old.investigation.figures; delete old.provenance.investigation.figures;
    old.provenance.stateChecksum = await investigationChecksum((sessions as any).checksumPayload(old));
    const loaded = await sessions.prepare(old);
    expect(loaded.session.investigation.figures).toEqual([]);
    expect((await sessions.capture(loaded)).schemaVersion).toBe(5);
  });

  it('retains original data, files, memberships, and exact calculation outputs after edits and a successful replacement run', async () => {
    const session = common.session, workspace = session.investigation;
    session.data.nodes[0].seq = 'ACGT';
    session.data.nodes.push({ _id: 'B', seq: 'ACGA', visible: false });
    session.data.links = [{ id: 'AB', source: 'A', target: 'B', origin: ['Contacts'], _originAll: ['Genetic Distance', 'Contacts'], visible: false }];
    session.files = [{ name: 'original.csv', contents: 'A,ACGT\nB,ACGA' }];
    workspace.cohorts = [{ id: 'review', name: 'Original review', nodeIds: ['A', 'B'] }]; workspace.selectedCohortIds = ['review'];
    workspace.edgeLayers = [{ id: 'contacts', name: 'Contacts', source: 'Contacts', enabled: true },
      { id: 'genetic', name: 'Genetic', source: 'Genetic Distance', enabled: true }];
    workspace.scopes.consensus = 'cohort';
    const calculations = new InvestigationCalculationService(sessions);
    await calculations.run(session, 'consensus', async () => 'ACGT', undefined, { sequence: true, parameters: { seed: 42 } });
    const original = investigationCopy(workspace.calculations.consensus);
    const capture = images.begin('Dashboard');
    session.data.nodes[0].seq = 'TTTT'; session.data.nodes[1].seq = 'TTTT';
    session.files[0].contents = 'A,TTTT\nB,TTTT';
    workspace.cohorts[0].name = 'Changed review'; workspace.cohorts[0].nodeIds = ['A'];
    workspace.edgeLayers[0].name = 'Renamed contacts'; workspace.edgeLayers[0].enabled = false;
    workspace.scopes.consensus = 'full';
    await calculations.run(session, 'consensus', async () => 'TTTT', undefined, { sequence: true, parameters: { seed: 99 } });
    const replacement = workspace.calculations.consensus;
    await capture.record(new Blob([svg], { type: 'image/svg+xml' }), 'before-rerun.svg');
    const figure = workspace.figures[0], evidence = workspace.figureEvidence[figure.evidenceId];
    figure.caption = 'Synthetic dashboard of cases and relationships, with colors explained by the retained legends.';
    images.setReview(figure.id, true);
    expect(evidence.data.nodes[0].seq).toBe('ACGT');
    expect(evidence.files[0].contents).toContain('ACGT');
    expect(evidence.cohorts[0]).toEqual({ id: 'review', name: 'Original review', nodeIds: ['A', 'B'] });
    expect(evidence.edgeLayers[0].enabled).toBeTrue();
    expect(evidence.data.links[0]._originAll).toEqual(['Genetic Distance', 'Contacts']);
    expect(evidence.scopes.consensus).toBe('cohort');
    expect(evidence.calculations.consensus).toEqual(original);
    expect(evidence.calculations.consensus.output).toBe('ACGT');
    expect(evidence.calculations.consensus.parameters.seed).toBe(42);
    expect(replacement.id).not.toBe(original.id); expect(replacement.output).toBe('TTTT');
    // Historical members may disappear from today's network without invalidating the evidence.
    session.data.nodes = [session.data.nodes[0]]; session.data.links = [];
    const before = JSON.stringify(session);
    const saved = await sessions.capture({ session, tabs: [] });
    const restored = await sessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(JSON.stringify(session)).toBe(before);
    expect(restored.session.investigation.figureEvidence[figure.evidenceId]).toEqual(evidence);
    expect(restored.session.investigation.calculations.consensus.id).toBe(replacement.id);
    const manifestEvidence = saved.provenance.investigation.figureEvidence[figure.evidenceId];
    expect(manifestEvidence.calculations.consensus.id).toBe(original.id);
    expect(manifestEvidence.calculations.consensus.outputChecksum).toBe(await investigationChecksum('ACGT'));
    expect('data' in manifestEvidence).toBeFalse();
    expect('output' in manifestEvidence.calculations.consensus).toBeFalse();
    const document = new DOMParser().parseFromString(sessions.readableRecord(saved.provenance, saved.investigation.figures), 'text/html');
    const section = document.getElementById('figure-evidence');
    expect(section.textContent).toContain(original.id); expect(section.textContent).not.toContain(replacement.id);
    expect(section.textContent).toContain('Original review'); expect(section.textContent).toContain('42');
    expect(section.querySelector('a[download]').getAttribute('href')).toBe(manifestEvidence.path);
  });

  it('shares identical supporting records across figures and records a new archive only when analytical records change', async () => {
    for (let index = 0; index < 2; index++) await images.begin('Dashboard', { scale: index + 1 }).record(new Blob([svg], { type: 'image/svg+xml' }), 'same.svg');
    const workspace = common.session.investigation;
    expect(Object.keys(workspace.figureEvidence).length).toBe(1);
    expect(workspace.figures[0].evidenceId).toBe(workspace.figures[1].evidenceId);
    common.session.data.nodes[0].name = 'Edited later';
    await images.begin('Dashboard').record(new Blob([svg], { type: 'image/svg+xml' }), 'after-edit.svg');
    expect(Object.keys(workspace.figureEvidence).length).toBe(2);
    const restored = await sessions.prepare(await sessions.capture({ session: common.session, tabs: [] }));
    expect(Object.keys(restored.session.investigation.figureEvidence).length).toBe(2);
  });

  it('preserves the reviewed image order, exact bytes and completed results through capture, HTML and reopening', async () => {
    const calculations = new InvestigationCalculationService(sessions);
    await calculations.run(common.session, 'consensus', async () => 'ACGT', undefined, { parameters: { seed: 42 } });
    const completed = investigationCopy(common.session.investigation.calculations);
    for (const view of ['2D Network', 'Map', 'Dashboard']) {
      await images.begin(view).record(new Blob([svg], { type: 'image/svg+xml' }), 'same.svg');
    }
    const workspace = common.session.investigation;
    const [first, second, third] = workspace.figures;
    workspace.figures.forEach(figure => { figure.caption = 'Synthetic cases and relationships, with colors explained by the retained legends.'; images.setReview(figure.id, true); });
    const evidence = investigationCopy(workspace.figureEvidence);
    expect(images.move(third.id, -1)).toBeTrue();
    expect(images.move(first.id, 1)).toBeTrue();
    expect(workspace.figures).toEqual([third, first, second]);
    expect(images.move(third.id, -1)).toBeFalse();
    expect(images.move(second.id, 1)).toBeFalse();
    expect(images.move('missing-image', 1)).toBeFalse();
    expect(workspace.figureEvidence).toEqual(evidence);
    expect(workspace.calculations).toEqual(completed);
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    const restored = await sessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(restored.session.investigation.figures).toEqual([third, first, second]);
    expect(saved.provenance.investigation.figures.map(figure => figure.id)).toEqual([third.id, first.id, second.id]);
    const document = new DOMParser().parseFromString(sessions.readableRecord(saved.provenance, saved.investigation.figures), 'text/html');
    expect(Array.from(document.querySelectorAll('#figures h3')).map(heading => heading.textContent)).toEqual(['Image 1: Dashboard', 'Image 2: 2D Network', 'Image 3: Map']);
    expect(common.investigationCalculations.notifyChanged).toHaveBeenCalledWith(common.session, 'presentation');
  });

  it('round-trips author-written figure text, escapes markup, and retains original images and analytical records', async () => {
    const calculations = new InvestigationCalculationService(sessions);
    await calculations.run(common.session, 'consensus', async () => 'ACGT');
    for (let index = 0; index < 2; index++) await images.begin('Map').record(new Blob([svg], { type: 'image/svg+xml' }), 'same.svg');
    const workspace = common.session.investigation;
    workspace.figures.forEach(figure => { figure.caption = 'Synthetic cases and relationships, with colors explained by the retained legends.'; images.setReview(figure.id, true); });
    const original = investigationCopy(workspace);
    const [first, second] = workspace.figures;
    const title = 'North region <img src=x onerror=alert(1)>';
    const caption = 'Three linked cases at 3 SNPs.\nLimitations: <script>alert(1)</script> & incomplete sampling.';
    expect(images.setText(first.id, 'title', title)).toBeTrue();
    expect(images.setText(first.id, 'caption', caption)).toBeTrue();
    expect(images.setText(first.id, 'caption', caption)).toBeFalse();
    expect(first.accessibilityReview).toBeUndefined();
    images.setReview(first.id, true);
    expect(workspace.figureEvidence).toEqual(original.figureEvidence);
    expect(workspace.calculations).toEqual(original.calculations);
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    const restored = await sessions.prepare(JSON.parse(JSON.stringify(saved)));
    expect(saved.provenance.investigation.figures[0].title).toBe(title);
    expect(saved.provenance.investigation.figures[0].caption).toBe(caption);
    expect(restored.session.investigation.figures[0]).toEqual({ ...original.figures[0], title, caption, accessibilityReview: first.accessibilityReview });
    expect(restored.session.investigation.figures[1]).toEqual(original.figures[1]);
    const document = new DOMParser().parseFromString(sessions.readableRecord(saved.provenance, saved.investigation.figures), 'text/html');
    expect(document.querySelector('#figures h3').textContent).toBe('Image 1: ' + title);
    expect(document.querySelector('#figures img').getAttribute('alt')).toContain('Read the caption');
    expect(document.querySelector('.figure-caption').textContent).toBe(caption);
    expect(document.querySelector('#figures h3 img')).toBeNull();
    expect(document.querySelector('#figures script')).toBeNull();
    expect(document.querySelector('style').textContent).toContain('.figure-caption{white-space:pre-wrap');
    expect(document.querySelectorAll('#figures h3')[1].textContent).toBe('Image 2: Map');
    const tampered = investigationCopy(saved);
    tampered.investigation.figures[0].caption = 'Changed outside the saved manifest';
    await expectAsync(sessions.prepare(tampered)).toBeRejectedWithError(/manifest/);
    images.setText(first.id, 'title', '   ');
    images.setText(first.id, 'caption', '');
    expect(first.caption).toBeUndefined();
    const cleared = await sessions.prepare(await sessions.capture({ session: common.session, tabs: [] }));
    expect(() => sessions.readableRecord(cleared.provenance, cleared.investigation.figures)).toThrowError(/caption/);
    expect(cleared.investigation.figures[0].caption).toBeUndefined();
    expect(images.setText(second.id, 'title', '')).toBeFalse();
    expect(second.title).toBeUndefined();
    expect(common.investigationCalculations.notifyChanged).toHaveBeenCalledWith(common.session, 'presentation');
  });

  it('rejects invalid optional figure text and ignores edits to missing or replaced investigations', async () => {
    await images.begin('Map').record(new Blob([svg], { type: 'image/svg+xml' }), 'map.svg');
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    const before = JSON.stringify(common.session);
    for (const field of ['title', 'caption']) for (const value of [null, 42, {}, []]) {
      const invalid = investigationCopy(saved);
      invalid.investigation.figures[0][field] = value;
      await expectAsync(sessions.prepare(invalid)).toBeRejectedWithError(/image.*metadata/);
    }
    expect(images.setText('missing', 'title', 'Do not retarget')).toBeFalse();
    expect(JSON.stringify(common.session)).toBe(before);
    const previous = common.session;
    common.session = { ...previous, investigation: createInvestigationWorkspace() };
    expect(images.setText(previous.investigation.figures[0].id, 'caption', 'Old panel')).toBeFalse();
    expect(JSON.stringify(previous)).toBe(before);
  });

  it('removes only unreferenced supporting records, tolerates old controls and retains new pending exports', async () => {
    for (let index = 0; index < 2; index++) await images.begin('Dashboard').record(new Blob([svg], { type: 'image/svg+xml' }), 'same.svg');
    const workspace = common.session.investigation;
    const [first, second] = workspace.figures;
    const shared = workspace.figureEvidence[first.evidenceId];
    const pending = images.begin('Map');
    common.session.data.nodes[0].name = 'New analytical state';
    await images.begin('Heatmap').record(new Blob([svg], { type: 'image/svg+xml' }), 'matrix.svg');
    const third = workspace.figures[2];
    const currentData = investigationCopy(common.session.data);
    expect(images.remove(first.id)).toBeTrue();
    expect(workspace.figures).toEqual([second, third]);
    expect(workspace.figureEvidence[first.evidenceId]).toBe(shared);
    expect(images.remove(first.id)).toBeFalse();
    expect(images.remove(third.id)).toBeTrue();
    expect(workspace.figureEvidence[third.evidenceId]).toBeUndefined();
    expect(images.remove(second.id)).toBeTrue();
    expect(workspace.figures).toEqual([]);
    expect(workspace.figureEvidence).toEqual({});
    await expectAsync(sessions.prepare(await sessions.capture({ session: common.session, tabs: [] }))).toBeResolved();
    await pending.record(new Blob([svg], { type: 'image/svg+xml' }), 'pending.svg');
    expect(workspace.figures.length).toBe(1);
    expect(workspace.figureEvidence[workspace.figures[0].evidenceId]).toEqual(shared);
    expect(common.session.data).toEqual(currentData);
    await expectAsync(sessions.prepare(await sessions.capture({ session: common.session, tabs: [] }))).toBeResolved();
    const previous = common.session;
    common.session = { ...previous, investigation: createInvestigationWorkspace() };
    expect(images.remove(workspace.figures[0].id)).toBeFalse();
    expect(images.move(workspace.figures[0].id, 1)).toBeFalse();
    expect(workspace.figures.length).toBe(1);
  });

  it('preserves binary analytical inputs and original source contents across JSON and browser-local storage payloads', async () => {
    common.session.data.distances = new Float64Array([0, 1.25]);
    common.session.files = [{ name: 'original.xlsx', contents: new Uint8Array([1, 2, 3]).buffer }];
    await images.begin('Heatmap').record(new Blob([svg], { type: 'image/svg+xml' }), 'matrix.svg');
    const id = common.session.investigation.figures[0].evidenceId;
    common.session.data.distances[1] = 99;
    new Uint8Array(common.session.files[0].contents)[0] = 99;
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    const restored = await sessions.prepare(JSON.parse(JSON.stringify(saved)));
    const archive = restored.session.investigation.figureEvidence[id];
    expect(Array.from(archive.data.distances)).toEqual([0, 1.25]);
    expect(Array.from(new Uint8Array(archive.files[0].contents))).toEqual([1, 2, 3]);
    await expectAsync(sessions.prepare(await sessions.capture(restored))).toBeResolved();
  });

  it('rejects missing, altered, inconsistent and orphaned supporting records before restoring', async () => {
    await images.begin('Dashboard').record(new Blob([svg], { type: 'image/svg+xml' }), 'before-edit.svg');
    const saved = await sessions.capture({ session: common.session, tabs: [] });
    const id = saved.investigation.figures[0].evidenceId;
    for (const mutate of [
      (stash: any) => delete stash.investigation.figureEvidence[id],
      (stash: any) => delete stash.investigation.figures[0].evidenceId,
      (stash: any) => stash.investigation.figureEvidence[id].data.nodes[0]._id = 'unknown',
      (stash: any) => stash.investigation.figures[0].context.calculationIds.push('missing-run'),
      (stash: any) => stash.investigation.figureEvidence['f'.repeat(64)] = investigationCopy(stash.investigation.figureEvidence[id]),
    ]) { const changed = investigationCopy(saved); mutate(changed); await expectAsync(sessions.prepare(changed)).toBeRejectedWithError(/figure|supporting/i); }
    const originalName = common.session.data.nodes[0].name;
    common.session.investigation.figureEvidence[id].data.nodes[0].name = 'Tampered archive';
    await expectAsync(sessions.capture({ session: common.session, tabs: [] })).toBeRejectedWithError(/supporting-record checksum/);
    expect(common.session.data.nodes[0].name).toBe(originalName);
  });

  it('marks schema-4 image evidence as not recorded without attaching current results retroactively', async () => {
    await images.begin('Dashboard').record(new Blob([svg], { type: 'image/svg+xml' }), 'legacy.svg');
    const legacy = await sessions.capture({ session: common.session, tabs: [] });
    legacy.schemaVersion = legacy.provenance.schemaVersion = 4;
    delete legacy.investigation.figureEvidence; delete legacy.provenance.investigation.figureEvidence;
    delete legacy.investigation.figures[0].evidenceId;
    legacy.provenance.investigation.figures = legacy.investigation.figures.map(investigationFigureSummary);
    legacy.provenance.stateChecksum = await investigationChecksum((sessions as any).checksumPayload(legacy));
    const loaded = await sessions.prepare(legacy);
    expect(loaded.session.investigation.figureEvidence).toEqual({});
    const upgraded = await sessions.capture(loaded);
    expect(upgraded.schemaVersion).toBe(5);
    expect(upgraded.investigation.figures[0].evidenceId).toBeNull();
    expect(() => sessions.readableRecord(upgraded.provenance, upgraded.investigation.figures)).toThrowError(/caption/);
    upgraded.investigation.figures[0].caption = 'Legacy synthetic network of cases and relationships. Source colors follow the retained legend.';
    upgraded.provenance.investigation.figures[0].caption = upgraded.investigation.figures[0].caption;
    const legacyImage = upgraded.investigation.figures[0];
    legacyImage.accessibilityReview = { reviewedAt: new Date().toISOString(), imageSha256: legacyImage.sha256, title: legacyImage.title || '', caption: legacyImage.caption };
    upgraded.provenance.investigation.figures[0] = investigationFigureSummary(legacyImage);
    expect(sessions.readableRecord(upgraded.provenance, upgraded.investigation.figures)).toContain('Historical analytical records: not recorded for this image.');
  });
});
