> **⚠️ Feature in development:** These instructions describe Analytical Groups in the development version of MicrobeTrace. Controls, calculations, and export formats may change before release.

Analytical Groups lets you inspect groups of records, compare their characteristics, and save named cohorts for use in other views. Results can be displayed as tables or visualizations. Selecting records in this view also selects them in the linked network, table, and geographic views.

The example below shows the built-in sample dataset, with 19, 12, and 2 included records in its three clusters.

![Analytical Groups Results with Visualizations selected, the overview measure controls, and included-size bars for three sample clusters.](images/analytical-groups/analytical-groups-results-visualizations.jpg)

## Opening Analytical Groups

1. Load your data and launch the visualization, or select **Continue with Sample Dataset** on the welcome screen.
2. Open **Analysis > Analytical Groups**. The **Analysis** menu is immediately to the left of **Help**.
3. Select a workspace tab:

- **Results** displays group summaries, charts, tables, and comparisons.
- **Groups** lets you choose a grouping field, inspect members, and select groups to compare.
- **Cohorts** lets you create, edit, import, and reuse named sets of records.
- **Configuration** contains analytical inputs and group boundary settings.

The workspace can be used with **2D Network** closed or group boundaries hidden. Configuration, cohorts, comparisons, and record selection are shared across views.

## Configuring the analysis

Metadata fields can be used to group records. Dates, locations, and genetic-distance inputs enable the corresponding summaries. Choose the inputs available in your data.

1. On **Groups**, expand **Group by** and choose a metadata field or the available cluster grouping. Search the list and inspect a group.
2. Open **Configuration > Summary configuration**.
3. Leave **Counting unit** as **records**, or configure identity mapping to count sequences, specimens, or cases. Group membership and record selection continue to use original record IDs.
4. Choose the date, geography, genetic-distance, and missingness inputs you need. Field menus can be searched by name. Review suggested fields before using them.
5. Check the coverage preview for usable identities, interpretable dates, locations, comparable distance pairs, and missingness. Unavailable assessments explain which inputs they need.
6. Select **Apply to all views**, then return to **Results**. Use **Scope details** to review the settings and filters behind the results.

Configuration edits show **Draft setup · not applied** until they are applied. Results continue to use the applied settings. **Discard changes** restores those settings.

**Loaded** records are available in the session. **Included** records remain within the current analytical scope after applicable filters, relationship sources, thresholds, and timeline restrictions. Groups and cohorts can have different loaded and included counts. Current clusters are calculated from the current scope.

Changing the counting unit changes the relevant summaries without changing original group membership.

## Viewing results

Use **Show results as > Tables / Visualizations** on the **Results** tab. Visualizations is the initial default.

1. Use **Find groups**, **Sort by**, and **Order** to locate groups. Sorting applies to all matching groups before paging.
2. In Visualizations, choose an **Overview measure**: included size, current-window dated growth, newly observed records, or QC findings. The measure and sort order are independent.
3. Select a group bar, or **Inspect** in the overview table, to open its detailed results.
4. Use **Date grouping** to select automatic intervals, days, weeks, months, or years. The chart covers the full date range, including empty intervals. Combined intervals are identified when a long span requires them.

The date examples below use **Collection_Date** for dates and **State** for locations in the sample dataset. Cluster 1 has 17 dated records out of 19, with 2 missing dates. Monthly grouping shows 8 records in July 2021 and 9 in August 2021.

![Cluster 1 date distribution in Visualizations mode, grouped by month, with 8 original records in July 2021 and 9 in August 2021.](images/analytical-groups/analytical-groups-results-date-visualization.jpg)

Switch to **Tables** to see the same counts, exact interval bounds, and record-selection actions.

![The same Cluster 1 date distribution in Tables mode, showing July and August counts, exact interval bounds, and Select records actions.](images/analytical-groups/analytical-groups-results-tables.jpg)

Switching between tables and visualizations keeps filters, the inspected group, sorting, result pages, and selected records. Presentation preferences are retained when switching workspace tabs and are included in saved sessions.

### Reading the summaries

- **Group size** uses the configured counting unit and reports identity-mapping coverage.
- **Dates** shows recognized dates from the selected field. UTC interpretation, missing dates, unreadable values, and assumed-UTC timestamps remain identified.
- **Locations** shows composition by the selected field and geographic level. A record with multiple locations can contribute to several categories.
- **Genetic distances** shows comparable original-record pairs using the configured field, metric, and units. Unknown distances are not zeros. Complete-pair and available-pair medians have different coverage requirements.
- **Missingness** reports missing and eligible counts for each configured field. Zero and false are valid values by default.
- **Dated growth** compares entities first dated in the configured window with the preceding equal-length window. First known dates use loaded observations, including those outside current filters.
- **Newly observed records** identifies included original IDs absent from a saved baseline, independently of collection date.
- **Data quality** reports configured completeness and input-quality checks. The headline counts checks with findings, not affected records or investigation risk. Visualizations uses findings cards because the checks have different populations and units.

Unavailable and unassessed results include explanations and remain distinct from an assessed zero. Expand **Coverage and limitations** for plot explanations or **Details** for long table-row explanations. Empty-result reasons and comparison warnings remain visible.

Comparison controls stay below the workspace tabs in wider panes. **Show tables / Show visualizations** changes presentation there too. The toolbar's **Comparison controls** shortcut returns to the analysis picker; in narrow panes, the controls scroll with the content.

## Selecting records

Choose a **Result selection** action before selecting a chart result or using its table action:

- **Replace selection** selects matching included originals in place of the current selection.
- **Add to selection** adds matching records to the existing selection.
- **Remove from selection** removes matching records and retains other selected records.
- **Keep matching** retains only selected records that also match the result.

Date intervals, location categories, missingness results, growth windows, and baseline results can select their identified original records. For example, select a date interval, then use **Keep matching** on a missingness result to retain selected records missing that field.

Group-size bars inspect groups. Genetic-distance bins represent pairs and are read-only. Empty or unavailable bars leave selection unchanged; **Keep matching** on an actionable result can intentionally clear the selection.

For keyboard navigation, Tab enters an actionable chart, arrow keys move between bars, and Enter or Space activates one. Home and End move to the first and last available bars. Page Up and Page Down change paged results.

## Comparing groups

1. On **Groups**, select the comparison checkboxes beside the groups you want to review, then select **Compare (N)**.
2. Review the aligned summaries under the same applied configuration. Use the page controls to reach additional groups.
3. On **Results**, set **Groups to show** to **Comparison groups**.
4. Use **Compare analysis** to choose dates, locations, genetic distances, missingness, dated growth, baseline status, or another comparison described below.

Comparisons are available in both Tables and Visualizations, with up to four groups per page and shared scales, categories, and histogram boundaries.

**Shared records** lists the exact original IDs present in every compared group. **Inspect shared records** opens a searchable list. **Select shared records** can replace, add to, or remove the included intersection from the shared selection.

When group boundaries are visible in 2D Network, clicking an area covered by several boundaries opens **Overlapping groups**. Choose a group to inspect, or use the shared-record tools. Closing the chooser preserves selection. Group comparisons also work with 2D Network closed.

### Counts and percentages

Select **Comparison values > Counts / Percentages** to compare groups of different sizes. Tables retain **Count**, **Denominator**, and **Share (%)** in either mode. For example, 10 of 20 records is 50%, while 30 of 200 is 15%.

Each analysis identifies its denominator. Dates use originals with exact dates; genetic distances use observed comparable pairs; missingness uses eligible records for each field. Locations and baseline comparisons use included originals. Growth uses dated included entities in the configured counting unit, including dates outside the two displayed windows.

Missing coverage remains visible. A zero denominator has no percentage, and categories allowing multiple values can sum above 100%.

### Comparing a metadata field

Select **Compare analysis > Metadata field**, choose a loaded field, then choose **Treat values as**:

- **Categories** compares counts and percentages for each value. Arrays count once per distinct category in each original record. Missing values have a separate category; zero and false remain valid. Category bars and table actions support the shared selection controls.
- **Numbers** compares the minimum, lower quartile, median, upper quartile, and maximum. Box plots show quartiles and medians, with whiskers at the minimum and maximum. The table lists the same values. Missing, nonnumeric, and nonfinite values are reported separately. These statistics retain the field's units, so percentage mode does not apply.
- **Automatic** uses numbers when every nonmissing value in the included population is a finite number or numeric string. Otherwise it uses categories. Choose an explicit interpretation for numeric category codes or numeric fields containing invalid entries.

Metadata comparisons use included original records independently of the summary counting unit. The field, interpretation, and count/percentage choices are saved with presentation preferences. Downloads retain counts, denominators, statistics, and analytical context.

### Comparing a group with a reference population

Select **Group versus reference population** to compare a group's metadata with **Remaining included records** or **Another group**. Remaining records exclude the target group's included originals. Another group can overlap; the view reports the shared count.

Category results show both counts and denominators, with a percentage-point difference. For example, 40% versus 15% is **+25 pp**. Numeric results compare the minimum, quartiles, median, and maximum on shared axes in the field's original units. Empty populations have no percentage or percentage-point difference.

Category actions select target or reference records across views. Reference CSV and displayed-results JSON retain the full populations and exact differences.

### Comparing overlaps

Choose **Pairwise and combination overlaps** for **2–12 comparison groups**. This analysis uses every compared group, independently of overview search and paging. Replace or remove unresolved groups before comparing.

- **Pairwise intersections** displays shared counts as a matrix or table. Each pair can include records belonging to other groups. The diagonal shows group sizes; color represents shared / union, or Jaccard share.
- **Exact combinations** displays observed memberships as a dot matrix with size bars, or a table. Each row excludes every other compared group. Records in none of the compared groups have a separate row.
- **Group sizes and records unique to each group** identifies records belonging only to that group among those compared.

Group sizes remain visible beside the overlap visualization. Select a cell, combination, or unique-record action to update the shared selection. Overlap and unique-record CSV downloads include all rows and exact IDs. Displayed-results JSON includes both analyses. Reference and overlap controls are saved with presentation preferences.

Groups can share records, so their totals are not additive. Shared-record counts use membership IDs. A boundary's shape, area, or overlap does not establish geographic extent, transmission direction, or epidemiological relatedness.

## Creating and editing cohorts

A cohort is a named set of original record IDs that you can save and revisit.

1. Select **Cohorts > Create cohort** and choose **Create from**. You can start from selected records, dates, an inspected group, an empty cohort, or imported definitions.
2. Review the members, enter a name, and save. **Save selection as cohort** is also available from the context menu in 2D Network, the Nodes table, and Map.
3. Reopen a cohort to rename it, edit members, or review date criteria.
4. Use **Use cohort > Open in Table**, **Open in Map**, or **Open in Epi Curve** to inspect it elsewhere. Each destination has a scope banner and **Clear cohort scope** action; its other filters still apply.

To filter the shared analytical scope, select **Use cohort > Show only this cohort**. **Clear cohort filter** removes that filter. This is separate from selecting records or opening a cohort in one view.

The Nodes table has an optional **Cohorts** column in its column picker. It shows saved memberships, including overlaps, and supports filtering, sorting, and exports.

### Creating a cohort from dates

Choose a date field, then add ranges or available dates. **Choose dates by** offers individual dates, weeks, and months. Check whether matching uses **All loaded records** or **Current filters only**.

A date cohort saves fixed membership IDs and its date criteria. Later data or date edits change the preview. Select **Update from dates** to update the saved membership explicitly.

### Importing and deleting cohorts

**Import cohorts** accepts CSV or JSON definitions. Review the membership-change preview before applying it. Matching uses exact cohort and record IDs, including case and spaces. Unresolved IDs are retained so they can resolve when records are loaded later. JSON retains date criteria; CSV contains fixed memberships only.

Deleting a local cohort removes its definition and leaves the underlying records loaded. **Undo last cohort change** restores the preceding local definitions during the current session. If the deleted cohort filtered a view or the shared scope, that scope stays unavailable until you restore the cohort or clear the scope.

## Changing group boundaries

1. Open **Configuration > Display options**. Enable **Draw Group By hulls** and/or **Draw cohort hulls alongside Group By hulls**. Use **Show group labels** to control their labels.
2. Expand **Analytical group appearance**. These controls appear when group or cohort boundaries are enabled, available, and expanded. They are also available in **2D Network settings > Grouping**.
3. Select a preset or adjust fill opacity, border opacity, border width, and padding. Keep group colors or choose a single boundary color; a separate border color is optional.
4. Review the preview and the network. The preview illustrates the style, not the actual memberships. **Reset boundary appearance** restores the default style.

The presets are **Subtle** for unobtrusive boundaries, **Outline-only** for borders without fills, and **Presentation** for more prominent boundaries. Presets retain chosen colors. Manual numeric changes show **Custom** when they no longer match a preset.

The example below uses Presentation.

![Analytical group appearance expanded in Configuration, showing Subtle, Outline-only, and Presentation presets and an illustrative boundary preview, with Presentation selected.](images/analytical-groups/analytical-groups-boundary-presets.jpg)

Each slider also has a numeric field. This example uses 22% fill opacity, 100% border opacity, a 3 px border, and 12 px padding.

![Boundary appearance controls showing existing group colors, fill opacity, border opacity, border width, boundary padding, matching border color, and Reset boundary appearance.](images/analytical-groups/analytical-groups-boundary-appearance.jpg)

Appearance changes apply immediately to both 2D Network renderers and are saved with session styling. They do not change group membership or analytical results.

Under **Groups > More actions**, **2D Network actions** let you collapse or expand a group, change layout locks, and focus its members. Collapse preserves original record identities. A conflicting second collapse is blocked when groups share members.

## Comparing growth across multiple periods

1. In **Configuration**, set the counting unit, date field, and growth reference date, then apply the settings.
2. On **Results**, set **Groups to show** to **Comparison groups** and **Compare analysis** to **Growth across multiple periods**.
3. Select **Weekly** or **Monthly** and choose 2–60 periods.
4. Align periods to the **UTC calendar** or **each group's first observation**.

Calendar weeks start Monday and calendar alignment ends at the reference date. Relative alignment starts at each group's first observation; relative months use anniversaries of that date, clamped to the end of shorter months.

Each represented entity counts once, using its earliest exact date across all loaded observations, including observations outside current filters. Undated and unmapped entities are reported separately. The reference date is inclusive. Incomplete periods are marked and future periods remain unavailable.

Tables and visualizations share period pages and chart scales across groups. Percentages use all included entities dated on or before the reference date, including those outside the displayed range. Tables retain period bounds, cumulative counts within the displayed range, and changes from the preceding displayed period. Percentage change is unavailable when the preceding count is zero.

CSV includes every period. Result selection applies to matching included original records and works with 2D closed.

### Growth example

These screenshots use an illustrative 12-record dataset, with two records dated in each month from January through June 2026. The configuration counts **records**, uses **Observed date** and **Region**, and sets the reference date to **2026-06-30**. These are demonstration records, not observed investigation data.

At follow-up, **Example cohort A** has seven members and **Example cohort B** has six; three belong to both. The charts compare March through June on a shared count scale. Cohort A's two February records fall outside the displayed range.

![Growth trends in Visualizations mode, comparing Example cohorts A and B over four UTC calendar months from March through June 2026. Cohort A has monthly counts of 2, 2, 1 and 0; cohort B has 0, 2, 2 and 2.](images/analytical-groups/analytical-groups-growth-trends-visualizations.jpg)

The table below shows cohort A alone. March and April each contain 2 of its 7 dated records (28.57%); May contains 1 (14.29%) and June contains 0. The denominator includes the two February records. June's selection action is disabled because its count is zero.

![Growth trends in Tables mode for Example cohort A, showing all four monthly rows, counts, denominators, shares, exact date bounds, cumulative counts, changes and record-selection actions.](images/analytical-groups/analytical-groups-growth-trends-tables.jpg)

## Comparing saved snapshots

Snapshots let you compare saved memberships and summaries with a later review.

### Saving a snapshot

1. Choose **Changes between saved snapshots** under **Compare analysis**.
2. Select an **Additional field to save** if you want to retain another metadata field.
3. Enter a **Snapshot name** and select **Save comparison snapshot**. This captures every resolved comparison group.
4. Save the MicrobeTrace session to keep the history.

A snapshot retains loaded, included, and unresolved memberships; summaries with coverage and provenance; configuration and filters; and included records' configured date, location, identity, and missingness values, plus the additional selected field. Distance links are represented by their saved summaries. Captured fields are listed beside each chosen snapshot.

Each snapshot is limited to 100 groups and 10 MB. Capturing can be cancelled and is interrupted if analytical inputs or the session change. Existing ID-only surveillance baselines cannot reconstruct historical summaries or field values.

### Choosing snapshots and groups

Select a **Before** snapshot and group, then an **After** snapshot and group. Matching uses exact identity. Changed identities require an explicit choice and are never matched by label.

Select a field captured in both snapshots to compare historical category counts/shares or numeric quartiles. Automatic interpretation considers both saved groups. Missing fields are explicitly unavailable; comparisons use saved field values.

The view identifies configuration, population, filter, and dataset differences. Different datasets require confirmation that original IDs identify the same records. Changing either selected snapshot or group clears that confirmation.

### Reading snapshot changes

Both results modes show retained, added, and removed included original IDs, with saved summary values and numerical differences where definitions, units, and configuration remain comparable. Membership percentages use the union of the two historical memberships.

Historical counts can include records no longer loaded. Selection uses only currently loaded, included originals and is disabled when none are selectable. Expand **Record selection availability** to compare historical and selectable counts.

Summaries with a value in either snapshot remain visible, including zeros and values without a comparable numerical difference. Measures unavailable in both snapshots appear under **Unavailable summaries (N)**. Expand it for coverage and limitations. Membership CSV, **Summary changes CSV**, snapshot JSON, and displayed-results JSON retain the complete historical evidence, including rows beyond the displayed page and folded summaries.

The example uses the same illustrative dataset as the growth charts. Between **Initial review** and **Follow-up review**, cohort A changes from six members to seven: four are retained, three are added, and two are removed. All 12 original records remain loaded and included. Added and removed describe cohort membership changes. The union of the historical memberships has nine records.

![Saved-snapshot comparison in Visualizations mode, with bars showing 4 retained, 3 added and 2 removed original records for Example cohort A between Initial review and Follow-up review.](images/analytical-groups/analytical-groups-snapshot-comparisons-visualizations.jpg)

Switching to Tables shows the same counts and denominator, with shares of 44.44%, 33.33%, and 22.22%. All historical members in this example remain selectable. Summary changes continue below the membership results in either mode.

![The same saved-snapshot comparison in Tables mode, showing retained, added and removed counts of 4, 3 and 2, a denominator of 9, shares of 44.44%, 33.33% and 22.22%, and Select records actions.](images/analytical-groups/analytical-groups-snapshot-comparisons-tables.jpg)

### Managing saved snapshots

Expand **Saved snapshots (N)** to search by name, snapshot ID, capture date, or group name. Entries are newest first, with eight per page. Each entry shows its UTC capture time, group count, distinct captured-record count, and individual JSON size. The meter shows the history's uncompressed storage use in this session.

In the example below, each snapshot contains two groups. Initial review captures 12 distinct records; Follow-up review captures 10 across its overlapping groups. All 12 originals remain loaded.

![Expanded snapshot library showing Initial review and Follow-up review, search, UTC capture dates, two groups per snapshot, captured-record counts of 12 and 10, JSON sizes, storage usage, and Rename, Delete and JSON actions.](images/analytical-groups/analytical-groups-snapshot-library.jpg)

- **Rename** changes the name while keeping the ID, capture time, and saved evidence.
- **JSON** downloads any saved snapshot, including one not selected for comparison. **Before/After snapshot JSON** downloads a chosen snapshot; **Import snapshot JSON** restores an individual snapshot file.
- **Delete** removes an entry from the session. **Undo deletion** restores the most recent deletion until the next deletion or a session reload.

Save the MicrobeTrace session to retain renames and deletions. The temporary Undo history is not saved.

Deleting a selected snapshot leaves its comparison choice explicitly unavailable. Another snapshot is not selected automatically. Undo restores the same identity and comparison. If storage or an imported ID conflict prevents Undo, **Deleted snapshot JSON** still downloads the deleted evidence before a reload.

The example below shows Initial review deleted. The library is collapsed so the unavailable Before choice and the unchanged After choice are visible.

![After deleting Initial review, the Undo deletion and Deleted snapshot JSON controls remain visible above Saved snapshots (1). Before snapshot and Before group are explicitly unavailable, while Follow-up review remains selected for After.](images/analytical-groups/analytical-groups-snapshot-delete-undo.jpg)

New history is limited to **100 snapshots or 100 MiB per session**, in addition to the per-snapshot limit. Export and delete entries to make room. Existing histories above the limits are preserved and can be downloaded, renamed, and deleted. They are never pruned automatically. Renaming can reduce an oversized history but cannot increase its storage further.

## Saving a session and exporting results

Use **File > Save** to retain applied analytical settings, cohorts, baselines, comparisons, presentation preferences, snapshots, and boundary styling. Live summaries are recomputed when the session reopens.

Configuration and cohort drafts remain available while working, including after closing the pane. Session saves contain applied settings and saved definitions. Apply or save edits you want to retain before reloading or replacing a session.

Download controls are provided beside the results:

- **Table CSV** downloads the complete table, including rows beyond the current page.
- **Plot SVG** downloads the displayed chart page, or the full date range, with its context and displayed range.
- **Download displayed results (JSON)** includes the current group-overview page, inspected summary, complete detailed tables, and analytical context. Historical comparisons also include their saved evidence.
- **Group, comparison, or all-group exports** include summaries and memberships with scope, configuration, units, coverage, and limitations. Comparison exports include groups beyond the visible page.
- **Cohort definitions (JSON)** retains original member IDs and saved date criteria for reuse.

Larger exports show progress and **Cancel export**. The export uses the scope captured when it starts. Applying analytical changes, replacing the session, or closing the workspace interrupts an unfinished export; partial files are not downloaded.

### Saving a baseline for newly observed records

Configure **Growth and surveillance**, then select **Capture baseline** to save all loaded original IDs, regardless of filters or selection. Select the baseline and **Apply to all views**. A later comparison identifies IDs absent from that baseline, including records with older collection dates.

Baseline JSON can transfer the ID snapshot between datasets when the IDs identify the same records. These baselines are separate from the analytical snapshots described above.

## Related pages

- [Loading Files](https://github.com/CDCgov/MicrobeTrace/wiki/Loading-Files)
- [2D Network View](https://github.com/CDCgov/MicrobeTrace/wiki/2D-Network-View)
- [Table View](https://github.com/CDCgov/MicrobeTrace/wiki/Table-View)
- [Saving a session](https://github.com/CDCgov/MicrobeTrace/wiki/Saving-a-session)
