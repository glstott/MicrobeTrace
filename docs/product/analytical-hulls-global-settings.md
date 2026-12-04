# Analytical Hulls in Global Settings

## Agreed design and branch comparison

Option B lives in **Settings → Analytical Hulls**, alongside Filtering, Styling
and Timeline. Its Results, Groups, Cohorts and Configuration tasks reuse the
existing components and application-wide services. Analytical Hulls is not an
independently dockable view on this branch. The dialog widens for analysis and
retains its normal size for other settings. Closing it retains session drafts;
closing the feature interrupts an unfinished export.

The complete December 4 working implementation, including the previously
uncommitted and untracked files, is preserved on
`issue-analytical-hulls-view-20261204` at `7c6b36ac`. The original
`analytical-hulls` branch remains unchanged at `a7cda446`. Option B is on
`issue-analytical-hulls-global-settings`, created from local `dev` after its
fast-forward to upstream CDCgov/MicrobeTrace `dev`, `12327583`.
The baseline merge is `f7174ba7`. No remote branches have been pushed.

This mapping follows COMPLETE_HANDOFF.md in the supplied
`analytical-hulls-second-option-packet-20261204` and the inspected working code.
Historical Option A test reports are not Option B verification.

## Implementation plan

1. Preserve the working baseline, update dev and integrate both sides of the
   upstream conflicts without replacing upstream features.
2. Embed the existing workspace in the Global Settings tab with an optional
   dashboard container and explicit visibility/export lifecycle. Keep one
   mounted analytical editor, one shared service and the existing draft owner.
3. Redirect hull inspection, configuration links, draft review, selection-cohort
   menus and initial launch to Settings. Hide Settings before explicit network
   focus or opening a cohort destination. Remove the standalone View entry and
   registration. Migrate old saved analytical panes to Table while reopening
   Analytical Hulls in Settings; preserve their applied analytical state.
4. Adapt navigation checks, add targeted embedding/lifecycle/compatibility unit
   coverage, and verify scientific fixtures and browser flows at branch2's
   assigned URL, http://127.0.0.1:43102. Keep artifacts outside the repositories.
5. Report actual checks and limitations. Cypress and performance suites require
   an explicit request; do not treat historical reports as current evidence.

## Parity mapping

The evidence column identifies the relevant check families. The verification
record below distinguishes executed checks from pending end-to-end coverage.

| ID | Workflow in the Settings design | Shared implementation / verification target |
| --- | --- | --- |
| P01 | Settings tab from every view; Analytical Hulls launch opens Settings with Files available; old analytical layout panes become Table plus Settings; works with 2D closed. | Home navigation, Files launch, CommonService layout migration; embedding/compatibility units and browser. |
| P02 | All four tasks share applied state across dialog closure and every visualization. | AnalyticalHullsService, AnalyticalDraftsService; service and embedding units. |
| P03 | Persistent scope header and expandable details retain included/loaded/unresolved counts and every field/filter/timeline/threshold/source/window/baseline input. | Existing inspector and scope model; inspector units/browser. |
| P04 | Groups retains clusters, metadata, local/shared sources, stable identities and nonadditive overlaps. | Existing grouping model/service; model/service units. |
| P05 | Configuration retains immediate previews, unapplied labels, searchable fields, validation, Apply to all views and Discard. | Existing inspector/field select; inspector units/browser. |
| P06 | Counting and identity configuration retains records/sequences/specimens/cases, ID fields and verified ancestry without changing original membership. | Unchanged scientific model; model units and S01. |
| P07 | Dates retain calendar-utc-v2, UTC assumptions, complete-date validation and readable field search; no timezone picker. | Unchanged date parser/results/date-cohort models; model units. |
| P08 | Genetic distances retain exact original pairs, zero values, sparse coverage, both medians, conflicts, annotations, units and provenance. | Unchanged model and distance inputs; model units and S01/S02. |
| P09 | Missingness configuration/preview and Groups drilldowns retain eligible populations, token/type rules, valid false/zero and absent percentages for zero eligibility. | Existing inspector/model; model/inspector units. |
| P10 | Results growth and Configuration windows retain all-loaded first dates, entity deduplication and explicit coverage. | Unchanged built-in assessments; assessment units. |
| P11 | Configuration surveillance retains capture/import/download/delete/undo, exact all-loaded-ID snapshots and draft/applied baseline labels. | Existing baseline UI/model/service; inspector/assessment units. |
| P12 | Results QC table and Configuration sequence checks retain statuses, units, eligible populations, cutoff semantics and identified-original actions. | Existing assessments and plot table; assessment/results units. |
| P13 | Results retains group size, dates, locations, distances, missingness, growth, baseline and QC plots/tables, definitions and setup links. | Existing Results/plot components; results/plot units/browser. |
| P14 | Results overview retains whole-catalog stable ranking before paging, unavailable-last sorting, progress/cancel and selected details. | Existing overview model and ranking lifecycle; overview/results units. |
| P15 | Detailed chart/table paging stays linked at 12 entries with stable scales and truthful complete-table versus displayed-SVG scope. | Existing plot/results/export code; plot/results units. |
| P16 | Results keeps Replace/Add/Remove/Keep matching, global original counts, keyboard/table parity and accurate feedback. | Existing selectRecords and plot actions; service/results/plot units. |
| P17 | Invalid/stale/empty/unmapped actions preserve selection; pair plots stay read-only; group bars inspect. | Existing row validation; results/plot units. |
| P18 | Groups keeps searchable originals, included/all-loaded selection, summaries and affected-member drilldown reset/back. | Existing inspector; inspector/service units/browser. |
| P19 | Groups comparison keeps responsive pages, full comparison exports and explicit, revalidated replacement of unresolved identities in place. | Existing inspector/comparison service; inspector/service units. |
| P20 | Groups More actions keeps collapse/expand, aggregate translation, overlap guards, locks/pins and explicit focus; focus closes Settings and reveals 2D. | Existing renderer bridge and both adapters; service units/browser in Sigma and Canvas. |
| P21 | Cohorts opens the bounded/searchable library; Create starts with an unselected method. | Existing cohort manager; cohort component units/browser. |
| P22 | Cohorts retains exact/manual IDs, empty/unresolved definitions, copy/merge and read-only shared sources. | Existing cohort manager/model/service; cohort units. |
| P23 | Dates creation keeps inclusive ranges/day/week/month, mixed checks, hidden/bulk choices, UTC boundaries and loaded/included previews. | Existing date builder/model; date component/model units. |
| P24 | Date cohorts remain fixed snapshots until explicit Update from dates, with added/removed previews, pending-range guards and saved criteria. | Existing cohort editor/model; date/cohort units. |
| P25 | Import task keeps transactional CSV/JSON validation, merge/replace previews, exact IDs and full changes/errors/criteria downloads. | Existing cohort parser/editor; cohort units. |
| P26 | Closing/switching Settings retains independent incomplete drafts; save/reload/replacement safeguards reopen and focus the matching task. | Existing draft service; embedding/draft/cohort units/browser. |
| P27 | Delete/Undo retain exact definitions and related references without changing originals, current selection or unrelated constraints. | Existing service mutations; service units. |
| P28 | Network/Table/Map context menus open Settings → Cohorts → selected-record creation and focus its name; selection/drafts remain intact. | Existing menus and workspace request; embedding/browser checks. |
| P29 | Table memberships/exports, Attributes and Map/2D tooltips remain linked to saved definitions and update after edits/Undo/reload. | Existing membership integrations; Table/service units/browser. |
| P30 | Use cohort opens Table/Map/Epi Curve after dismissing Settings, retaining independent saved scopes, selection, filters and unavailable-empty behavior. | Existing CohortViewScopeService and view integrations; scope units/browser. |
| P31 | Show only this cohort and Clear remain distinct from destination scopes and selection, with exact-ID persistence and no scope widening. | Existing shared filter controls/CommonService; shared-filter units/browser. |
| P32 | Applied version-one/interchange state and recovery remain unchanged. Legacy analytical pane names route to Settings with Table as the layout placeholder. | Existing normalization/recovery plus layout migration; model/compatibility units. |
| P33 | Every group/comparison/catalog/member/Results/table/SVG/interchange/recovery download stays at its existing task with identical payload rules. Network images retain hulls and exclude HTML. | Existing export job/model/worker/plot; export/results units/browser. |
| P34 | One mounted inspector owns snapshot exports; status persists across inner tasks; leaving/closing the Settings feature interrupts, cancel stops work and dismissal restores focus. | Explicit embedded visibility plus existing job; embedding/export units. |
| P35 | Existing keyboard actions, help, statuses, focus and native editing menus remain; outer settings tab and responsive dialog expose all tasks at narrow widths. | Existing accessible controls plus dialog shell; component units/browser. |
| P36 | Services outlive the dialog/renderer; closing 2D does not dispose analysis. Bounded rendering, 128-summary cache and revision/cancellation guards remain unchanged. | Existing service/renderer lifecycle; service/embedding units. Performance remains opt-in. |

## Intentional presentation differences

- Branches/builds provide stakeholder comparison; both shells are not mounted in
  the same application. Temporary navigation state is local to each running app.
- The new entry is Settings → Analytical Hulls. Initial launch still supports
  Analytical Hulls, opening this tab without creating a network renderer.
- Legacy saved Analytical Hulls/Analytical Hulls Results panes restore as Table
  and open the analysis tab. Other layout panes and applied state are retained.
- Leaving the outer Analytical Hulls settings tab interrupts an export, as does
  closing Settings. Switching its Results/Groups/Cohorts/Configuration tasks does
  not interrupt the export.

## Future work outside parity

Persisted per-view searches/sorts/pages, detailed-plot search/date jumps,
shared/unique overlap counts, exports of every matching sorted overview page,
human-readable reports, automatic date-cohort refresh, inferred cross-dataset
identity, transmission inference and prioritization scores remain outside this
change. Upstream features remain separate from the Analytical Hulls definitions.

## Verification record

Executed December 4, 2026, on Option B in the branch2 checkout:

- Angular development compilation and TypeScript application checks passed.
  Development size-budget and missing development-license notices remain.
- The focused Angular run passed **324/324** in Chrome Headless 158. It included
  analytical scientific models, assessments, overview/results, cohorts/date
  cohorts/field options, drafts, exports, the inspector and result plots,
  memberships, shared/destination scopes, Table cohort integration, Epi Curve
  cohort integration and upstream Epi Curve component checks.
- After enabling explicit network focus with 2D closed and waiting for renderer
  readiness, the affected navigation/Results/inspector/export run passed
  **72/72**, including two additional tests. This overlaps the 324-test run;
  these are not 396 distinct tests. The initial run exposed outdated Epi Curve
  service mocks and a cancellation test that did not create pending work; both
  setups were corrected before the passing runs.
- Chrome browser exploration used only http://127.0.0.1:43102. Synthetic fixture
  S01 produced four originals, complete/available medians 2.5 with 6/6 pairs,
  dates January 1–10, X/Y location populations of two each, and Exposure
  missingness 2/4 (C/D), preserving false and zero. Result activation selected
  exactly C/D; a real Results JSON download retained the same median and scope.
- Settings closure/reopening retained a changed cohort draft while its saved
  definition stayed separate. Cohort creation began with no method selected.
  Arrow-key task navigation and analysis with 2D closed were exercised.
- Direct initial launch into Analytical Hulls opened Settings without creating
  a network or analytical dashboard pane. Both Sigma and Canvas were then
  explicitly opened through Focus members. Collapse/expand retained four
  scientific originals and median 2.5 in both renderers.
- A synthetic legacy session was imported through the normal file input. Its
  Analytical Hulls Results pane migrated to Table, Map remained, Settings
  reopened, and dataset identity, applied configuration and median 2.5 survived.
- The Settings dialog fit a 390×844 viewport (358-pixel dialog width); its tasks
  wrapped and the content remained scrollable. The existing application header
  still overflows a phone-width page; no claim of app-wide mobile redesign is made.
- Git whitespace checks passed. The scientific models, shared analytical
  service, cohort models and export serialization are unchanged from Option A's
  preserved snapshot. Upstream integration remains in the merge commit.

Artifacts are outside both repositories, under the Windows temporary directory:
`analytical-settings-unit-fixed.log`, `analytical-settings-focus-unit.log`,
`analytical-settings-results.json`, `analytical-settings-final.png`,
`analytical-settings-sigma.png`, and `analytical-settings-narrow.png`.

Cypress navigation helpers and the Results shell assertions were adapted but
**no Cypress tests were run**. Full S01–S12 end-to-end acceptance, large-data,
stress/performance/parity suites and a full regression remain unrun. The matrix
is a workflow mapping plus the unit/browser evidence above, not a claim that
every checklist item received a fresh end-to-end test. Historical Option A
evidence is not counted as Option B verification.
