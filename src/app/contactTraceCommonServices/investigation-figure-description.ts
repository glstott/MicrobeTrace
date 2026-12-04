import { InvestigationFigureSummary, InvestigationFigureEvidence, InvestigationFigureEvidenceSummary,
  investigationNodeId, investigationEdgeId, investigationEndpointId, investigationOrigins } from './investigation-state';

export interface FigureTextTable { title: string; headers: string[]; rows: string[][]; rowHeaderColumns?: number[]; description?: string }
const value = (item: unknown): string => item === undefined || item === null ? 'Not recorded'
  : typeof item === 'boolean' ? item ? 'Yes' : 'No' : typeof item === 'object' ? JSON.stringify(item) : String(item);

/** Text alternatives use only the figure's frozen inputs, never current state or new analyses. */
export function figureTextTables(figure: InvestigationFigureSummary, evidence?: InvestigationFigureEvidence,
  summary?: InvestigationFigureEvidenceSummary): FigureTextTable[] {
  const context = figure.context, settings = context.settings;
  const layers = evidence?.edgeLayers || summary?.edgeLayers || [];
  const layerFor = (source: string) => layers.find(layer => layer.source === source);
  const sourceName = (source: string) => {
    const layer = layerFor(source);
    return layer ? `${layer.name} (${context.enabledLayerIds.includes(layer.id) ? 'enabled' : 'disabled'})` : source;
  };
  const nodeById = new Map((evidence?.data.nodes || []).map(node => [investigationNodeId(node), node]));
  const edgeById = new Map((evidence?.data.links || []).map(edge => [investigationEdgeId(edge), edge]));
  const nodes = context.visibleNodeIds.map(id => ({ id, node: nodeById.get(id) }));
  const edges = context.visibleEdgeIds.map(id => ({ id, edge: edgeById.get(id) }));
  const fields = [...new Set(['node-color-variable', 'node-symbol-variable', 'node-shape-variable', 'node-size-variable', 'polygons-foci']
    .map(key => settings[key]).filter(field => typeof field === 'string' && field && field !== 'None'))] as string[];
  const labelField = settings['node-label-variable'];
  const selected = nodes.filter(({node}) => node?.selected === true).map(({id}) => id);
  const tables: FigureTextTable[] = [{ title: 'Captured scope and key', headers: ['Setting', 'Saved value'], rows: [
    ['Shared-filter node count', String(nodes.length)], ['Shared-filter relationship count', String(edges.length)],
    ['Selected shared-filter nodes', evidence ? selected.join(', ') || 'None' : 'Not recorded'],
    ['Threshold field', value(settings['link-sort-variable'])], ['Threshold', value(settings['link-threshold'])],
    ['Distance metric', value(settings['default-distance-metric'])], ['Nearest-neighbor filtering', value(settings['link-show-nn'])],
  ] }];
  if (nodes.length) tables.push({ title: 'Node labels and keys', headers: ['Node ID', 'Recorded label', 'Selected at export', ...fields],
    rows: nodes.map(({id,node}) => [id, node ? value(labelField && labelField !== 'None' ? node[labelField] ?? node.label ?? id : node.label ?? id) : 'Not recorded',
      value(node?.selected), ...fields.map(field => value(node?.[field]))]) });
  if (edges.length) tables.push({ title: 'Relationship endpoints and source memberships',
    headers: ['Relationship ID', 'From', 'To', 'Recorded source memberships', value(settings['link-sort-variable'] ?? 'Distance'), 'Selected at export'],
    rows: edges.map(({id,edge}) => [id, edge ? investigationEndpointId(edge.source) : 'Not recorded',
      edge ? investigationEndpointId(edge.target) : 'Not recorded', edge ? investigationOrigins(edge).map(sourceName).join('; ') || 'Not recorded' : 'Not recorded',
      value(edge?.[settings['link-sort-variable'] || 'distance']), value(edge?.selected)]) });
  const memberships = new Map<string, number>();
  edges.forEach(({edge}) => investigationOrigins(edge).forEach(source => memberships.set(source, (memberships.get(source) || 0) + 1)));
  if (memberships.size) tables.push({ title: 'Relationship source key', headers: ['Source', 'Shared-filter relationships carrying this source'],
    rows: [...memberships].map(([source,count]) => [sourceName(source), String(count)]) });
  // New exports retain the labels/tables actually available in each view, including dashboard panes.
  const panes = context.options?.readableView?.panes;
  if (Array.isArray(panes)) panes.filter(pane => pane && typeof pane === 'object').forEach(pane => {
    if (Array.isArray(pane.labels) && pane.labels.length) tables.push({ title: `${pane.view}: captured labels`, headers: ['Label'], rows: pane.labels.map(label => [value(label)]) });
    if (Array.isArray(pane.tables)) pane.tables.forEach((table, index) => {
      if (!table || !Array.isArray(table.headers) || !Array.isArray(table.rows)) return;
      // Older captures incorrectly called the first Network metric a heading. Repair
      // its reading equivalent only; the frozen image/archive/checksum stay unchanged.
      const oldMetrics = !table.semanticsVersion && pane.view === '2D Network' && table.headers.length === 2
        && /^Nodes(?:\s*\(Selected\))?$/i.test(String(table.headers[1]).trim());
      if (oldMetrics) {
        tables.push({ title: '2D Network: Network summary', headers: ['Metric', 'Value'], rowHeaderColumns: [0],
          rows: [table.headers, ...table.rows].map(row => row.length === 1
            ? ['Link threshold', String(row[0]).replace(/^Link Threshold\s*=\s*/i, '')] : [value(row[1]), value(row[0])]) });
      } else tables.push({ title: `${pane.view}: ${table.title || `captured table ${index + 1}`}`,
        headers: table.headers.map(value), rows: table.rows.map(row => table.headers.map((_,column) => row?.[column] == null ? '' : value(row[column]))),
        rowHeaderColumns: Array.isArray(table.rowHeaderColumns) ? table.rowHeaderColumns.filter(c => Number.isInteger(c) && c >= 0 && c < table.headers.length)
          : table.headers.length > 1 && ['Key tables', 'Crosstab', 'Table', 'Heatmap'].includes(pane.view) ? [0] : undefined,
        ...(typeof table.description === 'string' ? { description: table.description } : {}) });
    });
  });
  return tables;
}
