import { captureInvestigationTable } from './investigation-captured-table';
describe('Historical accessible table capture', () => {
  function capture(html: string, view = 'Table') {
    const root = document.createElement('div'); root.innerHTML = html;
    return captureInvestigationTable(root.querySelector('table')!, view, () => true)!;
  }
  it('keeps the first data row in headerless tables and declares explicit row identifiers', () => {
    const data = capture('<table><tr><td>A</td><td>0</td></tr><tr><td>B</td><td></td></tr></table>');
    expect(data.headers).toEqual(['Column 1','Column 2']);
    expect(data.rows).toEqual([['A','0'],['B','']]); expect(data.rowHeaderColumns).toEqual([0]);
  });
  it('retains the first network metric and literal threshold instead of making metrics column headers', () => {
    const data = capture('<table id="network-statistics-table"><tr><td>6 (2)</td><td>Nodes (Selected)</td></tr><tr><td colspan="2">Link Threshold = <span id="currentLinkThreshold">0.015</span></td></tr></table>', '2D Network');
    expect(data.headers).toEqual(['Metric','Value']); expect(data.rows).toEqual([['Nodes (Selected)','6 (2)'],['Link threshold','0.015']]);
  });
  it('normalizes multi-level headings and row spans while omitting interactive filter/sort controls', () => {
    const data = capture('<table><thead><tr><th rowspan="2">Case</th><th colspan="2">Results</th></tr><tr><th>Count<button>Sort</button></th><th>Rate</th></tr><tr><th><input value="filter"></th><th><select><option>Equals</option></select></th><th><input></th></tr></thead><tbody><tr><th scope="row" rowspan="2">A</th><td>0</td><td>1</td></tr><tr><td>2</td><td>3</td></tr></tbody></table>');
    expect(data.headers).toEqual(['Case','Results / Count','Results / Rate']);
    expect(data.rows).toEqual([['A','0','1'],['A','2','3']]); expect(data.rowHeaderColumns).toEqual([0]);
    expect(data.description).toContain('Merged cells');
  });
  it('captures literal text, color values and meaningful image alternatives, preserving the source DOM', () => {
    const root=document.createElement('div');root.innerHTML='<table><tr><td>&lt;A&amp;B&gt;<button>Sort</button><img alt="triangle"><input type="color" value="#145976"></td><td>0</td></tr></table>';
    const before=root.innerHTML, data=captureInvestigationTable(root.querySelector('table')!,'Key tables',()=>true)!;
    expect(data.rows[0][0]).toBe('<A&B> triangle #145976');expect(root.innerHTML).toBe(before);
  });
  it('counts removed filter rows when resolving header spans, including rowspan zero',()=>{
    for(const rowspan of [0,3]){
      const data=capture(`<table><thead><tr><th rowspan="${rowspan}">Case</th><th>Results</th></tr><tr><th>Count</th></tr><tr><th><input></th></tr></thead><tbody><tr><td>A</td><td>0</td></tr></tbody></table>`);
      expect(data.headers).toEqual(['Case','Results / Count']);expect(data.rows).toEqual([['A','0']]);
    }
  });
  it('ends zero row spans at their own body group rather than shifting later groups or totals',()=>{
    const data=capture('<table><thead><tr><th>Case</th><th>Count</th></tr></thead><tbody><tr><th scope="row" rowspan="0">A</th><td>1</td></tr><tr><td>2</td></tr></tbody><tbody><tr><th scope="row">B</th><td>3</td></tr></tbody></table>');
    expect(data.rows).toEqual([['A','1'],['A','2'],['B','3']]);expect(data.headers).toEqual(['Case','Count']);
  });
});
