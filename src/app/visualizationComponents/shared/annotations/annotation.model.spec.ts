import { annotationContext, annotationLines, normalizeAnnotations, VisualizationAnnotation } from './annotation.model';
import { viewAnnotationContext } from './annotation-adapters';

describe('visualization annotation persistence and meaning', () => {
  const record = (): VisualizationAnnotation => ({ id: 'a', surface: '2D Network', context: '{"kind":"2D Network","version":1}',
    text: 'A note', fontSize: 16, color: '#123abc', width: 180, anchor: { kind: 'item', key: 'node:original-id', offset: { x: 12, y: -20 } } });
  it('opens an older session without annotations with empty annotation state', () => {
    expect(normalizeAnnotations(undefined)).toEqual({ version: 1, records: [], viewSettings: {} });
  });
  it('preserves an unavailable item reference across serialization', () => {
    const input = { version: 1 as const, records: [record()], viewSettings: { Sankey: { SankeyFieldNames: ['country', 'cluster'] } } };
    expect(normalizeAnnotations(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });
  it('retains valid notes when another saved record is malformed', () => {
    const input = { version: 1, records: [record(), { ...record(), id: 'b', anchor: { kind: 'fixed', x: Infinity, y: 0 } }] };
    expect(normalizeAnnotations(input).records.map(r => r.id)).toEqual(['a']);
  });
  it('rejects duplicate IDs and invalid dimensions or colors', () => {
    expect(normalizeAnnotations({ version: 1, records: [record(), record(), { ...record(), id: 'b', fontSize: -4 }, { ...record(), id: 'c', color: 'url(example)' }] }).records.length).toBe(1);
  });
  it('does not share mutable saved anchors with a caller', () => {
    const source = record(), state = normalizeAnnotations({ version: 1, records: [source] });
    source.text = 'changed';
    expect(state.records[0].text).toBe('A note');
    expect(state.records[0].anchor).not.toBe(source.anchor);
  });
  it('canonicalizes object keys but preserves semantic array order', () => {
    expect(annotationContext({ b: 2, a: 1 })).toBe(annotationContext({ a: 1, b: 2 }));
    expect(annotationContext(['a', 'b'])).not.toBe(annotationContext(['b', 'a']));
  });
  it('keeps camera, renderer, dimensions and colors out of network context', () => {
    expect(viewAnnotationContext('2D Network', { sigmaActive: false, width: 10 })).toEqual(viewAnnotationContext('2D Network', { sigmaActive: true, width: 500, zoom: 2 }));
  });
  it('restores a plot context when the original fields return', () => {
    const view = { selectedDataLayout: 'wide', selectedValueKey: 'A' };
    const original = annotationContext(viewAnnotationContext('Heatmap', view));
    view.selectedValueKey = 'B';
    expect(annotationContext(viewAnnotationContext('Heatmap', view))).not.toBe(original);
    view.selectedValueKey = 'A';
    expect(annotationContext(viewAnnotationContext('Heatmap', view))).toBe(original);
  });
  it('distinguishes a new Gantt entry from a similarly named deleted entry', () => {
    const first = { ganttEntries: [{ id: 'one', entryName: 'Symptoms', startDate: 'start', endDate: 'end' }] };
    const other = { ganttEntries: [{ ...first.ganttEntries[0], id: 'two' }] };
    expect(annotationContext(viewAnnotationContext('Gantt Chart', first))).not.toBe(annotationContext(viewAnnotationContext('Gantt Chart', other)));
  });
  it('distinguishes map census-tract sources', () => {
    const context = (field: string) => annotationContext(viewAnnotationContext('Map', { widgets: { 'map-field-tract': field } }));
    expect(context('residence')).not.toBe(context('exposure'));
  });
  it('treats the field defining Epi Curve stacks as semantic while ignoring its colors', () => {
    const view = { widgets: { 'epiCurve-stackColorBy': 'Node Color', 'node-color-variable': 'State', color: '#000000' } };
    const original = annotationContext(viewAnnotationContext('Epi Curve', view));
    view.widgets.color = '#ffffff';
    expect(annotationContext(viewAnnotationContext('Epi Curve', view))).toBe(original);
    view.widgets['node-color-variable'] = 'Lineage';
    expect(annotationContext(viewAnnotationContext('Epi Curve', view))).not.toBe(original);
  });
  it('keeps Epi Curve notes with their original cumulative and continuous-bin modes', () => {
    const view = { widgets: { 'epiCurve-cumulative': false, 'epiCurve-stackColorBy': 'Node Color', 'epiCurve-continuousBinCount': 5 } };
    const original = annotationContext(viewAnnotationContext('Epi Curve', view));
    view.widgets['epiCurve-cumulative'] = true;
    expect(annotationContext(viewAnnotationContext('Epi Curve', view))).not.toBe(original);
    view.widgets['epiCurve-cumulative'] = false;
    expect(annotationContext(viewAnnotationContext('Epi Curve', view))).toBe(original);
    view.widgets['epiCurve-continuousBinCount'] = 10;
    expect(annotationContext(viewAnnotationContext('Epi Curve', view))).not.toBe(original);
  });
  it('ignores Hulls runtime revisions and pagination while preserving group ownership', () => {
    const view = { plot: { id: 'dates' }, metadata: { groupId: 'A', revision: 1, page: 1, configuration: { date: 'onset' } } };
    const original = annotationContext(viewAnnotationContext('Analytical Hulls', view));
    view.metadata.revision = 3; view.metadata.page = 2;
    expect(annotationContext(viewAnnotationContext('Analytical Hulls', view))).toBe(original);
    view.metadata.groupId = 'B';
    expect(annotationContext(viewAnnotationContext('Analytical Hulls', view))).not.toBe(original);
  });
  it('wraps plain text without splitting Unicode code points and preserves blank lines', () => {
    expect(annotationLines('abc\n\n😀😀', 2, s => Array.from(s).length)).toEqual(['ab', 'c', '', '😀😀']);
    expect(annotationLines('<script>text</script>', 100, s => s.length)).toEqual(['<script>text</script>']);
  });
});
