import { AnalyticalDraftsService } from './analytical-drafts.service';
import { normalizeHullState } from './analytical-hulls.model';
import { CommonService } from './common.service';
import { MicrobeTraceNextHomeComponent as MicrobeTraceNextPluginComponent } from '../microbe-trace-next-plugin.component';

describe('Analytical Hulls draft loss protection', () => {
  let drafts: AnalyticalDraftsService;
  beforeEach(() => {
    drafts = new AnalyticalDraftsService(); drafts.bindSession(normalizeHullState(null));
  });
  const edit = () => drafts.cohortDrafts.set('study', {
    original: { id: 'study', name: 'Saved study', nodeIds: ['A'] }, name: 'Unapplied study',
    memberText: '["unfinished",', memberFormat: 'json', originalMemberText: '["A"]', mergeSourceId: '',
  });
  it('allows clean saves and replacements and does not warn on an ordinary unload', async () => {
    expect(await drafts.request('replace')).toBeTrue(); expect(await drafts.request('save')).toBeTrue();
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    drafts.beforeUnload(event); expect(event.defaultPrevented).toBeFalse(); expect(drafts.pending).toBeNull();
  });
  it('protects baseline creation and import previews during session replacement', async () => {
    drafts.newBaselineName = 'Before update';
    drafts.baselineImport = { id: 'old', name: 'Earlier', capturedAt: '2026-01-01T00:00:00Z', recordIds: ['A'] };
    expect(drafts.hasChanges).toBeTrue(); expect(drafts.description).toContain('baseline import preview');
    const cancel = drafts.request('replace'); drafts.decide('cancel'); await cancel;
    expect(drafts.baselineImport.recordIds).toEqual(['A']);
    const discard = drafts.request('replace'); drafts.decide('discard'); expect(await discard).toBeTrue();
    expect(drafts.newBaselineName).toBe(''); expect(drafts.baselineImport).toBeUndefined(); expect(drafts.hasChanges).toBeFalse();
  });
  it('preserves exact incomplete drafts when cancellation or review aborts a replacement', async () => {
    edit(); const before = JSON.stringify([...drafts.cohortDrafts]);
    const cancelled = drafts.request('replace'); drafts.decide('cancel'); expect(await cancelled).toBeFalse();
    const target = jasmine.createSpy('review'); drafts.reviewRequested.subscribe(target);
    const reviewed = drafts.request('replace'); drafts.decide('review'); expect(await reviewed).toBeFalse();
    expect(target).toHaveBeenCalledWith('cohorts'); expect(JSON.stringify([...drafts.cohortDrafts])).toBe(before);
  });
  it('saves only applied data without discarding drafts or accepting a discard decision for saving', async () => {
    edit(); const before = JSON.stringify([...drafts.cohortDrafts]);
    const saving = drafts.request('save'); drafts.decide('save'); expect(await saving).toBeTrue();
    expect(JSON.stringify([...drafts.cohortDrafts])).toBe(before);
    const invalid = drafts.request('save'); drafts.decide('discard'); expect(await invalid).toBeFalse();
    expect(drafts.hasChanges).toBeTrue();
  });
  it('requires explicit discard before clearing both cohort and configuration drafts for reload', async () => {
    edit(); drafts.newCohortName = 'New investigation';
    const owner = normalizeHullState(null); drafts.bindSession(owner); edit(); drafts.newCohortName = 'New investigation';
    let dirty = true;
    const discard = jasmine.createSpy('discard configuration').and.callFake(() => dirty = false);
    drafts.registerConfigurationEditor(owner, () => dirty ? { config: { ...owner.config, dateField: 'Date' }, customMetric: false } : undefined, discard);
    const requested = drafts.request('reload'); expect(drafts.hasChanges).toBeTrue();
    drafts.decide('discard'); expect(await requested).toBeTrue();
    expect(discard).toHaveBeenCalled(); expect(drafts.hasChanges).toBeFalse(); expect(drafts.newCohortName).toBe('');
  });
  it('blocks overlapping requests instead of applying one confirmation to several session files', async () => {
    edit(); const first = drafts.request('replace'); expect(await drafts.request('replace')).toBeFalse();
    drafts.decide('discard'); expect(await first).toBeTrue();
  });
  it('rejects a pending operation when the active session changes', async () => {
    edit(); const pending = drafts.request('replace'); drafts.bindSession(normalizeHullState(null));
    expect(await pending).toBeFalse(); expect(drafts.pending).toBeNull(); expect(drafts.hasChanges).toBeFalse();
    drafts.decide('discard'); expect(drafts.hasChanges).toBeFalse();
  });
  it('checks live summary edits even before blur and retains them when the editor is unmounted', () => {
    const owner = normalizeHullState(null); drafts.bindSession(owner);
    let config = owner.config;
    const release = drafts.registerConfigurationEditor(owner,
      () => config !== owner.config ? { config, customMetric: true } : undefined, () => config = owner.config);
    config = { ...owner.config, distanceMetric: '', distanceUnits: 'incomplete units' };
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    drafts.beforeUnload(event); expect(event.defaultPrevented).toBeTrue();
    release(); expect(drafts.configurationDraft().config.distanceUnits).toBe('incomplete units');
    expect(drafts.configurationDraft().customMetric).toBeTrue();
  });
  it('does not reset the session, data load state or renderer before a file replacement is approved', async () => {
    edit(); const session = { marker: 'current session' };
    const common: any = { session, analyticalDrafts: drafts, debugMode: false,
      sessionSkeleton: jasmine.createSpy('reset session'), beginDataLoad: jasmine.createSpy('begin load') };
    common.applySession = (...args) => CommonService.prototype.applySession.apply(common, args);
    const incoming = { session: { data: { nodes: [], links: [] }, style: { widgets: {} } } };
    const loading = CommonService.prototype.processJSON.call(common, JSON.stringify(incoming), 'microbetrace');
    expect(common.session).toBe(session); expect(common.sessionSkeleton).not.toHaveBeenCalled();
    expect(common.beginDataLoad).not.toHaveBeenCalled();
    drafts.decide('cancel'); expect(await loading).toBeFalse();
    expect(common.session).toBe(session); expect(drafts.hasChanges).toBeTrue();
  });
  it('rejects damaged session files without clearing either the current session or its drafts', async () => {
    edit(); const common: any = { analyticalDrafts: drafts, sessionSkeleton: jasmine.createSpy('reset') };
    await expectAsync(CommonService.prototype.applySession.call(common, { session: {} } as any, true)).toBeRejectedWithError(/usable MicrobeTrace session/);
    expect(common.sessionSkeleton).not.toHaveBeenCalled(); expect(drafts.hasChanges).toBeTrue();
    expect(drafts.pending).toBeNull();
  });
  it('does not reset the app when New Session or Reload Screen is cancelled', async () => {
    edit(); const app: any = { analyticalDrafts: drafts, resetSession: jasmine.createSpy('reset'), onReloadScreen: jasmine.createSpy('reload') };
    const reset = MicrobeTraceNextPluginComponent.prototype.NewSession.call(app);
    drafts.decide('cancel'); await reset; expect(app.resetSession).not.toHaveBeenCalled();
    const reload = MicrobeTraceNextPluginComponent.prototype.WindowClick.call(app, 'Reload Screen');
    drafts.decide('cancel'); await reload; expect(app.onReloadScreen).not.toHaveBeenCalled(); expect(drafts.hasChanges).toBeTrue();
  });
  it('warns before serialization and keeps unapplied edits outside a confirmed session save', async () => {
    edit(); const applied = { session: { state: { name: 'Saved study' } } };
    const app: any = { analyticalDrafts: drafts, selectedSaveFileType: 'session', saveByCluster: false,
      saveFileName: 'draft-warning', displayStashDialog: true,
      buildSessionStash: jasmine.createSpy('serialize').and.returnValue(applied), saveGeneratedFile: jasmine.createSpy('download') };
    const cancelled = MicrobeTraceNextPluginComponent.prototype.DisplayStashDialog.call(app, 'Save');
    expect(app.buildSessionStash).not.toHaveBeenCalled(); drafts.decide('cancel'); await cancelled;
    expect(app.saveGeneratedFile).not.toHaveBeenCalled(); expect(app.displayStashDialog).toBeTrue();
    const saving = MicrobeTraceNextPluginComponent.prototype.DisplayStashDialog.call(app, 'Save');
    drafts.decide('save'); await saving;
    expect(app.saveGeneratedFile).toHaveBeenCalledTimes(1);
    const blob = app.saveGeneratedFile.calls.mostRecent().args[0] as Blob;
    expect(JSON.parse(await blob.text())).toEqual(applied); expect(drafts.hasChanges).toBeTrue();
  });
  it('also guards local session links and retains drafts after confirming that save', async () => {
    edit(); const app: any = { analyticalDrafts: drafts, selectedSaveFileType: 'local-link', saveLocalSessionLink: jasmine.createSpy('local link') };
    const cancelled = MicrobeTraceNextPluginComponent.prototype.DisplayStashDialog.call(app, 'Save');
    drafts.decide('cancel'); await cancelled; expect(app.saveLocalSessionLink).not.toHaveBeenCalled();
    const saving = MicrobeTraceNextPluginComponent.prototype.DisplayStashDialog.call(app, 'Save');
    drafts.decide('save'); await saving; expect(app.saveLocalSessionLink).toHaveBeenCalledTimes(1);
    expect(drafts.hasChanges).toBeTrue();
  });
});
