/** A simple, accessible equivalent of a rendered table, frozen at image export. */
export interface InvestigationCapturedTable {
  semanticsVersion: 1;
  title: string;
  headers: string[];
  rows: string[][];
  rowHeaderColumns: number[];
  description?: string;
}

export function capturedCellText(cell: Element): string {
  const clone = cell.cloneNode(true) as Element;
  const color = cell.querySelector<HTMLInputElement>('input[type=color]')?.value;
  const alternatives = [...Array.from(cell.querySelectorAll('img')).map(image => image.alt),
    ...Array.from(cell.querySelectorAll('[role=img][aria-label]')).map(image => image.getAttribute('aria-label'))].filter(Boolean);
  clone.querySelectorAll('button,input,select,svg,a:not([href]),[role=button],[aria-hidden=true],p-select,p-multi-select,p-select-button,p-sort-icon').forEach(element => element.remove());
  return [clone.textContent?.replace(/\s+/g, ' ').trim(), ...alternatives,
    color && /^#[a-f0-9]{3,8}$/i.test(color) ? color : ''].filter(Boolean).join(' ');
}

/** Normalize spans to repeated values and full header paths; never infer analytical values. */
export function captureInvestigationTable(table: HTMLTableElement, view: string,
  visible: (element: Element) => boolean): InvestigationCapturedTable | null {
  const sourceRows = Array.from(table.rows);
  const include = (row: HTMLTableRowElement) => visible(row)
    && !(row.closest('thead') && row.querySelector('input:not([type=color]):not([type=checkbox]):not([type=radio]),select,p-select'));
  const rows = sourceRows.filter(include);
  if (!rows.length) return null;
  const title = table.caption?.textContent?.trim() || table.getAttribute('aria-label')
    || ({ 'network-statistics-table': 'Network summary', 'node-color-table': 'Node color key',
      'link-color-table': 'Relationship color key', 'node-symbol-table': 'Node shape key' }[table.id]) || `${view} data`;
  if (table.id === 'network-statistics-table') {
    return { semanticsVersion: 1, title, headers: ['Metric', 'Value'], rowHeaderColumns: [0],
      rows: rows.map(row => {
        const cells = Array.from(row.cells);
        if (cells.length === 1) return ['Link threshold', row.querySelector('#currentLinkThreshold')?.textContent?.trim()
          || capturedCellText(cells[0]).replace(/^Link Threshold\s*=\s*/i, '')];
        return [capturedCellText(cells[1]), capturedCellText(cells[0])];
      }) };
  }
  let merged = false;
  const groupEnds = new Map<Element, number>();
  sourceRows.forEach((row, index) => groupEnds.set(row.parentElement!, index + 1));
  const grid: Array<Array<{ text: string; header: boolean; scope: string }>> = [];
  const headerRows = new Set<number>();
  // Build spans in the original row coordinates before removing filter/hidden
  // rows. HTML spans end at their row group, including rowspan="0".
  sourceRows.forEach((row, r) => {
    grid[r] ||= [];
    const cells = Array.from(row.cells);
    if (row.closest('thead') || (r === headerRows.size && cells.length && cells.every(cell => cell.tagName === 'TH' && cell.scope !== 'row' && cell.scope !== 'rowgroup'))) headerRows.add(r);
    let column = 0;
    cells.forEach(cell => {
      while (grid[r][column]) column++;
      const remaining = groupEnds.get(row.parentElement!)! - r;
      const colspan = Math.max(1, cell.colSpan), rowspan = Math.min(remaining, cell.rowSpan === 0 ? remaining : Math.max(1, cell.rowSpan));
      merged ||= colspan > 1 || rowspan > 1;
      const item = { text: capturedCellText(cell), header: cell.tagName === 'TH', scope: cell.scope };
      for (let rr = r; rr < r + rowspan; rr++) {
        grid[rr] ||= [];
        for (let cc = column; cc < column + colspan; cc++) grid[rr][cc] = item;
      }
      column += colspan;
    });
  });
  const columns = Math.max(...grid.map(row => row.length));
  const headers = Array.from({ length: columns }, (_, c) => {
    const path = [...new Set([...headerRows].filter(r => include(sourceRows[r])).map(r => grid[r][c]?.text).filter(Boolean))];
    return path.join(' / ') || `Column ${c + 1}`;
  });
  const data = grid.filter((_, r) => !headerRows.has(r) && include(sourceRows[r]));
  if (!data.length) return null;
  const rowHeaderColumns = Array.from({ length: columns }, (_, c) => c).filter(c => data.some(row => row[c]?.header && !['col', 'colgroup'].includes(row[c]?.scope)));
  if (!rowHeaderColumns.length && columns > 1 && ['Key tables', 'Crosstab', 'Table', 'Heatmap'].includes(view)) rowHeaderColumns.push(0);
  return { semanticsVersion: 1, title, headers, rowHeaderColumns,
    // A genuinely empty cell stays empty; an absent capture is not invented as “Not recorded”.
    rows: data.map(row => Array.from({ length: columns }, (_, c) => row[c]?.text || '')),
    ...(merged ? { description: 'Merged cells in the original view are repeated across their covered rows or columns. Multi-level column headings are written as complete header paths.' } : {}) };
}
