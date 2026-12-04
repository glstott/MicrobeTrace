/// <reference lib="webworker" />
import { HullDisplayedResults, HullExportFormat, HullExportGroup, HullExportMetadata, HullExportRequest,
  prepareHullDisplayedResults, prepareHullExport, prepareHullResultTable } from './analytical-hulls-export.model';
import type { HullResultPlot } from './analytical-hulls-results.model';

let format: HullExportFormat, metadata: HullExportMetadata;
const groups: HullExportGroup[] = [], members: Record<string, unknown>[] = [];
let report: HullDisplayedResults, plot: HullResultPlot;
addEventListener('message', ({ data }: MessageEvent<HullExportRequest>) => {
  try {
    if (data.kind === 'start') { format = data.format; metadata = data.metadata; }
    else if (data.kind === 'group') groups.push(data.group);
    else if (data.kind === 'members') members.push(...data.rows);
    else if (data.kind === 'results') report = { ...metadata, ...data.report };
    else if (data.kind === 'table') plot = data.plot;
    else if (data.kind === 'result-rows') {
      const rows = data.target === 'groups' ? report.groupTable.rows : data.target === 'table' ? plot.rows : report.plots[data.target].rows;
      rows.push(...data.rows);
    } else if (data.kind === 'finish') postMessage({ kind: 'ready', blob: format === 'results' ? prepareHullDisplayedResults(metadata, report)
      : format === 'table' ? prepareHullResultTable(metadata, plot) : prepareHullExport(format, metadata, groups, members) });
  } catch (error) { postMessage({ kind: 'failed', message: (error as Error).message || 'The file could not be prepared.' }); }
});
