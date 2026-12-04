import { Injectable } from '@angular/core';
import { saveAs } from 'file-saver';
import { CommonService } from './common.service';
import { investigationSoftware } from './investigation-session.service';
import { InvestigationFigure, InvestigationFigureEvidence, investigationCopy, investigationNodeId, investigationEdgeId, investigationChecksum, investigationFigureChecksum, investigationFigureBytes, investigationFigurePath, investigationFigureSummary, canonicalInvestigationJson } from './investigation-state';
import { hasReportCaption, requireInvestigationReportCaptions } from './investigation-report-readiness';
import { investigationImageRecord } from './investigation-image-record';
import { reportLanguage } from './report-language';
import { investigationResults } from './investigation-cohort-results';
import { captureInvestigationTable, InvestigationCapturedTable } from './investigation-captured-table';

export interface InvestigationImageExport {
  readonly options: Readonly<Record<string, any>>;
  /** Call after the last live-source read; later encoding uses only captured pixels/markup. */
  completeCapture(): void;
  record(content: Blob | string, filename: string): Promise<void>;
  save(content: Blob | string, filename: string): Promise<void>;
  cancel(): void;
}

/** Retain the exact downloaded image, without retaining renderers or regenerating historical figures. */
@Injectable({ providedIn: 'root' })
export class InvestigationFigureService {
  private pending = new Map<any, Set<Promise<void>>>();
  constructor(private common: CommonService) {}

  /** Track preparation immediately, but freeze evidence only once the view is ready. */
  async prepare(view: string, options: Record<string, any>, ready: () => Promise<void>): Promise<InvestigationImageExport> {
    const session = this.common.session, capturedOptions = investigationCopy(options), finish = this.trackPending(session);
    try {
      await ready();
      if (this.common.session !== session) throw new Error('The investigation changed while preparing the image. Export the current investigation again.');
      const image = this.beginCapture(view, capturedOptions);
      return {
        options: image.options,
        completeCapture: () => { try { image.completeCapture(); } catch (error) { finish(); throw error; } },
        record: async (content, filename) => { try { await image.record(content, filename); } finally { finish(); } },
        save: async (content, filename) => { try { await image.save(content, filename); } finally { finish(); } },
        cancel: () => { image.cancel(); finish(); },
      };
    } catch (error) { finish(); throw error; }
  }

  private trackPending(session: any): () => void {
    let resolve: () => void;
    let finished = false;
    const done = new Promise<void>(finish => resolve = finish), pending = this.pending.get(session) || new Set<Promise<void>>();
    this.pending.set(session, pending); pending.add(done);
    return () => { if (finished) return; finished = true; pending.delete(done); if (!pending.size) this.pending.delete(session); resolve(); };
  }

  setText(id: string, field: 'title' | 'caption', value: string): boolean {
    const session = this.common.session;
    const workspace = this.common.investigationSessions.workspace(session);
    const figure = workspace.figures?.find(figure => figure.id === id);
    if (!figure || typeof value !== 'string' || (figure[field] ?? '') === value) return false;
    if (value) figure[field] = value;
    else delete figure[field];
    delete figure.accessibilityReview;
    this.common.investigationCalculations.notifyChanged(session, 'presentation');
    return true;
  }

  setReview(id: string, reviewed: boolean): boolean {
    const session = this.common.session;
    const figure = this.common.investigationSessions.workspace(session).figures?.find(figure => figure.id === id);
    if (!figure || (reviewed && !hasReportCaption(figure))) return false;
    if (reviewed) figure.accessibilityReview = { reviewedAt: new Date().toISOString(), imageSha256: figure.sha256,
      title: figure.title || '', caption: figure.caption || '', ...(figure.captionLanguage ? { captionLanguage: figure.captionLanguage } : {}) };
    else delete figure.accessibilityReview;
    this.common.investigationCalculations.notifyChanged(session, 'presentation');
    return true;
  }
  setCaptionLanguage(id: string, value?: string): boolean {
    const figure = this.common.investigationSessions.workspace(this.common.session).figures?.find(figure => figure.id === id);
    if (!figure) return false;
    const language = reportLanguage(value);
    if ((figure.captionLanguage || 'en') === language) return false;
    if (language === 'en') delete figure.captionLanguage; else figure.captionLanguage = language;
    delete figure.accessibilityReview;
    this.common.investigationCalculations.notifyChanged(this.common.session, 'presentation');
    return true;
  }

  async downloadOriginal(id: string): Promise<void> {
    const figure = this.common.investigationSessions.workspace(this.common.session).figures?.find(figure => figure.id === id);
    if (!figure) return;
    const blob = await this.blobFromDataUrl(figure.dataUrl);
    const hook = (window as any).__mtTestSaveAs;
    if (typeof hook === 'function') hook(blob, figure.filename);
    else saveAs(blob, figure.filename);
  }
  async downloadDescribedImage(id: string): Promise<void> {
    const workspace = this.common.investigationSessions.workspace(this.common.session);
    const source = workspace.figures?.find(figure => figure.id === id);
    if (!source) throw new Error('This image is no longer retained.');
    const figure = investigationCopy(source), evidence = investigationCopy(workspace.figureEvidence?.[source.evidenceId]);
    requireInvestigationReportCaptions([figure]);
    const description = investigationImageRecord(figure, evidence);
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const original = investigationFigurePath(figure);
    zip.file(original, investigationFigureBytes(figure));
    zip.file('image-description.html', description.html); zip.file('image-description.txt', description.text);
    zip.file('image-record.json', canonicalInvestigationJson({ ...investigationFigureSummary(figure), path: original }));
    if (evidence) zip.file('supporting-record.json', canonicalInvestigationJson(evidence));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const hook = (window as any).__mtTestSaveAs, filename = `described-image-${figure.id}.zip`;
    if (typeof hook === 'function') hook(blob, filename); else saveAs(blob, filename);
  }

  move(id: string, offset: -1 | 1): boolean {
    const session = this.common.session;
    const workspace = this.common.investigationSessions.workspace(session);
    const figures = [...(workspace.figures || [])];
    const index = figures.findIndex(figure => figure.id === id), target = index + offset;
    if (index < 0 || target < 0 || target >= figures.length) return false;
    [figures[index], figures[target]] = [figures[target], figures[index]];
    workspace.figures = figures;
    this.common.investigationCalculations.notifyChanged(session, 'presentation');
    return true;
  }

  remove(id: string): boolean {
    const session = this.common.session;
    const workspace = this.common.investigationSessions.workspace(session);
    if (!workspace.figures?.some(figure => figure.id === id)) return false;
    workspace.figures = workspace.figures.filter(figure => figure.id !== id);
    // Supporting records can be shared by several images. Keep every archive still in use.
    const referenced = new Set(workspace.figures.map(figure => figure.evidenceId));
    workspace.figureEvidence = Object.fromEntries(Object.entries(workspace.figureEvidence || {}).filter(([key]) => referenced.has(key)));
    this.common.investigationCalculations.notifyChanged(session, 'presentation');
    return true;
  }

  /** Record already-frozen image content; live UI renderers must use beginCapture/prepare. */
  begin(view: string, options: Record<string, any> = {}): InvestigationImageExport {
    return this.openExport(view, options, false);
  }

  /** Guard live rendering; begin() remains available for already-frozen image content. */
  beginCapture(view: string, options: Record<string, any> = {}): InvestigationImageExport {
    return this.openExport(view, options, true);
  }

  private openExport(view: string, options: Record<string, any>, guardCapture: boolean): InvestigationImageExport {
    const session = this.common.session;
    const workspace = this.common.investigationSessions.workspace(session);
    const data = investigationCopy(session.data);
    // Keep only records referenced by an exported figure; never copy the existing image archive into itself.
    const evidence: InvestigationFigureEvidence = investigationCopy({ version: 1, data, files: session.files || [],
      cohorts: workspace.cohorts, selectedCohortIds: workspace.selectedCohortIds, edgeLayers: workspace.edgeLayers,
      scopes: workspace.scopes, calculations: workspace.calculations,
      ...(workspace.calculationCohorts !== undefined ? { calculationCohorts: workspace.calculationCohorts } : {}),
      ...(workspace.cohortResults !== undefined ? { cohortResults: workspace.cohortResults } : {}) });
    const context: InvestigationFigure['context'] = {
      inputChecksum: '', settings: investigationCopy(session.style.widgets), filters: investigationCopy(session.state || {}),
      viewStates: this.captureViewStates(view, workspace.viewStates || {}),
      nodeIds: data.nodes.map(investigationNodeId), edgeIds: data.links.map(investigationEdgeId),
      visibleNodeIds: data.nodes.filter(node => node.visible !== false).map(investigationNodeId),
      visibleEdgeIds: data.links.filter(link => link.visible !== false).map(investigationEdgeId),
      selectedCohortIds: [...workspace.selectedCohortIds], enabledLayerIds: workspace.edgeLayers.filter(layer => layer.enabled).map(layer => layer.id),
      calculationIds: investigationResults(workspace).map(run => run.id),
      options: investigationCopy({ ...options, readableView: this.captureImageText(view) }),
    };
    const exportedAt = new Date().toISOString(), software = investigationSoftware();
    let fingerprint = guardCapture ? this.captureFingerprint(view, session) : undefined;
    const version = this.common.investigationCalculations.changeVersion?.(session);
    const finish = this.trackPending(session);
    let settled = false;
    const cancel = () => { if (!settled) { settled = true; fingerprint = undefined; finish(); } };
    let captured = !guardCapture;
    const completeCapture = () => {
      if (captured || settled) return;
      try {
        const current = this.common.investigationSessions.workspace(session);
        const changed = this.common.session !== session || current !== workspace
          || version !== this.common.investigationCalculations.changeVersion?.(session)
          || fingerprint !== this.captureFingerprint(view, session);
        if (changed) throw new Error('Capture changed');
        captured = true;
        fingerprint = undefined;
      } catch {
        cancel();
        throw new Error('The investigation or view changed while capturing the image. No image was saved. Wait for updates to finish, then export again.');
      }
    };
    const record = async (content: Blob | string, filename: string) => {
      if (settled) return;
      try {
        completeCapture();
        const blob = typeof content === 'string' ? await this.blobFromDataUrl(content) : content;
        const mimeType = blob.type.split(';')[0] as InvestigationFigure['mimeType'];
        if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(mimeType)) throw new Error('The exported image format cannot be included in the report.');
        const dataUrl = await this.dataUrl(new Blob([blob], { type: mimeType }));
        const image = new Image(); image.src = dataUrl; await image.decode();
        if (!image.naturalWidth || !image.naturalHeight) throw new Error('The exported image has no visible dimensions.');
        context.inputChecksum = await investigationChecksum(data);
        const evidenceId = await investigationChecksum(evidence);
        const sha256 = await investigationFigureChecksum(new Uint8Array(await blob.arrayBuffer()));
        // A late image from a replaced investigation must never attach to the newly opened one.
        if (this.common.session !== session) return;
        const figure: InvestigationFigure = { id: crypto.randomUUID(), view, filename, mimeType, dataUrl, sha256, exportedAt, software, evidenceId,
          width: image.naturalWidth, height: image.naturalHeight, context };
        workspace.figureEvidence = { ...(workspace.figureEvidence || {}), [evidenceId]: evidence };
        workspace.figures = [...(workspace.figures || []), figure];
        this.common.investigationCalculations.notifyChanged(session, 'presentation');
      } finally { cancel(); }
    };
    return { record, cancel, completeCapture, options: Object.freeze(investigationCopy(options)), save: async (content, filename) => {
      if (settled) return;
      try {
        completeCapture();
        const blob = typeof content === 'string' ? await this.blobFromDataUrl(content) : content;
        await record(blob, filename);
        if (guardCapture && this.common.session !== session) return;
        const hook = (window as any).__mtTestSaveAs;
        if (typeof hook === 'function') hook(blob, filename);
        else saveAs(blob, filename);
      } finally { cancel(); }
    } };
  }

  async flush(session: any): Promise<void> {
    await Promise.all([...(this.pending.get(session) || [])]);
  }
  private captureFingerprint(view: string, session: any): string {
    const workspace = this.common.investigationSessions.workspace(session);
    // Exclude the figure archive and runtime objects; adding an image cannot change analytical inputs.
    return canonicalInvestigationJson({ data:session.data, files:session.files || [], settings:session.style.widgets,
      filters:session.state || {}, cohorts:workspace.cohorts, selectedCohortIds:workspace.selectedCohortIds,
      edgeLayers:workspace.edgeLayers, scopes:workspace.scopes, calculations:workspace.calculations,
      calculationCohorts:workspace.calculationCohorts, cohortResults:workspace.cohortResults,
      viewStates:this.captureViewStates(view, workspace.viewStates || {}), readableView:this.captureImageText(view) });
  }
  private captureImageText(view: string): any {
    const visuals = this.common.visuals;
    if (!visuals) return { panes: [] };
    const targets: Array<[string, any]> = [
      ['2D Network', visuals.twoD], ['Map', visuals.gisMap], ['Table', visuals.tableComp],
      ['Network Statistics', visuals.networkStatistics], ['Phylogenetic Tree', visuals.phylogenetic],
      ['Alignment View', visuals.alignment], ['Heatmap', visuals.heatmap], ['Bubble', visuals.bubble],
      ['Sankey', visuals.sankey], ['Epi Curve', visuals.epiCurve], ['Gantt Chart', visuals.gantt],
      ['Aggregate', visuals.aggregate], ['Crosstab', visuals.crossTab], ['Key tables', visuals.keyTables],
    ];
    const panes = targets.filter(([name]) => view === 'Dashboard' || name === view || name === 'Key tables').flatMap(([name,target]) => {
      const root: HTMLElement | undefined = target?.rootHtmlElement;
      if (!root?.getClientRects().length) return [];
      const visible = (element: Element) => !!element.getClientRects().length && !element.closest('[aria-hidden="true"],.p-dialog,.p-select-overlay');
      const labels = [...new Set(Array.from(root.querySelectorAll('svg text')).filter(visible).map(element => element.textContent?.trim()).filter(Boolean))];
      const tables: InvestigationCapturedTable[] = Array.from(root.querySelectorAll<HTMLTableElement>('table')).filter(visible)
        .map(table => captureInvestigationTable(table, name, visible)).filter((table): table is InvestigationCapturedTable => !!table);
      // Plotly's public graphDiv.data contains the displayed heatmap matrix. Copy
      // only its literal labels/values, not traces, caches or renderer objects.
      root.querySelectorAll('.js-plotly-plot').forEach((plot: any) => {
        (Array.isArray(plot.data) ? plot.data : []).forEach(trace => {
          if (trace.type !== 'heatmap' || !Array.isArray(trace.z) || !Array.isArray(trace.x) || !Array.isArray(trace.y)) return;
          tables.push({ semanticsVersion: 1, title: 'Heatmap values', rowHeaderColumns: [0], headers: ['Row', ...trace.x.map(String)],
            rows: trace.y.map((label,index) => [String(label), ...trace.x.map((_,column) => {
              const number = trace.z[index]?.[column]; return number == null ? 'Not recorded' : String(number);
            })]) });
        });
      });
      return labels.length || tables.length ? [{ view: name, labels, tables }] : [];
    });
    return { panes };
  }
  private captureViewStates(view: string, saved: InvestigationFigure['context']['viewStates']): InvestigationFigure['context']['viewStates'] {
    const states = investigationCopy(saved), visuals = this.common.visuals;
    if (!visuals) return states;
    if (view === '2D Network' || view === 'Dashboard') {
      const network = visuals.twoD?.captureInvestigationState?.();
      if (network) states['2D Network'] = investigationCopy({ ...network.viewState, camera: network.camera, positions: network.nodes });
    }
    for (const [name, target] of [['Map', visuals.gisMap], ['Phylogenetic Tree', visuals.phylogenetic], ['Heatmap', visuals.heatmap],
      ['Alignment View', visuals.alignment], ['Table', visuals.tableComp], ['Network Statistics', visuals.networkStatistics]] as const) {
      if (view !== name && view !== 'Dashboard') continue;
      const state = target?.captureInvestigationViewState?.();
      if (state !== undefined) states[name] = investigationCopy(state);
    }
    return states;
  }
  private async blobFromDataUrl(value: string): Promise<Blob> {
    if (!/^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error('The exported image is not a supported embedded image.');
    const [header, body] = value.split(',');
    return new Blob([Uint8Array.from(atob(body), character => character.charCodeAt(0))], { type: header.slice(5, -7) });
  }
  private dataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
  }
}
