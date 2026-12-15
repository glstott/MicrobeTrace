import { InjectionToken } from '@angular/core';
import { saveAs } from 'file-saver';
import type { HullExportFormat, HullExportRequest, HullExportScope } from './analytical-hulls-export.model';

export type HullExportWorkerFactory = () => Worker;
export const createHullExportWorker: HullExportWorkerFactory = () =>
  new Worker(new URL('./analytical-hulls-export.worker', import.meta.url), { type: 'module' });
export const HULL_EXPORT_WORKER_FACTORY = new InjectionToken<HullExportWorkerFactory>('Analytical Groups export worker', {
  providedIn: 'root', factory: () => createHullExportWorker,
});
export type HullExportDownload = (blob: Blob, filename: string) => void;
export const HULL_EXPORT_DOWNLOAD = new InjectionToken<HullExportDownload>('Analytical Groups export download', {
  providedIn: 'root', factory: () => saveAs,
});
export type HullExportStatus = 'running' | 'completed' | 'cancelled' | 'interrupted' | 'failed';
export class HullExportStopped extends Error {
  constructor(readonly status: Exclude<HullExportStatus, 'running' | 'completed'>, message: string) { super(message); }
}

/** One cancellable export; shared assessment work has its own independent lifetime. */
export class HullExportJob {
  status: HullExportStatus = 'running';
  phase: 'collecting' | 'preparing' = 'collecting';
  completedGroups = 0;
  memberRows = 0;
  message = '';
  readonly controller = new AbortController();
  private worker?: Worker;
  private resolveReady!: (blob: Blob) => void;
  private rejectReady!: (reason: unknown) => void;
  private readonly ready: Promise<Blob>;
  private lastYield = performance.now();
  constructor(readonly format: HullExportFormat, readonly scope: HullExportScope, readonly totalGroups: number,
    private factory: HullExportWorkerFactory, private notify: () => void, private valid: () => boolean,
    readonly label = '', readonly progressUnit: 'groups' | 'rows' = 'groups') {
    this.ready = new Promise((resolve, reject) => { this.resolveReady = resolve; this.rejectReady = reject; });
    // Worker failures may arrive while records are still being collected.
    void this.ready.catch(() => {});
  }
  private readonly onMessage = (event: MessageEvent) => {
    if (this.status !== 'running') return;
    if (event.data?.kind === 'ready' && event.data.blob instanceof Blob) {
      this.resolveReady(event.data.blob); this.dispose();
    } else if (event.data?.kind === 'failed') this.stop('failed', 'Export failed. ' + event.data.message);
  };
  private readonly onError = (event: ErrorEvent) => { event.preventDefault(); this.stop('failed', 'Export failed. ' + (event.message || 'The file could not be prepared.')); };
  private readonly onMessageError = () => this.stop('failed', 'Export failed. The prepared file could not be read.');
  check(): void {
    if (this.status === 'running' && !this.valid()) this.stop('interrupted', 'Export interrupted because analytical inputs or the session changed. Nothing was downloaded.');
    if (this.controller.signal.aborted) throw this.controller.signal.reason;
  }
  send(message: HullExportRequest): void {
    this.check();
    try {
      if (!this.worker) {
        this.worker = this.factory(); this.worker.addEventListener('message', this.onMessage);
        this.worker.addEventListener('error', this.onError); this.worker.addEventListener('messageerror', this.onMessageError);
      }
      this.worker.postMessage(message);
      this.check();
    }
    catch (error) { this.stop('failed', 'Export failed. ' + (error as Error).message); this.check(); }
  }
  async checkpoint(force = false): Promise<void> {
    this.check();
    if (!force && performance.now() - this.lastYield < 8) return;
    this.notify(); await new Promise(resolve => setTimeout(resolve, 0)); this.lastYield = performance.now(); this.check();
  }
  wait<T>(promise: Promise<T>): Promise<T> {
    this.check();
    return new Promise<T>((resolve, reject) => {
      const signal = this.controller.signal;
      const stop = () => { signal.removeEventListener('abort', stop); reject(signal.reason); };
      signal.addEventListener('abort', stop, { once: true });
      promise.then(value => { signal.removeEventListener('abort', stop); resolve(value); },
        error => { signal.removeEventListener('abort', stop); reject(error); });
    });
  }
  advance(count = 1): void { this.check(); this.completedGroups += count; this.notify(); }
  groupDone(): void { this.advance(); }
  async finish(): Promise<Blob> {
    this.phase = 'preparing'; this.notify(); await this.checkpoint(true);
    this.send({ kind: 'finish' }); return this.wait(this.ready);
  }
  complete(filename: string): void {
    this.check(); this.status = 'completed'; this.message = 'Export complete. Download started: ' + filename + '.'; this.dispose(); this.notify();
  }
  stop(status: HullExportStopped['status'], message: string): void {
    if (this.status !== 'running') return;
    this.status = status; this.message = message;
    const reason = new HullExportStopped(status, message);
    this.controller.abort(reason); this.rejectReady(reason); this.dispose(); this.notify();
  }
  dispose(): void {
    if (!this.worker) return;
    this.worker.removeEventListener('message', this.onMessage); this.worker.removeEventListener('error', this.onError);
    this.worker.removeEventListener('messageerror', this.onMessageError); this.worker.terminate(); this.worker = undefined;
  }
}
