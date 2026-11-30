/// <reference types="cypress" />
import * as Papa from 'papaparse';
import { launchPerformanceScenarioToTwoD, PerformanceScenario } from '../../support/perf-helpers';

const enabled = Cypress.env('perfMode') && Cypress.env('perfAnalyticalHulls');
const requestedNodes = Number(Cypress.env('perfHullNodes') || 0);
const sample = Number(Cypress.env('perfHullSample') || 1);
const profiles = [
  { prefix: 'large', nodes: 5000, links: 10000 },
  { prefix: 'stress', nodes: 10000, links: 25000 },
].filter(profile => !requestedNodes || profile.nodes === requestedNodes);
if (enabled && (!profiles.length || !Number.isInteger(sample) || sample < 1)) throw new Error('Invalid Analytical Hulls performance profile/sample.');

// Manual, opt-in usability ceilings. Historical p95-derived CI budgets remain a
// separate proposal until calibrated on stable hardware (see performance docs).
function limits(nodes: number): Record<string, number> {
  return {
    hullCatalogSetupMs: nodes === 5000 ? 5000 : 10000,
    hullFirstSummaryMs: 1000,
    hullCached100ReadsMs: 100,
    hullComparisonOpenMs: 3000,
    hullComparisonNavigateMs: 1000,
    hullGroupSearchMs: 1000,
    hullInspectedJsonExportMs: 5000,
    hullInspectedCsvExportMs: 5000,
    hullComparisonJsonExportMs: 10000,
    hullCatalogJsonExportMs: nodes === 5000 ? 15000 : 30000,
    hullCatalogMemberCsvExportMs: nodes === 5000 ? 10000 : 20000,
  };
}

const paint = (win: any) => new Promise<void>(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())));
async function until(win: any, ready: () => boolean, description: string): Promise<void> {
  const started = win.performance.now();
  while (!ready()) {
    if (win.performance.now() - started > 60000) throw new Error('Timed out waiting for ' + description);
    await new Promise<void>(resolve => win.requestAnimationFrame(() => resolve()));
  }
}

type Download = { name: string; blob: Blob; at: number };
function captureDownloads(win: any): { files: Download[]; restore: () => void } {
  const files: Download[] = [], blobs = new Map<string, Blob>();
  const create = win.URL.createObjectURL, dispatch = win.HTMLAnchorElement.prototype.dispatchEvent;
  win.URL.createObjectURL = function(blob: Blob): string {
    const url = create.call(this, blob); blobs.set(url, blob); return url;
  };
  // FileSaver dispatches on a detached anchor. Intercept only these exports,
  // after real serialization/Blob creation, keeping OS download I/O out of time.
  win.HTMLAnchorElement.prototype.dispatchEvent = function(event: Event): boolean {
    if (event.type === 'click' && /^analytical-hull(?:s|\-members)\./.test(this.download) && blobs.has(this.href)) {
      files.push({ name: this.download, blob: blobs.get(this.href)!, at: win.performance.now() });
      return true;
    }
    return dispatch.call(this, event);
  };
  return { files, restore: () => {
    win.URL.createObjectURL = create; win.HTMLAnchorElement.prototype.dispatchEvent = dispatch;
    blobs.forEach((_blob, url) => win.URL.revokeObjectURL(url)); blobs.clear();
  } };
}

(enabled ? describe : describe.skip)('Analytical Hulls performance validation', { retries: 0 }, () => {
  let result: any;
  afterEach(function() {
    if (!result) return;
    result.testState = this.currentTest?.state;
    result.error = this.currentTest?.err?.message || null;
    result.budgetChecks = Object.entries(result.limitsMs).map(([metric, limitMs]) => ({
      metric, limitMs, actualMs: result.metrics[metric] ?? null,
      passed: Number.isFinite(result.metrics[metric]) && result.metrics[metric] <= Number(limitMs),
    }));
    cy.writeFile(`${Cypress.config('downloadsFolder')}/analytical-hulls-${result.nodes}-sample-${sample}.json`, result, { log: false });
  });

  profiles.forEach(profile => {
    it(`validates inspection, comparison and exports for ${profile.nodes} records`, { defaultCommandTimeout: 30000 }, () => {
      result = { schemaVersion: 1, scenarioId: `analytical-hulls-${profile.nodes}`, sample,
        nodes: profile.nodes, links: profile.links, renderer: 'sigma', startedAt: new Date().toISOString(),
        browser: { name: Cypress.browser.name, version: Cypress.browser.version },
        baseUrl: Cypress.config('baseUrl'), limitsMs: limits(profile.nodes), metrics: {}, exports: [], complete: false };
      const scenario: PerformanceScenario = {
        id: result.scenarioId, title: 'Analytical Hulls inspection, comparison and exports',
        files: [
          { name: `performance/${profile.prefix}-graph-nodes.csv`, datatype: 'node', field1: '_id' },
          { name: `performance/${profile.prefix}-graph-links.csv`, datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
        ],
        preLaunch: { metric: 'snps', threshold: 16, defaultView: '2D Network' },
        expected: { nodes: profile.nodes, totalLinks: profile.links, visibleLinks: profile.links },
      };
      launchPerformanceScenarioToTwoD(scenario, 600000, { renderer: 'sigma' }).then(measurement => result.launch = measurement);
      cy.window().then({ timeout: 600000 }, async (win: any) => {
        const view = win.commonService.visuals.twoD, hulls = view.hulls;
        const root = win.commonService.visuals.microbeTrace;
        const ids = win.commonService.session.data.nodes.map((node: any) => String(node._id));
        const now = () => win.performance.now();
        const measure = async (key: string, action: () => any, ready?: () => boolean) => {
          const start = now();
          try { await action(); if (ready) await until(win, ready, key); await paint(win); }
          finally { result.metrics[key] = now() - start; }
        };
        await paint(win);
        const phaseStart = now();
        result.heapBeforeBytes = win.performance.memory?.usedJSHeapSize ?? null;
        await measure('hullCatalogSetupMs', async () => {
          hulls.state.showCohorts = false;
          hulls.state.config.unit = 'records';
          hulls.state.config.distanceMetric = 'SNP';
          hulls.state.cohorts = [{ id: 'all', name: 'All records', nodeIds: ids },
            ...ids.map((id: string) => ({ id: 'record:' + id, name: 'Record ' + id, nodeIds: [id] }))];
          await hulls.setGrouping('subtype');
        });
        const group = hulls.byId.get(hulls.localCohortGroupId('all'));
        expect(group, 'all-record cohort').to.exist;
        expect(hulls.groups.filter((value: any) => value.source === 'cohort')).to.have.length(profile.nodes + 1);
        result.groupCount = hulls.groups.length;
        hulls.cache.clear();
        let started = now();
        const first = hulls.summary(group.id);
        result.metrics.hullFirstSummaryMs = now() - started;
        expect(first.metrics.size.value).to.equal(profile.nodes);
        expect(first.metrics.distance.status).to.equal('unavailable');
        expect(first.metrics.distance.assessed).to.equal(profile.links);
        expect(first.metrics.distance.eligible).to.equal(profile.nodes * (profile.nodes - 1) / 2);
        let same = true;
        started = now();
        for (let i = 0; i < 100; i++) same = hulls.summary(group.id) === first && same;
        result.metrics.hullCached100ReadsMs = now() - started;
        expect(same, 'cached reads retain the same result').to.equal(true);
        const camera = view.getRendererViewState();
        view.setRendererViewState({ ...camera, centerX: camera.centerX + 5 });
        await paint(win);
        expect(hulls.summary(group.id), 'camera changes keep the scientific cache').to.equal(first);

        await measure('hullComparisonOpenMs', async () => {
          hulls.state.compared = hulls.groups.map((value: any) => value.id);
          hulls.inspectGroup(group.id); hulls.changes.next();
          hulls.openWorkspace({ task: 'groups' });
          for (let frame = 0; frame < 120 && root.analyticalGroupsPanel?.activeTask !== 'groups'; frame++) await paint(win);
          expect(root.analyticalGroupsPanel?.activeTask, 'workspace group navigation completed').to.equal('groups');
          root.analyticalGroupsPanel.showComparison();
        }, () => {
          const column = win.document.querySelector('[data-testid="hull-inspector"] .compare-column');
          const workspace = column?.closest('[data-analytical-scroll]');
          return !!workspace && column.getBoundingClientRect().width > 0 && Number(win.getComputedStyle(workspace).opacity) >= 0.99;
        });
        const inspector = root.analyticalGroupsPanel;
        expect(inspector, 'workspace inspector instance').to.exist;
        const panel = win.document.querySelector('[data-testid="hull-inspector"]');
        const comparison = panel.querySelector('.comparison');
        const last = hulls.groups[hulls.groups.length - 1];
        result.comparisonGroups = hulls.state.compared.length;
        expect(result.comparisonGroups).to.be.greaterThan(profile.nodes);
        comparison.scrollIntoView({ block: 'center' }); await paint(win);
        await measure('hullComparisonNavigateMs', () => {
          panel.querySelector('[aria-label="Last groups"]').click();
        }, () => [...panel.querySelectorAll('.compare-column h4')].some((label: any) => label.textContent === last.label));
        result.renderedComparisonColumns = panel.querySelectorAll('.compare-column').length;
        expect(result.renderedComparisonColumns).to.be.greaterThan(0).and.lessThan(5);
        inspector.showGroups(); await paint(win);
        const search = panel.querySelector('[data-testid="hull-search"]');
        await measure('hullGroupSearchMs', () => {
          search.value = last.label; search.dispatchEvent(new win.Event('input', { bubbles: true }));
        }, () => inspector.visibleGroups.length === 1 && panel.querySelector('.group-row')?.textContent.includes(last.label));
        search.value = ''; search.dispatchEvent(new win.Event('input', { bubbles: true })); await paint(win);
        result.renderedGroups = panel.querySelectorAll('.group-row').length;
        expect(result.renderedGroups).to.be.lessThan(60);

        const download = captureDownloads(win);
        const capture = async (key: string, scope: string, format: 'json' | 'csv' | 'members') => {
          inspector.exportScope = scope;
          const before = download.files.length, start = now();
          if (format === 'members') await inspector.exportMembers(); else await inspector.export(format);
          await until(win, () => download.files.length > before, key + ' download');
          const file = download.files[before];
          result.metrics[key] = file.at - start;
          result.exports.push({ metric: key, name: file.name, bytes: file.blob.size, scope });
          expect(file.blob.size, key + ' output bytes').to.be.greaterThan(0);
          return file.blob.text();
        };
        try {
          let text = await capture('hullInspectedJsonExportMs', 'inspected', 'json');
          let exported = JSON.parse(text);
          expect(exported.groups).to.have.length(1);
          expect(exported.groups[0].summary.metrics.size.value).to.equal(profile.nodes);
          expect(exported.groups[0].summary.metrics.distance.assessed).to.equal(profile.links);
          text = await capture('hullInspectedCsvExportMs', 'inspected', 'csv');
          const csv = Papa.parse(text, { header: true, skipEmptyLines: true });
          expect(csv.errors).to.have.length(0);
          expect((csv.data as any[]).find(row => row.metric === 'size').value).to.equal(String(profile.nodes));
          hulls.state.compared = [group.id, ...hulls.groups.filter((value: any) => value.source === 'cohort' && value.id !== group.id).slice(0, 19).map((value: any) => value.id)];
          hulls.changes.next(); await paint(win);
          text = await capture('hullComparisonJsonExportMs', 'comparison', 'json');
          exported = JSON.parse(text);
          expect(exported.groups).to.have.length(20);
          expect(exported.groups.filter((value: any) => value.summary.metrics.size.value === 1)).to.have.length(19);
          text = await capture('hullCatalogJsonExportMs', 'all', 'json');
          exported = JSON.parse(text);
          expect(exported.groups).to.have.length(result.groupCount);
          expect(exported.groups.find((value: any) => value.id === group.id).includedIds).to.have.length(profile.nodes);
          const singletons = exported.groups.filter((value: any) => value.source === 'cohort' && value.id !== group.id);
          expect(singletons).to.have.length(profile.nodes);
          expect(singletons.every((value: any) => value.includedIds.length === 1 && value.summary.metrics.size.value === 1
            && value.summary.metrics.distance.eligible === 0), 'every singleton survives the full-catalog export').to.equal(true);
          text = await capture('hullCatalogMemberCsvExportMs', 'all', 'members');
          const members = Papa.parse(text, { header: true, skipEmptyLines: true });
          expect(members.errors).to.have.length(0);
          // Each fixture record belongs to one subtype, All records, and its singleton.
          expect(members.data).to.have.length(profile.nodes * 3);
          const occurrences = new Map<string, number>(), originals = new Set(ids);
          (members.data as any[]).forEach(row => occurrences.set(row.member_id, (occurrences.get(row.member_id) || 0) + 1));
          expect(occurrences.size).to.equal(profile.nodes);
          expect([...occurrences].every(([id, count]) => originals.has(id) && count === 3), 'complete original-ID membership').to.equal(true);
        } finally { download.restore(); }
        result.summaryCacheEntries = hulls.cache.size;
        expect(result.summaryCacheEntries).to.be.at.most(128);
        result.heapAfterBytes = win.performance.memory?.usedJSHeapSize ?? null;
        result.heapObservationIncludesHarness = true;
        const tasks = (win.__mtPerfLongTasks || []).filter((task: any) => task.startTime >= phaseStart);
        result.postLoadLongTasks = { count: tasks.length, maxMs: Math.max(0, ...tasks.map((task: any) => task.duration)),
          totalMs: tasks.reduce((sum: number, task: any) => sum + task.duration, 0) };
        result.complete = true;
        const violations = Object.entries(result.limitsMs).filter(([key, limit]) => !Number.isFinite(result.metrics[key]) || result.metrics[key] > Number(limit))
          .map(([key, limit]) => `${key}: ${Math.round(result.metrics[key])}ms > ${limit}ms`);
        expect(violations, 'Analytical Hulls performance ceilings').to.deep.equal([]);
      });
    });
  });
});
