import { figureTextTables } from './investigation-figure-description';
import { InvestigationFigureSummary, InvestigationFigureEvidence } from './investigation-state';

describe('Captured figure text equivalents', () => {
  it('uses exact historical membership, labels, selection and all mixed-origin sources without widening empty scope', () => {
    const figure = { context: { visibleNodeIds: ['B','A'], visibleEdgeIds: ['AB'], enabledLayerIds: ['contact'],
      settings: { 'node-label-variable':'name','node-color-variable':'Region','link-sort-variable':'distance','link-threshold':0 },
      options: { readableView: { panes: [{view:'Map',labels:['Cases per county'],tables:[{headers:['County','Cases'],rows:[['North',0]]}]}] } } } } as unknown as InvestigationFigureSummary;
    const evidence = { data: { nodes: [{_id:'A',name:'Original <case>',selected:true,Region:'North'},
      {_id:'B',name:'Second case',selected:false,Region:'South'}, {_id:'hidden',selected:true}],
      links:[{id:'AB',source:{_id:'A'},target:'B',origin:['Contact'],_originAll:['Genetic','Contact'],distance:0}] },
      edgeLayers:[{id:'contact',source:'Contact',name:'Field contacts',enabled:true},{id:'genetic',source:'Genetic',name:'Genetic distance',enabled:false}] } as InvestigationFigureEvidence;
    const before = JSON.stringify({figure,evidence}), tables = figureTextTables(figure,evidence);
    const nodes = tables.find(table=>table.title==='Node labels and keys')!;
    expect(nodes.rows).toEqual([['B','Second case','No','South'],['A','Original <case>','Yes','North']]);
    expect(tables.find(table=>table.title.startsWith('Relationship endpoints'))!.rows[0]).toEqual([
      'AB','A','B','Genetic distance (disabled); Field contacts (enabled)','0','Not recorded']);
    expect(tables[0].rows).toContain(['Selected shared-filter nodes','A']);
    expect(tables.find(table=>table.title.startsWith('Map: captured table'))!.rows).toEqual([['North','0']]);
    expect(JSON.stringify({figure,evidence})).toBe(before);
    figure.context.visibleNodeIds=[];figure.context.visibleEdgeIds=[];
    expect(figureTextTables(figure,evidence).some(table=>table.title==='Node labels and keys')).toBeFalse();
  });
  it('labels unavailable historical attributes instead of borrowing current data or guessing endpoints from an ID', () => {
    const figure = { context: { visibleNodeIds:['A'],visibleEdgeIds:['A-B'],enabledLayerIds:[],settings:{},options:{} } } as unknown as InvestigationFigureSummary;
    const tables=figureTextTables(figure);
    expect(tables[1].rows).toEqual([['A','Not recorded','Not recorded']]);
    expect(tables[2].rows[0]).toEqual(['A-B','Not recorded','Not recorded','Not recorded','Not recorded','Not recorded']);
  });
});
