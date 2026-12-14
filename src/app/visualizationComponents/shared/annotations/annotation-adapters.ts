import { AnnotationAdapter, AnnotationItem, AnnotationPoint, AnnotationPosition, annotationContext } from './annotation.model';

const element = (value: any): Element | null => value?.nativeElement ?? value ?? null;
const point = (x: number, y: number): AnnotationPoint | null => Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
const pick = (source: any, keys: string[]) => Object.fromEntries(keys.map(k => [k, source?.[k]]));
// An unset Bubble axis uses an undefined category. Keep that category serializable
// and distinct from null and from the literal text "undefined".
const categoryKey = (value: unknown): string => annotationContext(value) ?? 'undefined';

export const annotationSettingFields: Record<string, string[]> = {
  'Gantt Chart': ['ganttEntries', 'ganttEntryCount'],
  'Sankey': ['SankeyFieldNames'],
  'Alignment View': ['startPos', 'endPos', 'selectedSeqType', 'translationSetting'],
};

/** Context membership is explicit. Presentation, camera and runtime revisions are deliberately absent. */
export function viewAnnotationContext(kind: string, v: any): unknown {
  const w = v.widgets ?? v.commonService?.session?.style?.widgets ?? {};
  switch (kind) {
    case '2D Network': return { version: 1, kind, metric: w['default-distance-metric'] };
    case 'Bubble': return { version: 1, kind, ...pick(v, ['xVariable', 'yVariable', 'xVarDate', 'yVarDate', 'SelectedNodeCollapsingTypeVariable']) };
    case 'Transmission Chain Explorer': return { version: 1, kind, ...pick(w, ['transmission-chain-date-field', 'transmission-chain-y-axis-field']) };
    case 'Map': return { version: 1, kind, ...pick(w, ['map-field-lat', 'map-field-lon', 'map-field-tract', 'map-field-zipcode', 'map-field-county', 'map-field-state', 'map-field-country', 'map-floorplan-image-show']),
      floorplan: contentIdentity(v.commonService?.session?.data?.floorplanImage), floorplanBounds: v.commonService?.session?.data?.floorplanImageBounds };
    case 'Epi Curve': return { version: 1, kind, ...pick(v, ['SelectedDateFieldVariable', 'SelectedDateFieldVariable2', 'SelectedDateFieldVariable3', 'selectedGraphType']),
      ...pick(w, ['epiCurve-binSize', 'epiCurve-stackColorBy', 'epiCurve-cumulative']),
      stackField: w['epiCurve-stackColorBy'] === 'Node Color' ? w['node-color-variable'] : undefined,
      continuousBins: w['epiCurve-stackColorBy'] === 'Node Color' ? w['epiCurve-continuousBinCount'] : undefined };
    case 'Heatmap': return { version: 1, kind, ...pick(v, ['selectedDataLayout', 'selectedXVariable', 'selectedYVariable', 'selectedValueKey', 'selectedColumnVariables', 'summaryStatistic']),
      metric: w['default-distance-metric'] };
    case 'Gantt Chart': return { version: 1, kind, entries: (v.ganttEntries || []).map((e: any) => pick(e, ['id', 'entryName', 'startDate', 'endDate'])) };
    case 'Phylogenetic Tree': return { version: 1, kind, ...pick(v, ['SelectedTreeTypeVariable', 'SelectedTreeLayoutVariable']),
      tree: treeKey(v.tree?.hierarchy) };
    case 'Alignment View': return { version: 1, kind, ...pick(v, ['startPos', 'endPos', 'selectedSeqType', 'translationSetting']) };
    case 'Sankey': return { version: 1, kind, fields: v.SankeyFieldNames };
    case 'Analytical Hulls': return { version: 1, kind, plot: v.plot?.id, group: v.metadata?.groupId ?? 'overview',
      configuration: v.metadata?.configuration, unit: v.plot?.unit, plotKind: v.plot?.kind };
    default: return { version: 1, kind };
  }
}
const treeKeys = new WeakMap<object, string>();
const contentKeys = new Map<string, string>();
function contentIdentity(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (!contentKeys.has(value)) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < value.length; i++) { const n = value.charCodeAt(i); a = Math.imul(a ^ n, 16777619); b = Math.imul(b, 33) ^ n; }
    if (contentKeys.size >= 8) contentKeys.clear();
    contentKeys.set(value, [value.length, a >>> 0, b >>> 0].join(':'));
  }
  return contentKeys.get(value)!;
}
function treeKey(hierarchy: any): string {
  if (!hierarchy) return '';
  if (!treeKeys.has(hierarchy)) {
    // Exclude generated GUIDs and all layout coordinates; topology and branch lengths identify the source.
    const encode = (n: any): any => [n.data?.id ?? n.data?.name ?? '', n.data?.length ?? n.data?.distance ?? 0, (n.children || []).map(encode)];
    treeKeys.set(hierarchy, contentIdentity(annotationContext(encode(hierarchy))));
  }
  return treeKeys.get(hierarchy)!;
}
function nativeSvgPoint(svg: SVGGraphicsElement, p: AnnotationPoint, inverse = false): AnnotationPoint | null {
  if (typeof svg.getScreenCTM !== 'function') return null;
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const result = new DOMPoint(p.x, p.y).matrixTransform(inverse ? matrix.inverse() : matrix);
  return point(result.x, result.y);
}

export function createAnnotationAdapter(kind: string, v: any, root: HTMLElement, dataset: () => string = () => ''): AnnotationAdapter {
  const cy = () => !v.sigmaActive && v.cy && !v.cy.destroyed?.() ? v.cy : null;
  const sigma = () => v.sigmaActive ? v.sigmaRenderer : null;
  const map = () => v.lmap ?? (v.map?.latLngToContainerPoint ? v.map : null);
  const surface = (): Element | null => {
    if (kind === '2D Network') return element(v.sigmaActive ? v.sigmaContainer : v.cyContainer);
    if (cy()) return cy().container();
    if (kind === 'Map') return map()?.getContainer() ?? root.querySelector('.map-container');
    if (kind === 'Epi Curve') return element(v.epiCurveSVGElement);
    if (kind === 'Heatmap') return root.querySelector('.js-plotly-plot');
    if (kind === 'Alignment View') return root.querySelector('.canvasHolder');
    if (kind === 'Analytical Hulls') return element(v.figure);
    if (kind === 'Phylogenetic Tree') return root.querySelector('#phylocanvas svg');
    if (kind === 'Gantt Chart') return root.querySelector('ngx-gantt-chart svg');
    if (kind === 'Sankey') return root.querySelector('#sankey-container svg');
    return null;
  };
  const viewport = (client: AnnotationPoint): AnnotationPoint | null => {
    const b = surface()?.getBoundingClientRect();
    return b ? point(client.x - b.left, client.y - b.top) : null;
  };
  const plane = (): SVGGraphicsElement | null => {
    const svg = surface();
    return (kind === 'Phylogenetic Tree' ? svg?.querySelector('.tidytree-nodes')?.parentElement : svg) as unknown as SVGGraphicsElement;
  };
  const svgProject = (p: AnnotationPoint): AnnotationPoint | null => {
    const svg = plane();
    const client = svg && nativeSvgPoint(svg, p);
    return client ? viewport(client) : null;
  };
  const svgUnproject = (p: AnnotationPoint): AnnotationPoint | null => {
    const svg = plane(), b = surface()?.getBoundingClientRect();
    return svg && b ? nativeSvgPoint(svg, { x: b.left + p.x, y: b.top + p.y }, true) : null;
  };
  const heatAxes = () => (surface() as any)?._fullLayout;
  const heatProject = (x: number, y: number) => {
    const f = heatAxes(); return f?.xaxis && f?.yaxis ? point(f.xaxis._offset + f.xaxis.l2p(x), f.yaxis._offset + f.yaxis.l2p(y)) : null;
  };
  const alignmentColumnX = (column: number) => {
    const offset = column - v.startPos;
    return v.spanWidth * (v.selectedSeqType === 'aa' ? Math.floor(offset / 3) : v.selectedSeqType === 'codon' ? offset + Math.floor(offset / 3) : offset);
  };
  const alignmentColumn = (x: number) => {
    const index = Math.max(0, Math.floor(x / v.spanWidth));
    return v.startPos + (v.selectedSeqType === 'aa' ? index * 3 : v.selectedSeqType === 'codon' ? index - Math.floor((index + 1) / 4) : index);
  };
  function project(value: AnnotationPosition): AnnotationPoint | null {
    if (kind === 'Bubble' && value.xCategory !== undefined) {
      const x = v.X_categories.findIndex((c: unknown) => categoryKey(c) === value.xCategory);
      const y = v.Y_categories.findIndex((c: unknown) => categoryKey(c) === value.yCategory);
      if (x < 0 || y < 0) return null;
      value = { x: (x + Number(value.dx || 0)) * v.scaleFactor, y: (y + Number(value.dy || 0)) * v.scaleFactor };
    }
    if (cy()) { const z = cy().zoom(), p = cy().pan(); return point(Number(value.x) * z + p.x, Number(value.y) * z + p.y); }
    const renderer = sigma()?.getRenderer();
    if (renderer) return renderer.graphToViewport({ x: Number(value.x), y: Number(value.y) });
    if (kind === 'Map' && map()) { const p = map().latLngToContainerPoint([Number(value.lat), Number(value.lng)]); return point(p.x, p.y); }
    if (kind === 'Heatmap') {
      const m = v.lastHeatmapMatrix;
      if (value.xKey !== undefined && m) {
        const x = m.xKeys.indexOf(String(value.xKey)), y = m.yKeys.indexOf(String(value.yKey));
        return x < 0 || y < 0 ? null : heatProject(x + Number(value.dx || 0), y + Number(value.dy || 0));
      }
      return heatProject(Number(value.x), Number(value.y));
    }
    if (kind === 'Epi Curve' && v.x && v.y) return point(v.x(new Date(Number(value.date))) + v.margin.left, v.y(Number(value.count)) + v.margin.top);
    if (kind === 'Gantt Chart' && v.ganttChartElement) {
      const chart = v.ganttChartElement, service = v.ganttChartService;
      const index = service.ganttPhases.indexOf(String(value.row));
      return index < 0 ? null : svgProject({ x: chart.chartStartX + service.transformGanttDate(new Date(Number(value.date))), y: chart.yPadding + (index + .5) * v.gridWidthY });
    }
    if (kind === 'Alignment View') {
      const holder = surface() as HTMLElement;
      const index = (v.nodesWithSeq || []).findIndex((i: number) => String(v.commonService.session.data.nodes[i]?._id) === String(value.row));
      if (!holder || index < 0) return null;
      const column = Number(value.column);
      if (column < v.startPos || column > v.endPos) return null;
      return point(alignmentColumnX(column) - holder.scrollLeft, index * v.spanHeight - holder.scrollTop);
    }
    if (kind === 'Sankey') return svgProject({ x: Number(value.x) * v.svgWidth, y: Number(value.y) * v.svgHeight });
    return svgProject({ x: Number(value.x), y: Number(value.y) });
  }
  function unproject(p: AnnotationPoint): AnnotationPosition | null {
    if (cy()) {
      const z = cy().zoom(), pan = cy().pan(), x = (p.x - pan.x) / z, y = (p.y - pan.y) / z;
      if (kind === 'Bubble' && v.X_categories?.length && v.Y_categories?.length) {
        const xi = Math.max(0, Math.min(v.X_categories.length - 1, Math.round(x / v.scaleFactor)));
        const yi = Math.max(0, Math.min(v.Y_categories.length - 1, Math.round(y / v.scaleFactor)));
        return { xCategory: categoryKey(v.X_categories[xi]), yCategory: categoryKey(v.Y_categories[yi]), dx: x / v.scaleFactor - xi, dy: y / v.scaleFactor - yi };
      }
      return { x, y };
    }
    const renderer = sigma()?.getRenderer();
    if (renderer) return renderer.viewportToGraph(p);
    if (kind === 'Map' && map()) { const ll = map().containerPointToLatLng([p.x, p.y]); return { lat: ll.lat, lng: ll.lng }; }
    if (kind === 'Heatmap') {
      const f = heatAxes(), m = v.lastHeatmapMatrix;
      if (!f?.xaxis || !m) return null;
      const x = f.xaxis.p2l(p.x - f.xaxis._offset), y = f.yaxis.p2l(p.y - f.yaxis._offset), xi = Math.round(x), yi = Math.round(y);
      return m.xKeys[xi] !== undefined && m.yKeys[yi] !== undefined ? { xKey: m.xKeys[xi], yKey: m.yKeys[yi], dx: x - xi, dy: y - yi } : null;
    }
    if (kind === 'Epi Curve') return v.x?.invert ? { date: +v.x.invert(p.x - v.margin.left), count: v.y.invert(p.y - v.margin.top) } : null;
    if (kind === 'Alignment View') {
      const holder = surface() as HTMLElement, row = Math.floor((p.y + holder.scrollTop) / v.spanHeight);
      const node = v.commonService.session.data.nodes[v.nodesWithSeq[row]];
      return node ? { row: String(node._id), column: alignmentColumn(p.x + holder.scrollLeft) } : null;
    }
    const q = svgUnproject(p);
    if (!q) return null;
    if (kind === 'Sankey') return { x: q.x / v.svgWidth, y: q.y / v.svgHeight };
    if (kind === 'Gantt Chart') {
      const service = v.ganttChartService, chart = v.ganttChartElement;
      const row = service.ganttPhases[Math.floor((q.y - chart.yPadding) / v.gridWidthY)];
      const x0 = service.transformGanttDate(new Date(0)), x1 = service.transformGanttDate(new Date(86400000));
      return row && x1 !== x0 ? { row: String(row), date: (q.x - chart.chartStartX - x0) / (x1 - x0) * 86400000 } : null;
    }
    return { x: q.x, y: q.y };
  }
  function cyKey(node: any): string | null {
    const d = node.data();
    if (node.hasClass('axisLabel') || node.hasClass('X_axis') || node.hasClass('Y_axis')) return null;
    if (kind === 'Bubble' && v.SelectedNodeCollapsingTypeVariable) {
      const raw = (v.visibleData || []).find((r: any) => String(r.index) === String(d.index) || String(r.id) === node.id());
      return raw?.annotationKey ?? annotationContext({ aggregate: true, x: v.X_categories?.[raw?.Xgroup ?? d.Xgroup], y: v.Y_categories?.[raw?.Ygroup ?? d.Ygroup] });
    }
    return node.isNode() ? 'node:' + node.id() : edgeKey(node.source().id(), node.target().id(), d);
  }
  function edgeKey(source: string, target: string, data: any): string {
    const raw = data?.raw ?? data;
    const origin = Array.isArray(raw?.origin) ? [...raw.origin].sort() : raw?.origin ?? '';
    return 'edge:' + annotationContext([source, target, origin]);
  }
  function markKey(mark: Element): string | null {
    const explicit = mark.getAttribute('data-annotation-key'); if (explicit) return explicit;
    const d = (mark as any).__data__;
    if (kind === 'Epi Curve' && d?.x0 !== undefined) return annotationContext({ bin: [+d.x0, +d.x1], series: mark.getAttribute('data-annotation-series') ?? '' });
    if (kind === 'Sankey') {
      const field = v.SankeyFieldNames[Number(mark.getAttribute('data-layer'))];
      if (mark.hasAttribute('data-name')) return annotationContext(['node', field, mark.getAttribute('data-name')]);
      if (mark.hasAttribute('data-source')) return annotationContext(['link', v.SankeyFieldNames[Number(mark.getAttribute('data-source-layer'))], mark.getAttribute('data-source'), v.SankeyFieldNames[Number(mark.getAttribute('data-target-layer'))], mark.getAttribute('data-target')]);
    }
    if (kind === 'Phylogenetic Tree' && d?.data) {
      const ids = (d.leaves?.() || [d]).map((n: any) => String(n.data?.id ?? n.data?.name ?? '')).sort();
      return annotationContext(['clade', ids]);
    }
    if (kind === 'Analytical Hulls' && mark.hasAttribute('data-plot-bar')) {
      const r = v.chartRows[Number(mark.getAttribute('data-plot-bar'))];
      return r ? annotationContext([r.id ?? r.label, r.lower, r.upper]) : null;
    }
    return null;
  }
  function items(): AnnotationItem[] {
    if (cy()) return cy().elements(':visible').toArray().map((n: any) => {
      const key = cyKey(n), p = n.isNode() ? n.renderedPosition() : n.renderedMidpoint();
      let label = n.isNode() ? String(n.data('label') ?? n.data('name') ?? n.id()) : n.source().id() + ' → ' + n.target().id();
      if (kind === 'Bubble' && v.SelectedNodeCollapsingTypeVariable) {
        const raw = (v.visibleData || []).find((r: any) => String(r.id) === n.id());
        if (raw) label = String(v.X_categories[raw.Xgroup]) + ' / ' + String(v.Y_categories[raw.Ygroup]);
      }
      return key && p ? { key, label, point: p } : null;
    }).filter(Boolean);
    const renderer = sigma()?.getRenderer(), graph = sigma()?.getDisplayGraph();
    if (renderer && graph) {
      const result = graph.nodes().map((id: string) => ({ key: 'node:' + id, label: id, point: renderer.graphToViewport(graph.getNodeAttributes(id)) }));
      graph.forEachEdge((id: string, attributes: any, source: string, target: string) => {
        const a = renderer.graphToViewport(graph.getNodeAttributes(source)), b = renderer.graphToViewport(graph.getNodeAttributes(target));
        result.push({ key: edgeKey(source, target, attributes.raw), label: source + ' → ' + target, point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
      });
      return result;
    }
    if (kind === 'Map') {
      const result: AnnotationItem[] = [];
      Object.entries(v.mapNodeMarkersById || {}).forEach(([id, marker]: [string, any]) => {
        if (!map()?.hasLayer(marker) || !marker.getLatLng) return;
        const p = map().latLngToContainerPoint(marker.getLatLng());
        result.push({ key: String(id), label: String(id), point: { x: p.x, y: p.y } });
      }); return result;
    }
    if (kind === 'Heatmap') {
      const m = v.lastHeatmapMatrix;
      if (!m) return [];
      const result: AnnotationItem[] = [];
      for (let y = 0; y < m.yLabels.length; y++) for (let x = 0; x < m.xLabels.length; x++) {
        if (m.z[y]?.[x] == null) continue;
        const p = heatProject(x, y); if (!p) continue;
        result.push({ key: annotationContext([m.xKeys?.[x] ?? m.xLabels[x], m.yKeys?.[y] ?? m.yLabels[y]]), label: m.yLabels[y] + ' / ' + m.xLabels[x], point: p });
      }
      return result;
    }
    if (kind === 'Alignment View') {
      const holder = surface() as HTMLElement; if (!holder) return [];
      const result: AnnotationItem[] = [];
      const from = Math.max(0, Math.floor(holder.scrollTop / v.spanHeight));
      const to = Math.min(v.nodesWithSeq.length, Math.ceil((holder.scrollTop + holder.clientHeight) / v.spanHeight));
      const startColumn = alignmentColumn(holder.scrollLeft), endColumn = Math.min(v.endPos, alignmentColumn(holder.scrollLeft + holder.clientWidth));
      for (let row = from; row < to; row++) {
        const index = v.nodesWithSeq[row];
        const id = String(v.commonService.session.data.nodes[index]?._id);
        for (let column = startColumn; column <= endColumn; column += v.selectedSeqType === 'aa' ? 3 : 1) {
          const p = project({ row: id, column });
          if (p) result.push({ key: annotationContext([id, column]), label: id + ' · column ' + column, point: { x: p.x, y: p.y + v.spanHeight / 2 } });
        }
      }
      return result;
    }
    const selector = kind === 'Phylogenetic Tree' ? '.tidytree-node' : kind === 'Analytical Hulls' ? '[data-plot-bar]' : kind === 'Gantt Chart' ? '[data-annotation-key]' : kind === 'Sankey' ? '.sankey-node-rect,.sankey-link-path' : 'rect';
    const result: AnnotationItem[] = [];
    surface()?.querySelectorAll(selector).forEach(mark => {
      const key = markKey(mark), r = (kind === 'Phylogenetic Tree' ? mark.querySelector('.tidytree-node-marker') || mark : mark).getBoundingClientRect();
      if (!key || !r.width || !r.height) return;
      const p = viewport({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      let label = mark.getAttribute('data-annotation-label') || mark.querySelector('title')?.textContent || key;
      if (kind === 'Sankey') label = mark.hasAttribute('data-name') ? v.SankeyFieldNames[Number(mark.getAttribute('data-layer'))] + ': ' + mark.getAttribute('data-name') : mark.getAttribute('data-source') + ' → ' + mark.getAttribute('data-target');
      if (kind === 'Phylogenetic Tree') { const d = (mark as any).__data__; label = d?.children?.length ? 'Branch · ' + (d.leaves?.().length || 0) + ' tips' : String(d?.data?.id ?? d?.data?.name ?? 'Tip'); }
      if (kind === 'Analytical Hulls') label = v.chartRows[Number(mark.getAttribute('data-plot-bar'))]?.label || label;
      if (p) result.push({ key, label, point: p });
    });
    return result;
  }
  function resolveItem(key: string): AnnotationItem | null {
    const c = cy();
    if (c && key.startsWith('node:')) {
      const node = c.getElementById(key.slice(5));
      return node.length && node.visible() ? { key, label: node.id(), point: node.renderedPosition() } : null;
    }
    const renderer = sigma()?.getRenderer(), graph = sigma()?.getDisplayGraph();
    if (renderer && key.startsWith('node:')) {
      const id = key.slice(5);
      return graph?.hasNode(id) ? { key, label: id, point: renderer.graphToViewport(graph.getNodeAttributes(id)) } : null;
    }
    if (renderer && key.startsWith('edge:')) {
      try {
        const [source, target] = JSON.parse(key.slice(5));
        if (!graph?.hasNode(source) || !graph.hasNode(target)) return null;
        const edge = graph.edges(source, target).find((id: string) => edgeKey(source, target, graph.getEdgeAttribute(id, 'raw')) === key);
        if (!edge) return null;
        const a = renderer.graphToViewport(graph.getNodeAttributes(source)), b = renderer.graphToViewport(graph.getNodeAttributes(target));
        return { key, label: source + ' → ' + target, point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      } catch { return null; }
    }
    if (kind === 'Map') {
      const marker = v.mapNodeMarkersById?.[key];
      if (!marker?.getLatLng || !map()?.hasLayer(marker)) return null;
      const p = map().latLngToContainerPoint(marker.getLatLng());
      return { key, label: key, point: { x: p.x, y: p.y } };
    }
    if (kind === 'Heatmap') {
      try {
        const [xKey, yKey] = JSON.parse(key), m = v.lastHeatmapMatrix;
        if (!m) return null;
        const x = m.xKeys.indexOf(xKey), y = m.yKeys.indexOf(yKey), p = heatProject(x, y);
        return x < 0 || y < 0 || m.z[y]?.[x] == null || !p ? null : { key, label: m.yLabels[y] + ' / ' + m.xLabels[x], point: p };
      } catch { return null; }
    }
    if (kind === 'Alignment View') {
      try {
        const [row, column] = JSON.parse(key), p = project({ row, column });
        return p ? { key, label: row + ' · column ' + column, point: { x: p.x, y: p.y + v.spanHeight / 2 } } : null;
      } catch { return null; }
    }
    return items().find(i => i.key === key) ?? null;
  }
  return { view: v, surfaceKey: kind === 'Analytical Hulls' ? kind + ':' + (v.plot?.id || '') : kind, surface,
    context: () => ({ dataset: dataset(), plot: viewAnnotationContext(kind, v) }), project, unproject, items, resolveItem };
}
