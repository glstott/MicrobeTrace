# Analytical Groups

Large-data inspection, comparison and export validation is described in
[the performance runbook](../performance/analytical-hulls-performance-validation.md).

Open **Analysis → Analytical Groups** from any view. The **Analysis** dropdown is immediately to the left of **Help**. Its configuration,
cohort definitions, summaries, comparisons and linked member selection are
shared across the application and remain available when 2D Network is closed.
Clicking a hull opens the workspace's **Groups** tab directly. The workspace also works when
group boundaries are hidden or the renderer enters table-only safety mode.
New workspaces open on **Results**. Choose **Groups** for inspection and comparison,
**Cohorts** to manage saved definitions, or **Configuration** to change display
options and summary inputs. One task is shown
at a time; switching tasks retains unapplied configuration and cohort drafts.
The compact toolbar includes **Analysis settings** (gear) and, on Results,
**Download displayed results (JSON)** (download icon). Hover over these controls
to see their names. The scope bar remains visible, with expandable **Scope details**.
Configuration and cohort drafts survive closing and reopening the workspace.
Applied configuration, cohorts and comparison choices remain shared across all
views. The workspace has no separate per-view copy of those settings. Save,
reload and replacement safeguards also cover drafts retained while it is closed;
**Review changes** reopens the workspace at the corresponding draft.
Analytical Groups is no longer a Global Settings tab. Older **Analytical Hulls**
and **Analytical Hulls Results** view names in saved layouts are restored as **Analytical Groups**.

## Results plots and tables

Choose **Results** in the Analytical Groups workspace. The workspace can also be selected as the initial view
when loading data, and its dashboard pane is restored with a saved session.

Use **Show results as → Tables / Visualizations** at the top of Results to choose
one presentation for the group overview and all detailed assessments.
**Visualizations** is the default; **Tables** shows the group overview and each
assessment's data table without charts. Switching keeps the current filters,
sorting, inspected group, result pages and shared record selection. The choice
also remains when switching workspace tasks. Presentation mode, group scope,
overview measure, sort field and direction, date grouping, and comparison analysis
are saved immediately with the session. Reopening the workspace or restoring a
saved session restores those preferences. Sessions without saved preferences use
Visualizations, all groups, included size, name order (A–Z), automatic date grouping,
and date comparisons.

The collection includes group-size bars, a date histogram, location composition,
a genetic-distance histogram, missingness bars, two-window dated growth,
known/new baseline comparison and data-quality findings. Each result has a paged
data table in Tables mode and a CSV download of its complete table in either mode.
Visualizations adds SVG downloads of charts and displays QC as findings cards,
since its checks have different populations and units.
Long plot notes are folded under **Coverage and limitations**, and long table-row
explanations under **Details**. Empty-result reasons and comparison warnings stay
visible. Expanding these notes does not change calculations, selection or exports.
Comparison controls stay beneath the workspace tabs while scrolling in wider panes.
The toolbar's **Comparison controls** shortcut returns keyboard focus to the analysis
picker in any pane size; narrower or shorter panes let the controls scroll normally.
The comparison toolbar also switches between Tables and Visualizations.
In Visualizations, **Overview measure** chooses included size, current-window
dated growth, newly observed records or QC findings independently of the sort
order. Axis units, coverage and limitations follow the chosen measure.

The date chart shows its complete date range, including empty intervals.
**Date grouping** chooses automatic UTC bins or explicit days, weeks, months or
years. Extremely long spans combine the requested intervals to keep the chart
bounded; the note states the actual interval. Date tables retain 12-row paging.

Choose **Groups to show → Comparison groups** in Visualizations to compare up
to four groups side by side. **Compare analysis** switches between dates,
locations, genetic distances, missingness, dated growth and baseline status.
Displayed groups share scales, histogram boundaries and category order;
category paging moves all comparison charts together. Additional groups have
separate comparison pages. Search filters the comparison, unresolved groups
remain explicit, and unconfigured analyses do not appear as assessed zeros.
Groups can overlap, so their counts are not additive. **Inspect group** opens
the existing detailed results and selection actions. Comparison CSV downloads
retain every row; SVG downloads show the current chart.

Comparison results are available in both **Tables** and **Visualizations**.
**Comparison values → Counts / Percentages** changes chart values while tables
retain counts, denominators and percentages together. Dates use included originals
with exact dates; distances use observed comparable pairs; locations and baseline
status use included originals; missingness uses each field's eligible originals.
Growth uses all dated included entities in the configured counting unit, including
those outside the two windows. Coverage remains explicit and an empty denominator
has no percentage. Nonexclusive location and metadata categories can sum above 100%.

Choose **Compare analysis → Metadata field**, then a searchable **Metadata field**
and **Treat values as → Automatic / Categories / Numbers**. Automatic uses a single
interpretation across the included population: nonmissing finite numbers or numeric
strings are numeric; other values use categories. Categories deduplicate array
values per original record, retain zero/false, and distinguish a literal "Missing
value" category from the missing bucket. Category bars and table actions use the
shared **Result selection** mode to select exact original IDs across views.
Numeric comparisons show minimum, interpolated lower quartile, median, upper
quartile and maximum as a box plot or table. Whiskers use minimum/maximum; missing,
nonnumeric and nonfinite observations are reported separately. Numeric values keep
their original units and are not converted to percentages. Metadata assessments use
included original observations independently of the summary counting unit.
Common category ordering and numeric axes apply across the displayed groups.
Selected fields, interpretation and value mode persist with session presentation
preferences. Metadata edits refresh these results without changing applied scientific
configuration, and exports retain a separate metadata input revision.
Choose **Compare analysis → Group versus reference population** to compare a
target comparison group with **Remaining included records** or **Another group**.
Select a metadata field and interpretation. Remaining records exclude the target's
included original IDs; another group may overlap, and the overlap count is shown.
Category results retain both counts and denominators and show target minus
reference in percentage points (40% versus 15% is +25 pp). Numeric results compare
minimum, quartiles, median and maximum in the field's original units using shared
axes. Coverage and missing/invalid values remain explicit. An empty population has
no percentage or percentage-point difference. Select either population's category
records using the shared selection mode. Reference CSV and displayed JSON retain
the exact populations, raw differences and analytical context.

Choose **Pairwise and combination overlaps** to analyse 2–12 comparison groups.
The view uses every chosen comparison group, independently of overview search or
paging. Unresolved groups must be replaced or removed first. **Pairwise intersections**
shows an inclusive shared-count matrix in Visualizations, including records also
present in other groups. Its diagonal shows group sizes; colour uses shared / union
(Jaccard share). **Exact combinations** shows observed membership signatures as a
dot matrix and size bars; records in no compared group are included separately.
**Group sizes and records unique to each group** lists originals that occur in that
group and no other compared group. Group sizes remain visible in either mode.
Tables retain exact counts, denominators and selection actions; CSV exports contain
all rows, not only the displayed page. Both views select original IDs across views,
including with 2D closed. The existing Shared records result links to this analysis.
Reference identities and overlap presentation choices are saved with the session.

Histogram tables include exact numeric boundaries. Choose **Inspect** in
the group-size table to show that group's detailed results. **Jump to group results**
skips the group collection; **Full summary table** in Tables mode includes every assessment's
status, coverage and limitations. Missingness, growth, baseline and QC rows can
select their identified original records across views, including with 2D closed.
Unknown distance pairs have no invented affected-record list.

**Result selection** above the detailed plots controls how result bars and their
table actions update the shared selection. **Replace selection** is the default.
**Add to selection** keeps existing selections and adds the matching original
records; **Remove from selection** removes matching records and keeps the rest.
Both preserve selected records in other groups or outside the current filters.
**Keep matching** retains only currently selected originals matching the chosen
result, removing selected records elsewhere. It can leave zero records selected.
For example, select a date interval, then use Keep matching on a missingness
result to retain only those dated records missing that field. Hover over the
selection menu for the current action's explanation. The selected-record count
is visible, and result feedback reports additions, removals and empty intersections.
Changing this menu applies no selection until a result is activated. Group bars
continue to inspect groups, and the separate Select included records action
continues to replace selection with the group's included originals.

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
bars on the displayed page; **Home** and **End** choose the first and last.
**Page Up** and **Page Down** change the chart and table page together and focus
the first applicable bar. Pages with no selectable bars remain keyboard pageable
without changing selection. **Enter** or **Space** performs
the same action as clicking, with a visible keyboard focus outline. Selection
leaves focus in the plot and announces the selected record count; inspecting a
group focuses its detailed heading. The result-selection menu is keyboard
accessible, and bar labels and table buttons identify its current action. The
same action applies to mouse clicks and Enter/Space activation. The table actions remain available. SVG
downloads remain static plots and exclude keyboard controls and focus outlines.

Search and page through current groups, or switch to comparison groups. Group
sizes are plotted and summarized one page at a time; unresolved comparisons
remain unavailable. Detailed plots always identify their selected group. Each
detailed chart and table uses pages of up to 12 rows or histogram
intervals, except the date visualization, which shows the full range. Paged results have an explicit displayed range and page number. Previous/Next
controls remain available when the data table is collapsed. Each detailed plot
keeps its scale across its pages. Table CSV and Results JSON retain the complete
data; Plot SVG contains the displayed page or full date range and labels it.
Date histograms include empty intervals and automatically use UTC days,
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
revision. SVG downloads include that context and the displayed row or interval range.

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

Clicking an area covered by multiple group boundaries opens an **Overlapping groups**
chooser on either 2D renderer. Choose a group to inspect its details; ordinary record
clicks and group dragging keep their existing behavior. Closing the chooser leaves
the inspection and selection unchanged. Choices close when their boundaries are
hidden, removed, collapsed or replaced by a new session.

The chooser and **Groups → Compare** include **Shared records**: exact original
record IDs present in every listed group, with separate included and loaded counts.
This uses membership rather than polygon geometry. **Inspect shared records** opens
a searchable, paged ID list. **Select shared records** replaces, adds to, or removes
the included intersection from the shared selection across views. Search only filters
the inspection list. Empty and unresolved intersections leave selection unchanged.
Comparison uses all selected groups, including groups on other pages, and remains
available with 2D Network closed.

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
followed by **Summary configuration**. When group or cohort boundaries are enabled
and available, **Analytical group appearance** is also available here and in
**2D Network settings → Grouping**. It controls fill and border opacity, border
width, padding, an optional single boundary color and an optional separate border
color. Reset restores the original boundary appearance. Changes apply immediately
to both network renderers and are saved with session styling without changing
memberships, analytical results, positions or selection. Controls disappear when
there are no enabled, expanded boundaries. Label controls also support cohort-only
boundaries in 2D Network.

**Subtle**, **Outline-only**, and **Presentation** presets provide starting points
for dense networks, overlapping groups, and shared graphs. Presets change fill and
border opacity, border width, and padding while keeping the chosen boundary and
border colors. The current preset is recognized from the saved numeric values;
manual edits show **Custom** when they no longer match a preset. **Default** identifies
the original numeric style.
Each slider has a numeric field for exact percentages or pixel values. Blank or
invalid edits keep the current style; leaving the field restores its current value.
Values outside the supported range are clamped. A small illustrative preview shows
two overlapping boundaries with records and links, including fill, border, colors,
and padding. The actual network continues to update immediately. Presets are saved
as ordinary boundary styling and require no new session format.

Configuration is divided into counting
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

Field menus support searching by name, including readable searches such as
`collection date` for `collection_date` or `collectionDate`. **Suggested fields**
appear first based on field names; all other loaded fields remain available.
Suggestions do not select fields or apply settings. Saved choices whose fields
are no longer loaded remain labelled **not loaded** until explicitly changed.
Menus refresh when fields are added, renamed or removed while the workspace is
open, preserving the current search and selected fields.
The missingness checklist has its own search and selected-field count. Its
**Configured fields** section highlights the draft's existing summary inputs;
searching does not deselect hidden fields or change their eligibility/token rules.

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
timezone are interpreted as UTC; no timezone selection is required. Quoted ISO
timestamps produced by CSV import are recognized too. The preview counts
timestamps without offsets, and summaries/CSV/JSON exports identify the automatic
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

Baseline choices show the name, capture time in UTC, record count and a short
reference ID. **Applied** marks the saved baseline used by results, even while
another choice is selected in the draft. The applied baseline is also identified
below the menu and in Scope details. The selected snapshot's full reference ID
remains visible; colliding shortened IDs are shown in full in the menu. A deleted
or unavailable applied snapshot stays explicitly unavailable until restored or
another choice is applied.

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

- **Choose a creation method:** the Cohorts tab opens the saved-cohort library.
  **Create cohort** starts with an unselected **Create from** menu: dates,
  selected records, an inspected group, an empty cohort, or imported definitions.
  Only the chosen form appears. Returning to the library keeps unfinished work;
  **Continue creating** or **Review changes** restores its method and inputs.
- **Create from dates:** start with the applied summary date field,
  or choose any loaded field. Add inclusive date ranges and/or choose individual
  available dates, with per-date record counts, search and paging. In **Available dates**,
  **Choose dates by** switches between individual dates, Monday–Sunday weeks,
  and calendar months. Week/month checkboxes add their complete inclusive calendar
  ranges; a partially selected period has a mixed checkbox. Counts follow the chosen
  matching scope. **Select matching dates/weeks/months** adds all search matches
  across every page and retains previous selections hidden by the search.
  **Clear selected dates** removes all added selections, including hidden ones,
  while retaining any unfinished range inputs. These actions update the preview;
  saved membership changes only on creation or **Update from dates**. Overlaps count
  once; deselecting an individual date splits an encompassing range. The
  **Selected dates** table shows every range with a Remove action, including
  choices hidden by search or paging. Date ranges and individual dates use
  the same expandable sections and aligned form rows as neighboring settings.
  An editable name is suggested from the field and dates. The live preview
  reports matching original records, currently included/outside-filter counts,
  and missing/unreadable dates. Matching defaults to **All loaded records**;
  **Current filters only** is an explicit alternative. Automatic date/UTC rules
  are the same as summaries; no timezone setting is needed.
- **Date snapshots:** creation saves fixed member IDs and the date criteria.
  Loading records, editing date values or changing filters never changes saved
  membership automatically. Reopen the cohort to review its criteria, matching
  records and added/removed-ID preview, then choose **Update from dates**.
  This replaces the saved snapshot, including removal of unresolved IDs that no
  longer match loaded records. An empty refresh is permitted after reviewing
  the removals; creation requires at least one match. **Save name only** keeps
  membership fixed. Saved IDs for date cohorts are available under **Advanced**.
  Pending ranges must be added or cleared before saving date changes.
  JSON definitions/session saves retain date criteria; CSV definitions contain
  fixed memberships only. Invalid date criteria reject the entire JSON import.
  Session recovery preserves usable fixed memberships if optional date criteria
  are damaged, with the original criteria retained in recovery data.
- **Create from selection:** save selected loaded original records, including
  selected records outside current filters. Choose **Selected records** in
  the creation-method menu. **Save selection as cohort** is also available by
  right-clicking a record in 2D Network or the Nodes table, or a marker/map area
  in Map. It opens the same selection form and focuses the name input; review
  the member count and choose **Create from selection** to save. Right-clicking
  another record leaves the shared selection intact. The action is disabled
  for an empty selection, and operates on original records even when selection
  includes records outside current filters. Existing cohort/configuration
  drafts are retained. Table and Map also support the context-menu key or
  **Shift+F10**, with the normal text-editing menu retained in inputs.
  New cohorts receive a stable ID.
- **See saved membership in other views:** choose **Cohorts** in the Nodes
  Table's existing column picker. This optional column shows every saved
  membership, supports Table sorting/filtering and CSV/XLSX export, and retains
  imported fields (a conflicting name is shown as **Cohorts (Analytical Groups)**).
  **View Attributes** in either 2D renderer and enabled record tooltips in 2D
  and Map show the same labels and hull colours. Records outside all saved
  cohorts show **None** in Table and Attributes. Labels reflect applied local
  and shared cohorts, including overlaps; filters and unapplied drafts do not
  change membership. Saved edits, deletion, Undo and session replacement update
  the labels. The column and Map remain usable with 2D Network closed.
- **Copy inspected group:** make a local copy of its loaded and unresolved
  members. Shared/investigation cohorts remain read-only in this panel.
- **Manage manual cohorts:** rename, add or remove original member IDs, add/replace
  members from selection, or merge another local cohort's members into a draft.
  Merging deduplicates membership and keeps the source cohort. Save the draft
  to apply changes; the existing cohort ID and comparison references survive.
- **Retained drafts:** each local cohort keeps its own unapplied name, exact
  member text and entry format, including incomplete/invalid JSON, or date
  choices including incomplete pending ranges. Switching
  cohorts, creating/copying another cohort and closing Settings retain those
  drafts. The cohort selector marks unsaved drafts. Save or explicitly discard
  each draft; applied membership, summaries and exports continue to use saved
  definitions until then. Drafts are temporary for the current open session;
  save cohort changes before saving/reloading the session or loading another.
- **Protection for unapplied work:** replacing a session or using Reload Screen
  offers **Review changes**, **Discard and continue**, or **Cancel** before the
  current session is changed. Review opens the affected Analytical Groups editor;
  cancel preserves the current session and drafts. Browser reload/close uses the
  browser's standard leave-page warning. Cohort drafts, uncreated date choices
  even without a name, an uncreated cohort name, unapplied summary settings,
  baseline names and baseline-import previews are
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

Saved cohorts have a **Use cohort** menu in the cohort library, inspected group
and selected-cohort results. Choose **Open in Table**, **Open in Map** or **Open in Epi Curve** to open
that view with the cohort's loaded original records. These actions use the
applied cohort definition; save cohort edits before opening their revised scope.

Each destination keeps its own scope, shown above its data with **Clear cohort
scope**. Existing view settings and filters still apply. Opening a cohort does
not change global filters, shared selection or the other destinations' scopes.
The banner reports loaded membership, which can exceed the records shown after
filters or when records lack map coordinates or valid dates. Table exports use
its scoped rows; Links include only relationships between scoped records, and
Clusters are recalculated within that scope. Record attributes such as their
original global cluster assignments remain unchanged.

Epi Curve keeps its chosen date fields. When no first date field is configured,
opening a cohort suggests its saved date-creation field, or the applied
Analytical Groups date field. Otherwise choose a date field in Epi Curve Settings.
Scope references survive session saves and follow subsequent applied membership
edits. Deleting a cohort leaves a clearly marked unavailable, empty scope;
restore the cohort with Undo or clear the scope to return to normal view data.

Choose **Use cohort → Show only this cohort** to use a saved cohort as a shared
filter. The scope banner above the views names the cohort and reports included,
loaded and unresolved original records. **Clear cohort filter** removes only
this filter. Existing node/link field rules, thresholds, timeline restrictions,
selection and independent destination scopes are preserved. The existing
**Reveal Everything** action also removes the shared cohort filter.

The shared filter uses exact original IDs, retains only relationships whose
endpoints remain in scope, and recalculates shared clusters within that scope.
It follows applied cohort edits and survives session saves. Draft edits do not
affect it. Deleting the cohort or losing its shared source keeps the filter
active with no included records and an explicit unavailable notice; restore the
definition or clear the filter. Clearing field filters does not clear the cohort
filter. Epi Curve honors this shared cohort scope even without a destination
scope. Analytical summaries and their exported scope include the cohort filter.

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

Group, comparison, all-group, **Download displayed results (JSON)** and **Table
CSV** exports share one active export and show collection progress in the workspace
header, followed by **Preparing download** while the file is serialized in a
background worker. The status remains visible when switching workspace tasks.
**Cancel export** stops either phase immediately and discards the unfinished
file. A new export can start after cancellation or failure; shared scientific
assessments continue independently.

Each export captures its requested groups, selection, configuration, scope and
baseline when it starts. JSON includes `capturedAt` and `exportScope`; summary
and member CSVs include `captured_at` and `export_scope`. Results JSON uses
`exportScope: "results"`; table CSV uses `export_scope: "table"`, with the capture
time and original table context also retained in its `context` column. Results
JSON retains the clicked group-overview page, search and sort order, the selected
group's displayed summary and every complete detailed plot table. Table CSV
includes all rows, including rows on other table pages or beyond the chart's
displayed chart page. These exports capture the displayed assessment state without
waiting for later provider results. Changing inspection,
comparison choices, selection or unapplied drafts while it runs does not change
that snapshot. Applying analytical changes, replacing the session or closing the
Analytical Groups view interrupts the export and prevents its download.

Completed, cancelled, interrupted and failed exports have distinct status
messages. **Export complete** means the complete file was handed to the browser
for downloading; the browser controls its final save location. Cancelled and
interrupted exports do not download partial files. Dismiss clears the status and
returns keyboard focus to the initiating download button or export menu, or the
current task when that control is no longer visible.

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
The evidence() interface supplies serializable group/scope context for report integration.

### Multi-period growth and historical snapshots (in development)

Historical summary changes show available values first. **Unavailable summaries (N)**
expands measures unavailable in both snapshots, in either results mode. A zero,
one-sided available value or missing numerical delta is not treated as a wholly
unavailable summary. CSV and JSON exports retain all summaries, including folded ones.

Results comparisons include weekly/monthly first-observation trends with 2–60 periods, UTC calendar or group-relative alignment, common scales, shared period paging, original-record selection and complete CSV exports. Counting identities and earliest exact dates use all loaded observations, including earlier observations hidden by filters. The explicit reference date is inclusive; partial periods are marked and future periods are unavailable. Percentages use dated represented entities on/before that date, including those outside the displayed range. Relative monthly anniversaries clamp to the final day of shorter months. Cumulative values cover the displayed span only; percentage change is unavailable after a zero prior count.

`analyticalGroupSnapshots` is a separate, versioned session-state collection. Captures freeze comparison group memberships, resolved summaries/provenance, scope/configuration, included population IDs and configured field values for included group members (plus the chosen additional metadata field). Distance links are represented by their summaries; fields actually copied are listed. Captures reject unresolved groups, superseded analysis/session inputs, aborted work, more than 100 groups or snapshots larger than 10 MB. Snapshot JSON import validates memberships, historical values, version, timestamps and metric contracts; conflicting IDs and unreadable history never overwrite existing evidence. The earlier original-ID surveillance baseline format remains separate.

The collapsed **Saved snapshots (N)** library searches names, snapshot IDs, capture dates and group labels, sorts newest first and pages eight entries at a time. It shows UTC capture dates, group/record counts, per-snapshot JSON sizes and total uncompressed history storage. Names are editable (1–200 characters after trimming) without changing IDs or captured facts. Each entry can be downloaded or deleted. A session-local Undo buffer retains the last deletion and its original position; it expires on the next deletion or replacement/reload of session history. Deleting a selected snapshot retains the unavailable selection ID; Undo restores it. Missing selections clear foreign-ID acknowledgement.

Capture and import enforce 100 snapshots and 100 MiB of uncompressed JSON history atomically. Unchanged duplicate imports are allowed at capacity. Existing oversized histories remain readable, downloadable and removable; renaming cannot increase their size beyond existing usage. Undo can return a legacy history to its pre-deletion size, but intervening additions cannot use Undo to bypass that ceiling. Conflicts or insufficient capacity preserve both current history and the recovery buffer, with **Deleted snapshot JSON** available for recovery. Session saves persist names and retained snapshots, not the Undo buffer. Valid history values are frozen, and size/search caches are invalidated when the history or session identity changes.

Snapshot comparisons choose each historical group explicitly, without name matching. Retained/added/removed IDs use frozen included memberships; numerical summary deltas require matching configuration, units, definitions and provider revisions. Scope/population differences are explained, and foreign datasets require explicit stable-ID acknowledgement. Selection intersects historical IDs with currently loaded/included originals. CSV exports preserve all membership and summary rows, and displayed-results JSON includes the full historical evidence. Growth controls and snapshot/group identities persist with Results view preferences.
