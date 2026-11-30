# Analytical Hulls

Large-data inspection, comparison and export validation is described in
[the performance runbook](../performance/analytical-hulls-performance-validation.md).

Open **View → Analytical Hulls** from any view. Its configuration,
cohort definitions, summaries, comparisons and linked member selection are
shared across the application and remain available when 2D Network is closed.
Clicking a hull opens the workspace's **Groups** tab directly. The workspace also works when
group boundaries are hidden or the renderer enters table-only safety mode.
New workspaces open on **Results**. Choose **Groups** for inspection and comparison,
**Cohorts** to manage saved definitions, or **Configuration** to change display
options and summary inputs. One task is shown
at a time; switching tasks retains unapplied configuration and cohort drafts.
The compact scope bar remains visible, with expandable **Scope details**.
Configuration and cohort drafts survive closing and reopening the workspace.
Applied configuration, cohorts and comparison choices remain shared across all
views. The workspace has no separate per-view copy of those settings. Save,
reload and replacement safeguards also cover drafts retained while it is closed;
**Review changes** reopens the workspace at the corresponding draft.
Analytical Hulls is no longer a Global Settings tab. Older **Analytical Hulls
Results** view names in saved layouts are restored as **Analytical Hulls**.

## Results plots and tables

Choose **Results** in the Analytical Hulls workspace. The workspace can also be selected as the initial view
when loading data, and its dashboard pane is restored with a saved session.

The collection includes group-size bars, a date histogram, location composition,
a genetic-distance histogram, missingness bars, two-window dated growth,
known/new baseline comparison and a data-quality table. Each result has a paged
data table and a CSV download of its complete table. Plots also have an SVG
download; QC uses a table because its checks have different populations and units.
Histogram tables include exact numeric boundaries. Choose **Inspect** in
the group-size table to show that group's detailed plots. **Jump to group plots**
skips the group collection; **Full summary table** includes every assessment's
status, coverage and limitations. Missingness, growth, baseline and QC rows can
select their identified original records across views, including with 2D closed.
Unknown distance pairs have no invented affected-record list.

Group-size bars open the group's detailed plots using the same action as
**Inspect** in the overview table. Date bins, location bars, missingness bars,
growth windows and known/new baseline bars select their identified original
records across views. Date selections use that bin's exact UTC bounds; location
selections follow the same nonexclusive values as the summary, including missing
locations. All selection stays within the currently included group. Empty bins,
zero-record results, unavailable results and unmapped results have no selection
action and do not clear existing selection. Genetic-distance bins remain read-only
because they represent comparable pairs. QC keeps its existing table actions.

Tab enters each actionable plot at one bar. Arrow keys move between available
bars; **Home** and **End** choose the first and last. **Enter** or **Space** performs
the same action as clicking, with a visible keyboard focus outline. Selection
leaves focus in the plot and announces the selected record count; inspecting a
group focuses its detailed heading. The table actions remain available. SVG
downloads remain static plots and exclude keyboard controls and focus outlines.

Search and page through current groups, or switch to comparison groups. Group
sizes are plotted and summarized one page at a time; unresolved comparisons
remain unavailable. Detailed plots always identify their selected group. Bar
plots show at most 12 categories, with all categories available in the table and
CSV. Date histograms include empty intervals and automatically use UTC days,
weeks, months or years to bound the number of bins. Distance histograms use the
same distinct comparable original-record pairs as the median, including valid
zeros and excluding conflicts, mismatched metrics and contact-only values.
Unknown distances are not plotted as zero. Locations may be nonexclusive;
missingness percentages use each field's eligible population.

The **Group overview** table shows included size, dated growth, newly observed
records and QC findings together, with units, status, assessment coverage and
expandable limitations. Sort by group name or any measure using **Sort by** or
the column headings; **Order** reverses the direction. Metric sorting ranks all
matching groups before paging, including groups beyond the current page.
Unavailable and unassessed values remain last in both directions; an assessed
zero is a numeric result. Ties use group name and reference ID for stable ordering.
Dated growth ranks the number first dated in the current window and also shows
the previous count and absolute change. QC ranks checks with findings, not
affected records or an investigation risk score. Sorting retains the inspected
group and its detailed plots. The initial order is by name.

For large catalogs, sorting shows progress and **Cancel sorting** returns to
name order. Changing inputs, searches or tasks supersedes unfinished sorting.
Only compact metric results are retained for ordering; the full-summary cache
remains bounded. Shared assessments finish before their results are ranked.
Overview CSV and displayed-results JSON downloads retain the displayed page's
order, metric values, units, statuses and coverage, plus the sort and scope context.

Results follow the applied global configuration and current analytical filters.
An unapplied configuration is explicitly identified. **Analysis settings** and each
plot's configuration link open the corresponding **Configuration** section in the workspace.
Unavailable inputs show an explanation and configuration link. Growth,
surveillance and QC are built in and use the applied configuration; no external
analysis service is required.
**Download displayed results (JSON)** includes the group-size page, the selected
group's full summary and all detailed plot tables, with configuration, scope and
revision. SVG downloads include that context and any displayed category limit.

## Groups and configuration

In **Groups**, expand **Group by** to choose cluster/metadata groups, search
the group list, and inspect a group. **Select included** selects original records.
**More actions** contains additional selection choices and clearly labelled
**2D Network actions** for collapse, layout locks and focus.
Select comparison checkboxes in the list, then choose **Compare (N)**. The
comparison table aligns metrics across groups and keeps column headings visible.
It shows a small page of groups appropriate to the available width, with first,
previous, next and last page controls. Exports include the entire comparison,
including groups on other pages. **Back to groups** returns to inspection.

**Cohorts** opens a searchable library showing names, original-member counts,
short reference IDs and saved/draft status. **Create cohort**, **Edit**, and
**Import cohorts** each open their own view. Returning to the library retains
drafts. Full reference IDs and a **Copy ID** action are available in the editor.
The library and comparisons both bound the number of rendered entries for large
sessions. Unresolved comparison references and removed-cohort drafts remain
explicit and recoverable.
Deleting or replacing a local cohort definition releases its comparison and
layout choices; Undo can restore them. Changed cluster/grouping identities retain
unresolved comparisons for explicit replacement.

In **Configuration**, **Display options** controls hull and label visibility,
followed by **Summary configuration**. Configuration is divided into counting
and identity, dates, geography, genetic distances and missingness, with advanced
identity/eligibility rules, **Growth and surveillance**, and **Data quality**
available separately. Setup links open the relevant section and field. Checks
whose inputs or cutoffs are absent remain explicitly unassessed.
The setup summary updates immediately as fields are selected and is labelled
**Draft setup · not applied** until **Apply to all views** is chosen. Discarding
changes restores the applied values. Scope details distinguish the applied
summary date field from a separate active timeline filter.
Group, comparison and all-group exports are available beside their respective
results. Cohort definition downloads remain in the cohort library.
Imported cohorts can be drawn alongside those boundaries.

Hull shape, area and overlap represent membership. They do not establish
geographic extent, transmission direction or epidemiological relatedness.

## Scope and identity

Summaries use original records before group/distance collapse, current analytical
filters, the threshold, enabled relationship sources, and the applicable
timeline scope. Current clusters use the existing connected-component helper.
Camera movements and link-detail settings do not change scientific inputs.

Metadata/cohort groups distinguish loaded and included populations. Dynamic
clusters have no invented pre-filter total. Changed cluster identities become
unresolved comparison references until a replacement is chosen explicitly.
Dataset, grouping definition and stable cohort source IDs determine identity;
display labels and numerical cluster indices alone do not.

Unresolved comparison cards retain their last known label, including after a
session save and reload. Select **Choose replacement**, search current groups,
then review the source and included/loaded original-record counts before choosing
**Replace comparison**. Groups already in the comparison are excluded. Replacement
keeps the card's position; **Cancel replacement** leaves it unchanged. A matching
label or cluster number never selects a replacement automatically. Older saved
sessions without a previous label identify that limitation explicitly.

Existing missing-category and first-array-value grouping conventions remain.
Location summaries count multiple distinct values independently.

## Summary configuration

Date/geography initially inherit existing timeline/map configuration. Explicit
overrides are saved. Counting defaults to **records**; other units support:

- **ID fields:** choose the field identifying a sequence, specimen or case.
  Repeated identities count once. Missing identities are reported separately.
  Counts are unavailable when none of the original records can be mapped.
- **Typed parent hierarchy:** configure record-type and parent record-ID fields
  and exact type values. A sequence represents specimen/case ancestors without
  adding ancestors to group membership or linked selection. Broken/cyclic
  ancestry remains unresolved.

The counting unit does not force every metric into that unit.

The **Current scope** overview shows included/loaded original records, the actual
threshold and metric, enabled relationship sources, field filters, minimum
cluster size, nearest-neighbor setting, timeline bounds, saved growth window and
baseline. Group overview cards show size, date range, distance coverage and
per-field missingness. Expand **All summaries and definitions** for full details.

Use **Summary configuration** to preview a draft against currently included
records. The preview reports usable entity mappings and distinct identities,
exact/missing/uninterpreted dates, location coverage, comparable distance
pairs and per-field missingness. Missing required mappings, absent fields, invalid windows and incomplete
custom metric definitions prevent applying; partial coverage remains explicit.
Choose **Apply to all views** to save the draft or **Discard changes** to restore
the applied configuration. Comparisons, overview cards and exports continue to
use the applied configuration while a draft is being edited.

Genetic metric names and units are separate. Recognized metrics show established
units; custom metrics require an exact source metric name and explicit units.
Units label the original values without converting them. Legacy configurations
retain their metric choices and receive an empty custom-unit field on loading.
Recognized SNP/SNPs and allelic/alleles aliases match the same source metric;
custom names otherwise match exactly, ignoring case. Conflicting source metric
annotations are excluded rather than overridden.
Link-level source annotations describe the canonical `distance` field. Choosing
another numeric field uses the metric and units selected in configuration.

Distances without source metric annotations use the selected metric and units
automatically, including in legacy sessions. No separate declaration is required.
Summaries and exports distinguish pairs with source annotations from pairs using
the configured metric. Different or conflicting source annotations are still
excluded. Editing distance inputs recalculates summaries without reconfirmation.
Blank values and the CSV importer's `null` text sentinel count as missing;
zero and false remain valid values.

**Missingness** previews missing/eligible counts and percentages immediately as
fields or advanced rules change, using all currently included original records.
Apply saves these choices for group summaries, comparisons and exports; it does
not filter records. Each group's overview shows the same rates for that group's
members. **Show missing records** jumps to the matching original IDs, with an
explicit filter label and **Show all included members** to restore the full list.
Additional missing tokens and record-type eligibility can be set per field.
Fields with no eligible records show no percentage.

Date handling is automatic and independent of the viewer's computer timezone.
Complete ISO/year-first dates (`2021-07-12`, `2021/7/12`), month/day/year
slash dates (`7/12/2021`) and English month-name dates (`12 Jul 2021`,
`July 12, 2021`) are recognized in any selected date field. Slash dates with a
trailing year use month/day/year, matching the application's sample collection,
onset and resolved date fields. Summaries and exports identify the count of
records interpreted this way. Four-digit years and a complete valid calendar
date are required; short-year dates and impossible dates are not guessed.
Date-only values retain their calendar day. Timestamps with a supplied UTC marker
or offset preserve that instant and are normalized to UTC. Timestamps without a
timezone are interpreted as UTC; no timezone selection is required. The preview
counts those timestamps, and summaries/CSV/JSON exports identify the automatic
UTC assumption and the versioned `calendar-utc-v2` interpretation policy. A summary using this
assumption is marked partial even when all dates can be read. Invalid and partial
dates remain uninterpreted. Existing sessions use this same rule when their live
summaries are recomputed.

| Summary | Definition and limitations |
| --- | --- |
| Size | Distinct represented identities in the chosen unit, with mapping coverage. |
| Dated growth | Distinct included entities first dated within the saved UTC window, compared with the preceding equal-length window. First known dates use all loaded observations of each entity. |
| Newly observed | Included original IDs absent from the selected saved baseline, independently of dates and counting unit. |
| Date range | Earliest/latest recognized complete calendar date/timestamp. Includes common collection-date formats. Partial/unsupported dates are not coerced into exact dates. Shared uncertainty interpretation can replace this exact-date-only result. |
| Locations | Each record counts once per distinct location; counts are nonexclusive. Unknown values and geographic level are shown. |
| Complete-pair median | Every eligible unordered pair must have usable comparable distances. Excludes self-pairs and contact-only placeholders; valid zero distances remain valid. |
| Available-pair median | Separate statistic with known/eligible pair coverage. Identical duplicates count once; conflicting pair values are excluded and explained. |
| Missingness | Per-field missing/eligible counts with configurable applicable record types and exact missing tokens. Blank/null are missing; zero and false are valid by default. Zero denominators produce no percentage. |
| QC | Built-in field completeness, date interpretation, distance-input and optional sequence checks. The headline counts checks with findings, not affected records. Each row reports its population and units; unassessed differs from an assessed zero. |

Precomputed distances work without raw sequences. Configure distance-eligible
record types where appropriate. Verify source, field, metric and units for
imported/custom distances. Threshold/nearest-neighbor display pruning does not
prune member-pair summary inputs; explicit analytical restrictions and disabled
genetic sources still apply.

### Growth and surveillance

Choose a date field, explicit reference date and lookback in calendar days.
The current growth window includes the entire reference day in UTC. A three-day
window ending January 10 covers January 8–10; its previous window covers
January 5–7. Each entity in the configured counting unit counts once, on its
earliest recognized exact date across all loaded records. Older observations
outside the current filters still establish that date. Loading older data can
move a first known date earlier. Missing mappings, missing/uninterpreted dates
and timestamps using assumed UTC remain explicit coverage limitations. A zero
previous count has no percentage change; the absolute change is still shown.

For surveillance, **Capture baseline** saves a named snapshot of **all loaded
original record IDs**, regardless of selection, filters or counting unit. Its
capture time is recorded automatically. Select the snapshot and **Apply to all
views** to use it. Capturing a definition does not silently apply a draft.
For example, a baseline containing A/B/C compared with later data containing
A/B/C/D/E identifies D/E as newly observed, even if their collection dates are old.
Changing group labels or filters does not make known IDs new.

Download baseline JSON to transfer the snapshot to a later dataset. Import
validates the entire file before showing matched and absent original-ID counts;
confirm the preview, select the snapshot and apply. Names need not be unique,
but a snapshot ID cannot silently replace different content. A conflicting
snapshot can be explicitly imported as a new copy. Original IDs retain exact
case and whitespace. Imported/different-dataset comparisons are marked partial
because IDs must identify the same records across datasets; there is no inferred
identity matching. An absent selected snapshot produces an unavailable result.
Deleting a snapshot does not retarget the selection; **Undo baseline deletion**
restores the last deletion during the current session.

### Data-quality checks

Configured date and location fields, missingness rules and genetic distances
enable their corresponding checks. Dates distinguish missing, uninterpreted
and assumed-UTC observations. Distance checks distinguish unknown pairs from
conflicting values, inconsistent metric annotations and invalid numeric inputs.
Valid zero distances remain valid. A configured field no longer loaded is
unassessed, rather than reported as missing on every record.

Optional sequence checks require a sequence field. Restrict applicable record
types when mixed data include cases or specimens without sequences. Supported
symbols are IUPAC DNA/RNA, gaps and uncalled symbols (`-`, `.`, `?`); whitespace
is ignored. Missing sequences and unsupported symbols are separate checks.
An explicit minimum length excludes gaps/uncalled symbols from its base count;
zero disables this cutoff. An explicit maximum ambiguity percentage counts all
non-ACGTU symbols, including gaps/uncalled symbols, and flags values strictly
above the cutoff; zero is a valid cutoff. A blank cutoff is unassessed. Cutoff
checks use sequences with supported symbols, and report that assessed population.

QC reports input completeness and input quality. It does not establish
laboratory quality, geographic accuracy, transmission or investigation
completeness. Partial/uncertain dates are not assigned invented exact dates.
Optional shared providers can still extend or replace assessments.

## Actions

- Inspect from the searchable list or a hull click. Original-node interaction
  takes precedence. Inspection preserves selection, layout and camera.
  Changing group or analytical inputs clears affected-record drilldowns and
  member searches; drilldowns cannot display records outside the included group.
- Replace/add included members to linked selection, or explicitly select all
  loaded members, including filtered-out records.
- Collapse retains original identities and relationship provenance while
  replacing presentation. It takes precedence over distance collapse; expansion
  restores that underlying presentation. Aggregate movement translates
  represented members together.
  A collapsed group can still be expanded when filters exclude every member.
- Overlapping cohorts remain inspectable/comparable. A conflicting second
  collapse is blocked until the first group is expanded.
- Layout locks prevent automatic movement while allowing explicit dragging
  under existing individual/global pin rules. Membership changes update only
  that group's constraint; unlock preserves other pins/locks.
- Focus members is an explicit camera action.
- Collapse, layout locks and focus control the 2D Network presentation. Choices
  made while that view is closed are retained for when it reopens. Focusing
  members reveals 2D Network before moving its camera.
- Compare any number of groups under the same configuration. Lists and
  comparison columns are virtualized. Overlapping groups' totals are not
  additive. Comparison does not add prioritization scores.

## Cohort import

CSV uses one original membership per row:

    cohort_id,cohort_name,member_id
    investigation-a,Investigation A,record-1
    investigation-a,Investigation A,record-2
    follow-up,Follow-up,record-2

JSON accepts an array or a cohorts collection:

    {"cohorts":[{"id":"investigation-a","name":"Investigation A","nodeIds":["record-1","record-2"]}]}

The **Cohorts** section supports:

- **Create from selection:** save selected loaded original records, including
  selected records outside current filters. New cohorts receive a stable ID.
- **Copy inspected group:** make a local copy of its loaded and unresolved
  members. Shared/investigation cohorts remain read-only in this panel.
- **Manage cohorts:** rename, add or remove original member IDs, add/replace
  members from selection, or merge another local cohort's members into a draft.
  Merging deduplicates membership and keeps the source cohort. Save the draft
  to apply changes; the existing cohort ID and comparison references survive.
- **Retained drafts:** each local cohort keeps its own unapplied name, exact
  member text and entry format, including incomplete/invalid JSON. Switching
  cohorts, creating/copying another cohort and closing Settings retain those
  drafts. The cohort selector marks unsaved drafts. Save or explicitly discard
  each draft; applied membership, summaries and exports continue to use saved
  definitions until then. Drafts are temporary for the current open session;
  save cohort changes before saving/reloading the session or loading another.
- **Protection for unapplied work:** replacing a session or using Reload Screen
  offers **Review changes**, **Discard and continue**, or **Cancel** before the
  current session is changed. Review opens the affected Analytical Hulls editor;
  cancel preserves the current session and drafts. Browser reload/close uses the
  browser's standard leave-page warning. Cohort drafts, an uncreated cohort name
  unapplied summary settings, baseline names and baseline-import previews are
  covered, including incomplete entries.
  Saving a session or local session link warns that only applied settings and
  saved cohort and baseline definitions are included. **Save applied changes** leaves drafts
  open for later editing. Summary configuration drafts also survive closing and
  reopening Settings; save files continue to contain applied configuration only.
- **Changed/removed definitions:** external edits and cohort imports retain
  conflicting drafts, including drafts whose saved cohort was removed. These
  appear in the selector with a removed-draft label. Save the retained draft as
  a new cohort without overwriting the current saved definition, or explicitly
  discard it. Clean editors refresh to the latest saved definition. Deleting a
  cohort with unsaved work retains that work as a removed draft; undoing the
  deletion lets it be resumed under the original ID.
- **Delete cohort:** remove only that local definition, leaving original records
  loaded. Its comparison, collapse and lock references are cleared.
- **Undo last cohort change:** restore the preceding local definitions and any
  references released by that change. Selection, positions and analytical
  configuration stay current. Undo lasts until another cohort change, external
  replacement or a session reload; it is not saved in the session file.
- **Download definitions (JSON):** export local definitions in the import format,
  including exact IDs, unresolved references and empty cohorts. A CSV template
  is also available. JSON member entry supports IDs containing line breaks.

Imports default to **Add new and update matching IDs**, preserving local cohorts
not in the file. **Replace all local cohorts** explicitly removes those absent
from the file. Shared cohorts are never replaced by either action. Matching uses
exact cohort IDs, not names; renaming an existing ID updates that cohort.

Before applying, review added/updated/removed/unchanged cohorts, membership
additions and removals, and matched/unresolved original IDs. Large previews show
the first 20 cohorts and first 50 IDs per category; the downloadable full change
report includes every cohort and ID. Unresolved references remain in the saved
definition, so they can resolve when their original records are loaded later.

Import errors are collected across rows/definitions and can be downloaded as a
CSV. Invalid files make no changes. Duplicate memberships are deduplicated;
conflicting definitions are rejected transactionally. Different IDs may share a
name. Import and editor membership always use original node IDs, including when
counting cases. Member IDs retain their spaces and case. Edits based on an
externally changed definition cannot overwrite it. Explicitly discard and
reload the current saved definition, or save the retained draft as a new cohort.

## Persistence, exports and integration

Normal sessions retain versioned configuration, imported cohorts, saved baseline snapshots, comparison
references, collapse/lock choices and member positions in
session.state.analyticalHulls. Legacy sessions receive defaults. Live summaries
are recomputed on reopen rather than treated as historical outputs.

Damaged saved analytical settings are recovered field by field. Valid settings,
cohorts and positions remain available. Invalid definitions are excluded;
duplicate cohort or baseline IDs are all excluded rather than choosing an
arbitrary membership. Import validation remains transactional and strict.

The **Saved settings need review** notice provides **Download recovery data
(JSON)** with the original analytical state and explanations of what could not
be applied. Preserved originals remain in normal session saves and survive
subsequent edits and reloads. Recovery history is kept separate from active
definitions and does not become recursively nested on each save. Corrected
cohort definitions can be restored through the normal cohort importer.

An unsupported saved version is not interpreted as version 1. The current
analysis starts with supported defaults, while the complete unsupported
analytical state is preserved in recovery data for use with a compatible
version. Unknown version-one settings and unreadable recovery history are also
preserved. Recoverable originals are included in the explicit recovery download
and full session saves; scoped scientific exports use only the active settings
and definitions.

Export the inspected group, comparison or catalog as CSV/JSON, including
membership IDs, configuration, the selected baseline's full original-ID snapshot,
scope, definitions, units, coverage, assessment parameters and limitations.
Displayed-results exports include the assessment tables and provenance. Network
images retain hull appearance; the HTML inspector is
excluded from image capture.
The member CSV provides one row per original membership, including loaded,
included, selected and unresolved-reference status. Summary CSV/JSON also retain
contributing current internal and external relationship IDs.

Reproducibility/reporting remains separate. The importer uses its existing
id/name/nodeIds cohort structure. The controller reads existing investigation
cohorts without creating/editing an investigation workspace.
Optional Angular HULL_COHORT_SOURCES and HULL_PROVIDERS integrations supply
additional cohort definitions and scientific results. Register these integrations
at application scope so they are available from every view.

Providers declare an ID, revision and owned metric keys; registration order
determines authority if integrations overlap. Declare additional scientific
nodeFields/linkFields used by the provider so edits invalidate cached results,
and advance its revision when external analytical results change.
Requests carry scope and
cancellation. Superseded responses are ignored, failures/timeouts explain
limitations. Renderer connections are released when their view closes; global
analysis remains available until the application closes.
The evidence() interface supplies serializable group/scope context for future
report integration without adding another historical report store.
