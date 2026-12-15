import { CommonModule } from '@angular/common';
import { AfterViewChecked, ChangeDetectorRef, Component, ElementRef, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { saveAs } from 'file-saver';
import { Subscription } from 'rxjs';
import { AnalyticalHullsService } from '@app/contactTraceCommonServices/analytical-hulls.service';
import { AnalyticalHullHistoryService } from '@app/contactTraceCommonServices/analytical-hulls-history.service';
import { HULL_SNAPSHOT_FORMAT, HULL_SNAPSHOT_NAME_LIMIT, HullHistoricalSnapshot } from '@app/contactTraceCommonServices/analytical-hulls-history.model';

interface SnapshotEntry { snapshot: HullHistoricalSnapshot; bytes: number; search: string; }

@Component({ selector: 'app-analytical-snapshot-library', standalone: true, imports: [CommonModule, FormsModule],
  templateUrl: './analytical-snapshot-library.component.html', styleUrls: ['./analytical-snapshot-library.component.scss'] })
export class AnalyticalSnapshotLibraryComponent implements OnInit, OnDestroy, AfterViewChecked {
  @Input() disabled = false;
  @ViewChild('root') root?: ElementRef<HTMLElement>;
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('renameInput') renameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('undoButton') undoButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('librarySummary') librarySummary?: ElementRef<HTMLElement>;
  readonly nameLimit = HULL_SNAPSHOT_NAME_LIMIT;
  readonly pageSize = 8;
  entries: SnapshotEntry[] = [];
  filtered: SnapshotEntry[] = [];
  usage?: ReturnType<AnalyticalHullHistoryService['usage']>;
  deleted?: HullHistoricalSnapshot;
  editing?: HullHistoricalSnapshot;
  newName = '';
  search = '';
  page = 0;
  message = '';
  error = '';
  readError = '';
  private owner?: object;
  private source?: readonly HullHistoricalSnapshot[];
  private subscription?: Subscription;
  private pendingFocus: 'rename' | 'undo' | 'row' | '' = '';
  private focusId = '';
  constructor(public history: AnalyticalHullHistoryService, private hulls: AnalyticalHullsService, private cd: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.subscription = this.hulls.changes.subscribe(() => { this.refresh(); this.cd.markForCheck(); });
    this.refresh();
  }
  refresh(): void {
    if (this.owner !== this.hulls.common.session.state) {
      this.owner = this.hulls.common.session.state; this.source = undefined;
      this.search = ''; this.page = 0; this.editing = undefined; this.newName = ''; this.error = ''; this.message = ''; this.pendingFocus = '';
    }
    try {
      const snapshots = this.history.snapshots();
      this.usage = this.history.usage(); this.deleted = this.history.deletedSnapshot(); this.readError = '';
      if (this.source !== snapshots) {
        this.source = snapshots;
        this.entries = snapshots.map(snapshot => ({ snapshot, bytes: this.history.snapshotBytes(snapshot),
          search: [snapshot.name, snapshot.id, snapshot.capturedAt, ...snapshot.groups.map(entry => entry.group.label)].join(' ').toLocaleLowerCase() }))
          .sort((a, b) => b.snapshot.capturedAt.localeCompare(a.snapshot.capturedAt) || a.snapshot.id.localeCompare(b.snapshot.id));
        this.filter();
      }
    } catch (error) { this.readError = (error as Error).message; this.entries = []; this.filtered = []; this.usage = undefined; this.deleted = undefined; }
  }
  filter(resetPage = false): void {
    const query = this.search.trim().toLocaleLowerCase();
    this.filtered = this.entries.filter(entry => entry.search.includes(query));
    this.page = resetPage ? 0 : Math.min(this.page, this.lastPage);
  }
  get rows() { return this.filtered.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize); }
  get lastPage() { return Math.max(0, Math.ceil(this.filtered.length / this.pageSize) - 1); }
  get range() { return this.filtered.length ? `${this.page * this.pageSize + 1}–${Math.min((this.page + 1) * this.pageSize, this.filtered.length)} of ${this.filtered.length}` : '0 of 0'; }
  size(bytes: number): string {
    return bytes < 1024 ? bytes + ' B' : bytes < 1024 * 1024 ? (bytes / 1024).toFixed(1) + ' KiB' : (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
  }
  startRename(snapshot: HullHistoricalSnapshot): void {
    if (this.disabled) return;
    this.editing = snapshot; this.newName = snapshot.name; this.error = ''; this.message = ''; this.pendingFocus = 'rename';
  }
  saveName(): void {
    const snapshot = this.editing;
    if (!snapshot) return;
    this.perform(() => {
      this.requireCurrent(snapshot);
      const renamed = this.history.rename(snapshot.id, this.newName);
      this.editing = undefined; this.newName = ''; this.focusId = renamed.id; this.pendingFocus = 'row';
      this.message = `Renamed snapshot to “${renamed.name}”. Save the session to keep this change.`;
    });
  }
  cancelRename(): void {
    this.focusId = this.editing?.id || ''; this.editing = undefined; this.newName = ''; this.error = ''; this.pendingFocus = 'row';
  }
  remove(snapshot: HullHistoricalSnapshot): void {
    this.perform(() => {
      this.requireCurrent(snapshot); this.history.remove(snapshot.id);
      if (this.editing?.id === snapshot.id) { this.editing = undefined; this.newName = ''; }
      this.message = 'Save the session to keep history changes.'; this.pendingFocus = 'undo';
    });
  }
  undo(): void {
    this.perform(() => {
      const snapshot = this.history.undoDelete(); this.focusId = snapshot.id; this.pendingFocus = 'row';
      this.message = `Restored “${snapshot.name}”. Save the session to keep this change.`;
    });
  }
  download(snapshot: HullHistoricalSnapshot): void {
    this.perform(() => {
      if (!this.history.snapshots().includes(snapshot) && this.history.deletedSnapshot() !== snapshot)
        throw new Error('This snapshot is no longer available.');
      saveAs(new Blob([JSON.stringify({ format: HULL_SNAPSHOT_FORMAT, version: 1, snapshot })], { type: 'application/json' }), 'analytical-group-snapshot.json');
    });
  }
  private requireCurrent(snapshot: HullHistoricalSnapshot): void {
    if (!this.history.snapshots().includes(snapshot)) throw new Error('This snapshot changed or is no longer available. Review the current library before editing it.');
  }
  private perform(action: () => void): void {
    if (this.disabled) return;
    this.error = '';
    try { action(); } catch (error) { this.error = (error as Error).message; }
    this.refresh(); this.cd.markForCheck();
  }
  ngAfterViewChecked(): void {
    const focus = this.pendingFocus; if (!focus) return; this.pendingFocus = '';
    const row = [...(this.root?.nativeElement.querySelectorAll<HTMLElement>('[data-snapshot-id]') || [])].find(element => element.dataset.snapshotId === this.focusId);
    const target = focus === 'rename' ? this.renameInput?.nativeElement : focus === 'undo' ? this.undoButton?.nativeElement : row?.querySelector<HTMLButtonElement>('[data-action="rename"]');
    // A restored row/search field can be hidden by the closed disclosure.
    // Keep the user's library state and choose the first visible focus target.
    for (const candidate of [target, this.searchInput?.nativeElement, this.librarySummary?.nativeElement]) {
      if (!candidate?.getClientRects().length) continue;
      candidate.focus();
      if (candidate.ownerDocument.activeElement === candidate) break;
    }
  }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
