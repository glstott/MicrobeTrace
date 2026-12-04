const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');

const project = path.resolve(__dirname, '..');
const spec = 'cypress/e2e/performance/analytical-hulls.perf.cy.ts';
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
function sourceSnapshot() {
  const modified = execFileSync('git', ['ls-files', '--modified', '--others', '--exclude-standard', '--', 'src'], { cwd: project, encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
  const files = [...new Set([...modified, spec, 'scripts/run-analytical-hulls-performance.js', 'cypress/support/perf-helpers.ts',
    'cypress/support/journey-helpers.ts', 'cypress/support/commands.ts', 'cypress.config.ts', 'package-lock.json'])].sort();
  return { revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim(),
    files: files.map(file => ({ file, sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(project, file))).digest('hex') })) };
}

async function child(jobFile) {
  delete process.env.ELECTRON_RUN_AS_NODE;
  const job = json(jobFile);
  try {
    const result = await require('cypress').run({
      project, browser: job.browser, headed: false, spec: path.join(project, spec),
      env: { perfMode: 1, perfAnalyticalHulls: 1, perfHullNodes: job.nodes, perfHullSample: job.sample },
      config: { baseUrl: job.baseUrl, retries: 0, video: false, trashAssetsBeforeRuns: false,
        downloadsFolder: path.join(job.directory, 'downloads'), screenshotsFolder: path.join(job.directory, 'screenshots'),
        videosFolder: path.join(job.directory, 'videos') }, reporter: 'spec',
    });
    write(path.join(job.directory, 'cypress-results.json'), result);
    process.exitCode = !result.runs ? 2 : result.totalFailed ? 1 : 0;
  } catch (error) {
    write(path.join(job.directory, 'infrastructure-error.json'), { error: error.stack || String(error) });
    process.exitCode = 2;
  }
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] : null;
}

function main(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    if (!['--base-url', '--output', '--samples', '--nodes', '--browser'].includes(args[index]) || !args[index + 1])
      throw new Error('Usage: node scripts/run-analytical-hulls-performance.js --base-url URL --output ABSOLUTE_DIRECTORY [--samples 5] [--nodes 5000,10000] [--browser chrome]');
    options[args[index]] = args[index + 1];
  }
  if (!options['--base-url'] || !options['--output']) throw new Error('--base-url and --output are required.');
  const baseUrl = new URL(options['--base-url']).href.replace(/\/$/, '');
  const directory = path.resolve(options['--output']);
  const relative = path.relative(project, directory);
  if (!relative || (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)))
    throw new Error('Performance output must be outside the repository.');
  const samples = Number(options['--samples'] || 5);
  const nodes = [...new Set((options['--nodes'] || '5000,10000').split(',').map(Number))];
  const browser = options['--browser'] || 'chrome';
  if (!Number.isInteger(samples) || samples < 1 || !nodes.length || nodes.some(value => ![5000, 10000].includes(value)))
    throw new Error('Use a positive sample count and node profiles 5000 and/or 10000.');
  fs.mkdirSync(directory, { recursive: true });
  if (fs.existsSync(path.join(directory, 'manifest.json'))) throw new Error('Choose a new output directory to preserve earlier samples.');
  const fixtures = ['large', 'stress'].flatMap(prefix => ['nodes', 'links'].map(kind => {
    const file = `cypress/fixtures/performance/${prefix}-graph-${kind}.csv`;
    return { file, sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(project, file))).digest('hex') };
  }));
  const manifest = { startedAt: new Date().toISOString(), project, baseUrl, browser, samples, nodes,
    spec, freshBrowserPerSample: true, automaticRetries: 0, fixtures,
    host: { platform: os.platform(), release: os.release(), arch: os.arch(), node: process.version,
      cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, totalMemoryBytes: os.totalmem(), freeMemoryBytes: os.freemem() },
    cypressVersion: require('cypress/package.json').version, source: sourceSnapshot() };
  write(path.join(directory, 'manifest.json'), manifest);
  const runs = [], measurements = [];
  const progress = { ...manifest, status: 'running', runs };
  for (let sample = 1; sample <= samples; sample++) {
    for (const count of nodes) {
      const runDirectory = path.join(directory, `${count}-sample-${sample}`);
      fs.mkdirSync(runDirectory);
      const job = { directory: runDirectory, sample, nodes: count, browser, baseUrl };
      const jobFile = path.join(runDirectory, 'job.json'); write(jobFile, job);
      progress.current = job; write(path.join(directory, 'progress.json'), progress);
      console.log(`Starting ${count} records, sample ${sample}/${samples}`);
      const log = fs.openSync(path.join(runDirectory, 'cypress.log'), 'w');
      const started = Date.now();
      const result = spawnSync(process.execPath, [__filename, '--job', jobFile], {
        cwd: project, env: { ...process.env, ELECTRON_RUN_AS_NODE: '' }, windowsHide: true,
        stdio: ['ignore', log, log], timeout: 45 * 60 * 1000,
      });
      fs.closeSync(log);
      const resultFile = path.join(runDirectory, 'cypress-results.json');
      const testResult = fs.existsSync(resultFile) ? json(resultFile) : null;
      const measurementFile = path.join(runDirectory, 'downloads', `analytical-hulls-${count}-sample-${sample}.json`);
      const measurement = fs.existsSync(measurementFile) ? json(measurementFile) : null;
      if (measurement) measurements.push(measurement);
      const run = { sample, nodes: count, directory: runDirectory, exitCode: result.status,
        infrastructureError: result.error?.message || (!testResult?.runs ? testResult?.message || 'No usable Cypress result' : null),
        tests: testResult?.totalTests ?? 0, passed: testResult?.totalPassed ?? 0, failed: testResult?.totalFailed ?? 0,
        pending: testResult?.totalPending ?? 0, skipped: testResult?.totalSkipped ?? 0,
        durationMs: testResult?.totalDuration ?? null, wallDurationMs: Date.now() - started,
        measurementComplete: measurement?.complete === true && Object.keys(measurement.limitsMs).every(key => Number.isFinite(measurement.metrics[key])),
        exceededBudgets: measurement?.budgetChecks?.filter(check => !check.passed) || [],
      };
      runs.push(run); write(path.join(directory, 'progress.json'), progress);
      console.log(`Finished ${count} sample ${sample}: ${run.passed} passed, ${run.failed} failed, ${run.exceededBudgets.length} unmet limits`);
    }
  }
  const profiles = nodes.map(count => {
    const data = measurements.filter(measurement => measurement.nodes === count);
    const keys = Object.keys(data[0]?.limitsMs || {});
    return { nodes: count, requestedSamples: samples, recordedSamples: data.length,
      completeSamples: data.filter(measurement => measurement.complete).length,
      launchMetrics: Object.fromEntries(Object.keys(data[0]?.launch?.metrics || {}).map(key => {
        const values = data.map(measurement => measurement.launch?.metrics?.[key]).filter(Number.isFinite);
        return [key, { samples: values.length, p50Ms: percentile(values, 0.5), p95Ms: percentile(values, 0.95),
          maxMs: values.length ? Math.max(...values) : null, informationalOnly: true }];
      })),
      metrics: Object.fromEntries(keys.map(key => {
        // Include every measured value, including failed samples; never report
        // a faster percentile by silently dropping an over-budget run.
        const values = data.map(measurement => measurement.metrics[key]).filter(Number.isFinite);
        const p95 = percentile(values, 0.95), limitMs = data[0].limitsMs[key];
        return [key, { samples: values.length, p50Ms: percentile(values, 0.5), p95Ms: p95,
          maxMs: values.length ? Math.max(...values) : null, limitMs,
          passed: values.length === samples && values.every(value => value <= limitMs),
          proposedCiWarningMs: p95 === null || p95 < 1 || values.length < 5 ? null : Math.ceil(p95 * 1.25),
          proposedCiFailureMs: p95 === null || p95 < 1 || values.length < 5 ? null : Math.ceil(p95 * 1.5) }];
      })) };
  });
  const sourceUnchanged = JSON.stringify(manifest.source) === JSON.stringify(sourceSnapshot());
  const coverageComplete = sourceUnchanged && runs.length === samples * nodes.length && runs.every(run => run.tests === 1 && !run.infrastructureError && run.measurementComplete);
  const passed = coverageComplete && runs.every(run => run.passed === 1 && run.failed === 0 && run.pending === 0 && run.skipped === 0);
  const summary = { ...manifest, completedAt: new Date().toISOString(), sourceUnchanged, coverageComplete, passed,
    baselineEligible: samples >= 5 && coverageComplete, percentileMethod: 'nearest rank; five samples make p95 the maximum',
    budgetPolicy: 'Opt-in usability ceilings; proposed p95-based CI budgets are informational and not enabled automatically.',
    profiles, runs };
  progress.status = 'complete'; delete progress.current; write(path.join(directory, 'progress.json'), progress);
  write(path.join(directory, 'summary.json'), summary);
  console.log(JSON.stringify({ coverageComplete, passed, baselineEligible: summary.baselineEligible, summary: path.join(directory, 'summary.json') }));
  process.exitCode = passed ? 0 : 1;
}

if (process.argv[2] === '--job') child(process.argv[3]);
else {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.stack || String(error)); process.exitCode = 2; }
}
