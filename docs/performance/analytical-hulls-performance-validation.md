# Analytical Hulls performance validation

This opt-in check measures the shared analytical inspector on the Sigma renderer
using the existing deterministic graph fixtures:

| Profile | Original records | Distance links | Local cohort definitions |
| --- | ---: | ---: | ---: |
| Large | 5,000 | 10,000 | 5,001 |
| Manual stress | 10,000 | 25,000 | 10,001 |

Each catalog contains an all-record cohort and one cohort per original record,
alongside metadata groups. Cohort boundaries are hidden; metadata hulls remain
available. Comparisons initially include the entire catalog to exercise bounded
comparison pages, then use 20 groups for the comparison export. Full-catalog JSON and
member CSV exports still include every group.

The workload uses record counts and precomputed distances with SNP selected as the metric.
Sparse distances must remain marked incomplete, with their actual
known/eligible pair counts. It does not generate an all-pairs distance matrix.

## Measurements and ceilings

These are explicit usability ceilings for this manual, opt-in validation. They
follow the interaction/heavy-operation bands in `performance-baseline-plan.md`.
They are independent of the measured samples and must not be raised merely to
make a slow run pass.

| Operation | 5,000 records | 10,000 records |
| --- | ---: | ---: |
| Build catalog and apply grouping | 5 s | 10 s |
| First uncached all-record summary | 1 s | 1 s |
| 100 cached summary reads | 100 ms | 100 ms |
| Open full-catalog comparison | 3 s | 3 s |
| Navigate comparison to its final page | 1 s | 1 s |
| Search the cohort catalog | 1 s | 1 s |
| Inspected-group JSON export | 5 s | 5 s |
| Inspected-group CSV export | 5 s | 5 s |
| 20-group comparison JSON export | 10 s | 10 s |
| Full-catalog summary JSON export | 15 s | 30 s |
| Full-catalog member CSV export | 10 s | 20 s |

The deliberately heavy full-catalog exports have separate ceilings from normal
interaction. Their passing does not imply that 15-30 seconds is instantaneous
or that export progress/cancellation is unnecessary.

Cached reads are timed without Chai assertions in the hot loop. They must return
the same summary object, including after a camera change. The group list must
render fewer than 60 rows, comparison fewer than 20 columns, and the summary
cache must remain at or below 128 entries.

Export timing starts at the real component export action and ends at FileSaver's
download handoff, after serialization and Blob creation. The harness intercepts
only Analytical Hulls download anchors to exclude filesystem/download-manager
speed. It parses the generated payloads after timing and verifies original
record counts, sparse-distance coverage, comparison size and full-catalog
membership. An empty or truncated export cannot satisfy the test.

Graph upload/launch/readiness timings from the shared Cypress helper are
recorded separately and include automation/DOM synchronization. They are not
pure application-load timings. The embedded app instrumentation is diagnostic
and can reflect later updates during the benchmark. Hull-operation limits use
the explicit application-window timings above.

Heap and long-task values
are diagnostics for the benchmark phase and can include test payload parsing
and assertion overhead; they are not application leak or frame-gap budgets.

## Repeatable run

Start the application separately on the checkout's assigned testing port.
Set `MT_PERF_BASE_URL` to that URL and `MT_PERF_OUTPUT` to a new absolute directory
outside all repository checkouts. The runner does not start or stop servers and
does not assume a particular personal port assignment.

```powershell
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
npm.cmd run e2e:perf:analytical-hulls -- --base-url $env:MT_PERF_BASE_URL --output $env:MT_PERF_OUTPUT --samples 5 --browser chrome
```

Chrome is preferred when installed. Use `--browser electron` when Chrome is
unavailable, and retain the browser identity with the results. To diagnose one
profile, add `--nodes 5000` or `--nodes 10000`; a one-sample pilot can use
`--samples 1` in a separate output directory.

The default is five fresh-browser samples of each profile, alternating graph
sizes. Automatic Cypress retries are disabled for these measurements. Every
sample retains its complete console log, Cypress result, screenshots on failure,
limits, measured values, output byte counts and correctness outcome. Partial
measurements are saved when a test fails. A browser/infrastructure failure or
missing measurement makes coverage incomplete rather than looking like a fast
successful sample. All artifacts use the supplied external output directory.

`summary.json` reports median, nearest-rank p95 and maximum for every timing,
including measured values from failed samples. With five samples, p95 is the
maximum; these are local observations rather than a population guarantee.
Five complete samples are required for baseline eligibility. Candidate CI
warning/failure values use p95 times 1.25/1.5 and remain informational; this
command never enables machine-specific budgets in the general CI suite.
Sub-millisecond measurements do not receive candidate CI thresholds because
timer quantization makes such limits misleading.

Treat a correctness, timing or bounded-rendering failure as a failed validation.

The task-menu redesign replaces horizontal comparison virtualization with a
responsive table showing at most four groups per page. Its navigation measurement
is `hullComparisonNavigateMs`; earlier comparison-scroll measurements describe the
previous UI and are not a benchmark of the redesigned table. Run the opt-in suite
again before publishing updated performance results.
Those historical measurements also predate consolidation into the Analytical Hulls
workspace. The harness now opens its Groups tab and measures the shared inspector
inside that workspace; it no longer waits for a Global Settings dialog.
Rerun the failing profile separately for diagnosis and preserve the original
samples. Record browser, hardware, build mode and workload when comparing runs.
