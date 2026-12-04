import { fakeAsync, tick } from '@angular/core/testing';
import { HullExportJob, HullExportStopped } from './analytical-hulls-export-job';
import type { HullExportMetadata, HullExportRequest } from './analytical-hulls-export.model';

class TestWorker extends EventTarget {
  messages: HullExportRequest[] = [];
  terminated = false;
  postMessage(message: HullExportRequest) { this.messages.push(structuredClone(message)); }
  terminate() { this.terminated = true; }
  reply(data: any) { this.dispatchEvent(new MessageEvent('message', { data })); }
}
describe('Analytical Hulls export jobs', () => {
  const metadata: HullExportMetadata = { revision: 'r', configuration: {}, scope: {}, capturedAt: '2026-11-30T00:00:00Z', exportScope: 'all' };
  let worker: TestWorker, job: HullExportJob, valid: boolean;
  beforeEach(() => { worker = new TestWorker(); valid = true;
    job = new HullExportJob('json', 'all', 2, () => worker as unknown as Worker, () => {}, () => valid); });
  afterEach(() => job.dispose());
  it('streams data, reports collected groups and waits for a complete Blob before success', fakeAsync(() => {
    job.send({ kind: 'start', format: 'json', metadata }); job.send({ kind: 'group', group: { id: 'G', label: 'G' } }); job.groupDone();
    expect(job.completedGroups).toBe(1); let result: Blob | undefined;
    void job.finish().then(blob => result = blob); expect(job.phase).toBe('preparing'); tick();
    expect(worker.messages.at(-1)!.kind).toBe('finish'); expect(result).toBeUndefined();
    const blob = new Blob(['{}']); worker.reply({ kind: 'ready', blob }); tick();
    expect(result).toBe(blob); job.complete('groups.json'); expect(job.status).toBe('completed'); expect(worker.terminated).toBeTrue();
  }));
  it('cancels an assessment wait immediately and ignores late completion', fakeAsync(() => {
    job.send({ kind: 'start', format: 'json', metadata });
    let release!: (value: number) => void, stopped: HullExportStopped | undefined, completed = false;
    void job.wait(new Promise<number>(resolve => release = resolve)).then(() => completed = true, error => stopped = error);
    job.stop('cancelled', 'Cancelled'); tick();
    expect(stopped!.status).toBe('cancelled'); expect(worker.terminated).toBeTrue();
    release(1); worker.reply({ kind: 'ready', blob: new Blob(['late']) }); tick();
    expect(completed).toBeFalse(); expect(job.status).toBe('cancelled');
  }));
  it('distinguishes changed inputs from user cancellation and stops preparing work', fakeAsync(() => {
    job.send({ kind: 'start', format: 'json', metadata }); let stopped: HullExportStopped | undefined;
    void job.finish().catch(error => stopped = error); tick(); valid = false;
    expect(() => job.check()).toThrow(); tick();
    expect(stopped!.status).toBe('interrupted'); expect(job.status).toBe('interrupted'); expect(worker.terminated).toBeTrue();
  }));
  it('reports worker and startup failures without leaving an unhandled preparation promise', fakeAsync(() => {
    job.send({ kind: 'start', format: 'json', metadata }); worker.reply({ kind: 'failed', message: 'No file' }); tick();
    expect(job.status).toBe('failed'); expect(job.message).toContain('No file'); expect(worker.terminated).toBeTrue();
    const failed = new HullExportJob('csv', 'all', 1, () => { throw new Error('Cannot start'); }, () => {}, () => true);
    expect(() => failed.send({ kind: 'start', format: 'csv', metadata })).toThrow(); tick();
    expect(failed.status).toBe('failed'); expect(failed.message).toContain('Cannot start'); failed.dispose();
  }));
});
