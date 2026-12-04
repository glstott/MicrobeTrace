# Investigation snapshots

Open **Reproducibility Report** beside **Help** in the top navigation and choose **Download bundle (.zip)** to save everything together. No individual feature selections are needed. **File → Save** uses the same complete snapshot. The panel shows the exported-image count; expand **What’s included?** for details about saved content and historical image records.

Choose **Download report PDF** in the same panel for a paginated, readable copy with exported images and captions, saved numerical findings, all eight state categories, and audit references. The PDF is generated from one captured snapshot after pending image exports finish. Detailed settings and memberships appear in a linked audit appendix, with repeating table headers and page numbers; SVG images are rendered for PDF while original files remain unchanged. Downloading does not rerun calculations. Use the investigation bundle to retain the reopenable session, original image files, exact supporting data, and machine-readable manifest.

The PDF uses the HTML report's color theme, including its dark banner, count cards, green completed results, amber stale results and unlinked notes, gray not-run results, and shaded notes and warnings. Its tagged **Sections** index links to every HTML section and the audit appendix, with page numbers. Use heading bookmarks or **Return to section index** at the end to navigate back. Numbered appendix references and return links identify their figure or supporting record. Repeated footer links are omitted so they cannot disrupt the reading order. Expandable HTML details appear in full in the PDF appendix; original files remain available in the investigation bundle.

The workspace starts with its optional controls hidden. Expand **Optional tools** to add report context, review exported images, edit cohorts, relationship layers or notes, or run or change calculations. Everything retained in the investigation is included when saving.

Under **Optional tools → Report title and summary**, optionally name the report and describe the investigation question, key findings, and limitations. The title appears in the HTML and PDF headings and document titles. The summary appears before the images and findings, with a **Summary** section link and paragraph breaks preserved. Both fields are plain text and are included in the complete session, manifest, bundle, and local link, covered by the snapshot checksum. Editing them does not change calculations, their status, or historical figure records. Clear the fields to return to the default report heading and omit the summary. Older sessions start with both fields empty.

The status summary shows completed results, stale results, linked notes, and unlinked notes before opening any tools. Expand **Why results are stale** for the recorded changes, such as scope, cohort membership, visible inputs, enabled layers, analytical parameters, sequences, or the base tree. These notices do not prevent saving; previous outputs and unlinked notes remain included.

## Files and investigation records

- **Investigation bundle (.zip)** is the default save format. It contains the complete session, `investigation-manifest.json`, `investigation-record.html`, and any exported images in `figures/`, all from the same capture. Drop this ZIP back into MicrobeTrace to resume the saved investigation. Choose **Include cluster CSV files** to add cluster exports alongside the complete investigation.
- **Session (.microbetrace)** saves the complete investigation and its embedded manifest in one file. The readable HTML record is included in the investigation bundle. Cluster CSV files are offered only with bundles.
- **Style (.style)** saves styling and view settings for reuse with other data.
- A **Local link** uses the same snapshot format but works only in the browser and site where it was saved. Clearing browser storage removes it.

Saving displays preparation and bundle progress and prevents duplicate submissions while it works. If preparation fails, the same Save dialog keeps the filename and explains the problem so you can retry. A **Download prepared** notice means the file was handed to the browser; the browser controls where it is saved. The notice disappears after five seconds, or you can close it immediately with its dismiss button.

The manifest identifies the snapshot, capture time, MicrobeTrace version/build, settings, source-content checksums, network counts, and calculation provenance. Source checksums cover canonical saved content, including the binary encoding of spreadsheet inputs. They are explicitly labelled with that representation.

Open `investigation-record.html` in a browser to read the audit report. It presents network counts, threshold and filter rules, layout and grouping, cohorts, relationship layers, notes, and calculation status in summaries and tables. Expand individual sections for exact memberships, saved display settings, calculation parameters, and checksums. Dates are labelled in UTC. The HTML works offline and includes a print layout; the manifest remains the detailed machine-readable record. To resume the analysis, reopen the accompanying `.microbetrace` session or its complete ZIP rather than the HTML or manifest alone.

**Saved numerical findings** presents completed network statistics and threshold-analysis results alongside the exported images. Statistics include components, clusters, singletons, density, degree, and path metrics when recorded, with sampled path metrics marked approximate. Threshold findings show the recorded sweep range and recommendation; expand **All saved threshold results** for every stored point. Each result identifies its scope when run, input counts, completion time, run ID, and status at snapshot capture, including explanations for stale results. Decimal values use six significant figures for readability; exact outputs remain in the session.

Figure supporting records show their own numerical findings and status **at image export**, separately from the snapshot's current results. A later rerun cannot supply values for an earlier figure. Reports use only the completed outputs retained in the captured snapshot; saving never runs these analyses. Older or incomplete results show **Not recorded** or an explanation instead of inferred values or recommendations. The saved-session format and existing manifest checks remain unchanged.

Opening a snapshot validates its version, integrity, and required references before replacing the current investigation. Its manifest must agree with its settings and results. Legacy sessions remain supported; historical provenance unavailable in those files is labelled **not recorded**.

New saves use schema 5. Their state checksum covers the session and all manifest metadata, including software identity, capture time, counts, source summaries, calculation output summaries, annotation target resolution, exported images, and their retained supporting records. Reports include actual Bootstrap replicate counts, batch seeds and early stopping, and network-statistics approximation details when recorded. Schema-1 through schema-4 files remain readable using their original validation rules; resaving upgrades them to schema 5. Older checksums cannot retroactively verify historical metadata that they did not cover.

Tree pan/zoom, Heatmap axis ranges and Alignment scroll positions are saved alongside existing network, map, table and statistics view settings. A rejected or report-only older ZIP displays an explanation and leaves the open investigation intact.

## Exported visualizations

Export a PNG, JPEG, or SVG image using a view's existing export controls, **Export Dashboard**, or the key-table image export. The exact downloaded image is automatically retained for the investigation. This covers the 2D network, Map, Bubble, Phylogenetic Tree, Heatmap, Alignment View, Gantt Chart, Sankey, and Epi Curve image exports. Save the investigation bundle afterward to include the images in the report.

The HTML record presents an **Exported visualizations** gallery with embedded images, source view, original filename, UTC export time, and dimensions. It works offline without the other bundle files. Expand an image's audit details for the recorded settings, filters, loaded/visible membership, selected cohorts, enabled layers, saved calculation IDs, software identity, and image/input checksums. The original image bytes are also available in the bundle's `figures/` directory under stable IDs, so identical filenames do not overwrite one another.

Images preserve the view as it appeared when exported. Later edits or calculations do not regenerate or replace them. The report distinguishes their export times from the snapshot capture time. Session files and local links retain the images too, so reopening and saving another bundle preserves the gallery. Older sessions start with an empty gallery; images downloaded before this capability cannot be recovered automatically. Pending image exports finish before a snapshot is captured, and late exports from a replaced investigation do not attach to the new investigation.

Dashboard image export waits for the visible view to settle, including loading fades and camera changes, and retains the network and mixed-source color keys. If a view cannot finish preparing, the export explains that it needs to be shown and allowed to finish before retrying. Review previously retained dashboard images for missing nodes, labels or key colors; export a replacement and remove the defective figure from future reports. Saving does not alter historical image files.

If data, filters, settings, the view, or calculation records change while an image is being captured, the export stops with a retry message. It does not download or retain that image. Wait for updates to finish, then export again; your edits, completed results, earlier images and chosen filename are preserved. Once all image content has been captured, later edits can continue while encoding finishes: the captured image keeps its original supporting record. Saves wait until the image export succeeds or stops.

Open **Reproducibility Report → Optional tools → Review exported images** to see thumbnails, filenames, source views, dimensions, and UTC export times. Use **Move up** and **Move down** to set the order in the HTML report, or **Remove** to discard an accidental export from future saves. Every retained image is still included automatically. Removing an image also removes its supporting archive when no other retained image uses that archive. The current analytical data and completed results remain available. Save again to preserve the revised image list and order in a bundle, session file, or local link.

Use the optional **Title** and the **Caption and accessible description — required for reports** field to explain each figure’s purpose, essential relationships or patterns, relevant legend meanings, and limitations. Text is recorded as you type; save the investigation afterward to preserve it in the session, manifest, and HTML report. The report uses the title as the image heading and shows the caption below the image, preserving paragraph breaks. Empty titles fall back to the source view name, including images from older files. Titles and captions are plain text. Editing them preserves the original image bytes, export time, checksums, supporting data, and completed calculation records; the snapshot checksum includes the new report text.

Each new figure also links to a retained copy of the loaded analytical data and original source-file contents, cohort memberships, relationship layers, scope choices, and saved calculation records present when the export started. These records include the calculations' original input rows, parameters, software details, timestamps, and completed outputs, including results already marked stale at export. Later data edits, removed nodes or cohorts, and successful replacement runs leave these copies intact. All saved calculations referenced at export are retained, including indirect dependencies of the view.

In the HTML gallery, choose **Supporting data and calculation records preserved** to inspect the original run IDs, scopes, counts, parameters, cohort memberships, and checksums. Exact data and outputs remain available offline in the session and in `figure-evidence/<checksum>.json` inside the bundle. Figures with identical supporting records share one copy. The manifest contains compact summaries of these archives. Opening validates historical references against their retained data and verifies their checksums before replacing the current investigation; it does not rerun the archived calculations. Images from older files say **Historical analytical records: not recorded for this image** and are never retroactively attached to current results.

## Cohorts, layers, and notes

To create a cohort using rules, open **View → Table**, choose **Nodes**, and apply the column filters. Choose **Save filtered rows as cohort** below the table's toolbar; the button shows the matching-node count. Review the count, enter a name, and choose **Create cohort**. All matching rows across every page are included, with the current network filters applied too. A just-typed filter is applied before membership is captured. Empty matches show an explanation and cannot create a cohort. The existing row selection is preserved.

Alternatively, use **Create from selection** under **Reproducibility Report → Optional tools → Edit cohorts**. Both methods save exact node membership, which remains fixed when table or network filters change. Membership changes only through **Replace from selection**.

Under **Optional tools → Run or change calculations**, set an operation's scope to **Cohort**, then choose its named cohort and select **Run**. Repeat with another cohort, then expand **Compare saved cohort results** below that operation to compare the saved values side by side. Each operation has its own cohort choice, including cohorts whose members are hidden. Changing that choice does not change ordinary node selection or invalidate another cohort's result.

The latest successful independent result for each operation/cohort is retained with its exact inputs, parameters, completion time and outputs. A successful rerun replaces only that cohort's previous result; failed or cancelled runs preserve it. Editing a cohort's membership, relevant inputs or analytical settings marks affected saved results stale. Deleted cohorts retain their historical results and recorded names. Sessions and local links reopen these records without recalculating; bundle HTML and PDF reports include the comparisons and audit records. Overlapping cohorts are allowed and should not be interpreted as independent statistical samples.

To calculate the union of several cohorts, choose **Selected cohorts combined** for the operation. Use **Cohorts for calculations** to search by name and choose the union's cohorts; this selection stays in sync with **Edit cohorts**. Each option shows its member count, and the summary gives the combined unique-node count, including hidden members. Overlapping members count once. Clearing this picker leaves the combined choice empty with an explanation, while named cohort choices remain available. Choosing a scope or cohort does not start a calculation.

Cohort names and note text are edited as drafts until a valid change is committed. Empty edits show an inline explanation and retain the previous valid value for saves, including local links. Loading another investigation discards these editing drafts.

Layers represent the existing relationship sources. Their names, enabled state, order, color, and opacity are saved. Disabling a source preserves its underlying data. Mixed-origin edges remain available through other enabled sources and count once in analyses. Explicit layer styles override view styling.

Under **Edit notes**, choose Investigation or find nodes, edges, and cohorts in the searchable target picker. Names and IDs distinguish targets with identical names; edges show their endpoint names. Hidden items remain available. **Use selected nodes** copies the current node selection; **Use selected edges** copies selected relationships from the 2D Cytoscape or Waterfall view when available. These shortcuts do not change the selection or follow later selection/filter changes.

Choose one or more targets and enter the note text. Saving several targets creates a separate note for each, with its own stable ID and timestamps. All chosen targets must still exist when saving; otherwise no notes from that action are added and the text remains available for correction. Changing the target type clears the chosen targets. Loading another investigation clears the new-note draft.

Saved notes retain stable node, edge, or cohort IDs, so renaming does not retarget them. Notes attached to the investigation or an existing node, edge, or cohort count as linked notes, including notes on hidden items. Notes whose targets disappear remain available with an **Unlinked note** label. Both counts appear in the status summary. Notes are plain text and are escaped in the HTML record.

Click either note count in the status summary to open **Edit notes** showing that group. The shortcut clears any previous search and focuses **Search notes**. Use **Show notes** to switch between all, linked, and unlinked notes, and search by note text, target names, or IDs, including relationship endpoints and hidden targets. Search ignores capitalization and leading/trailing spaces. **Clear filters** returns to the full list. These controls only filter the displayed notes; every note is included when saving. Opening another investigation resets the note filters.

## Calculation scope and results

Each analytical operation has its own saved scope:

| Scope | Inputs |
| --- | --- |
| Full | All loaded nodes, ignoring display filters; enabled sources and applicable analysis settings remain in effect. |
| Visible | The current filtered graph at calculation start. |
| Cohort | The union of checked cohort members, ignoring display filters; enabled sources and applicable analysis settings remain in effect. |

Network statistics default to visible scope. Other operations retain full-population defaults. Sequence operations exclude nodes without sequences. Threshold analysis uses its sweep range. Distance matrices and tree inference require the complete applicable distances; display threshold pruning does not substitute for missing matrix entries. Bootstrap requires an eligible base tree matching the scoped taxa.

MST and nearest-neighbor calculations use the scoped population's eligible weighted candidate edges before threshold and previous nearest-neighbor pruning. This prevents the nearest-neighbor toggle from removing the inputs needed to calculate its own result. Distance matrices and tree inference likewise use the applicable complete distances between scoped nodes. Enabled source layers remain in effect.

For visible scope, restoring threshold/nearest-neighbor candidates never bypasses an explicit shared link rule. The same case-insensitive text, list, numeric, and canonical-source matching is used by display filters and calculations. Threshold sweeps likewise retain their sweep candidates while honoring explicit visible link rules. Full and cohort scopes continue to ignore display filters.

The panel previews input counts. Calculations run on isolated copies; outputs are applied by stable IDs after input and investigation checks. Failed, skipped, or superseded runs preserve earlier completed results and unrelated loaded data. Browser guardrails continue to apply.

Detailed input previews are prepared when the calculation controls are expanded and refreshed when relevant inputs change. The panel does not repeatedly resolve every analysis while idle. Its status summary continues to respond to input, selection, and calculation changes while tools are collapsed.

A skipped calculation displays its reason, such as a browser input limit, and explains when the previous completed result was retained. Cancelled and failed runs are reported separately from completed work. Reusing an eligible saved tree or distance matrix is identified as reuse. These runtime outcomes do not replace completed calculation provenance in the saved investigation.

Completed runs retain exact input rows, parameters, software identity, checksums, timestamps, and outputs. Approximation sampling and bootstrap batch seeds are retained with their outputs. Later input changes mark results stale. Restoring a snapshot preserves its saved outputs, including stale results; use **Run** to refresh them explicitly.

New runs also retain categorized input fingerprints after applying their output, so a calculation does not identify its own changes as a later edit. Stale explanations are included in the saved session, manifest, and readable record. Older results show **Exact change details were not recorded** when their saved inputs cannot reliably identify the change. Returning inputs to their previous values retains the stale status until an explicit rerun.

Snapshots do not provide a chronological action history or guarantee identical reruns across software versions. In development builds the software identity reports `development`; production builds use the generated version/commit metadata.

## Regression coverage

Focused unit coverage exercises round trips, binary inputs, legacy migration, manifest consistency, scope resolution, mixed-origin layers, missing references, orphan notes, calculation isolation, stable-ID result merges, and late-result rejection. Existing filtering, threshold, statistics, and renderer tests cover shared behavior. The investigation Cypress round-trip spec covers the combined UI and saved-file workflow; run it only when Cypress testing is requested.

An [opt-in large-report benchmark](../performance/investigation-report-performance.md) measures bundle saving, reopening, browser-local links, observed JavaScript heap and storage-failure recovery with deterministic large PNGs. It is excluded from normal regressions and records actual byte sizes and retained-result checks alongside timings.

The image-export journey specs also verify portable report contents using shared investigation-export assertions. They capture analytical inputs before Export, compare the actual downloaded bytes and SHA-256 against the retained image and bundled file, check exact historical data/source contents/cohorts/layers/calculation outputs, inspect the manifest and embedded offline HTML image, and reopen the bundle without replacing completed calculations. Assertions log compact comparison results rather than full image payloads.

| Export source | Report-specific coverage |
| --- | --- |
| Network and Heatmap | Existing combined PNG/SVG gallery, historical-record and round-trip cases |
| Map | PNG |
| Phylogenetic Tree | PNG/SVG/JPEG for imported trees; PNG/SVG for three computed-tree input profiles |
| Bubble | PNG and collapsed vector SVG |
| Alignment View | PNG/SVG alongside the existing sequence/data exports |
| Gantt Chart | PNG/SVG/JPEG |
| Sankey | PNG/SVG after advanced scaling and dialog cancellation |
| Epi Curve | PNG/SVG and scaled PNG |
| Dashboard | PNG after layout, splitter and styling changes |
| Key tables | PNG/SVG including node colors, link colors, node shapes and group colors |

## Accessible report authoring (English-language release)

Accessible HTML and PDF reports need a caption for every retained image. A blank caption, whitespace, filename, or view name alone triggers an export warning after pending image exports finish. The user must choose Export anyway, Review images, or Cancel. The software checks text presence; the author must still assess whether each description conveys the important information to someone who cannot see the image.

For each image, expand **View image at full size**, inspect its text and legend, and confirm the review checkbox. Check normal-text contrast of at least 4.5:1, important labels/selections/units, and whether essential meanings are available without color. This records an author review, not a compliance certification. It is tied to the exact original image, title, caption and caption language; changes invalidate it. Review records are included in the session and manifest under schema version 5 and covered by snapshot integrity checks. Legacy images open without review records and receive the same warning when exporting a report.

In the warning dialog, choose **Review images** to open Optional tools and focus the first affected caption or review checkbox with its error attached. Choose **Export anyway** to download a report with its acknowledgement and outstanding checks recorded, or **Cancel** to return without downloading. The investigation and Save filename are retained. A new export requires a new response while checks remain unfinished, including after reopening an acknowledged bundle. Standalone sessions and local links remain available without this report warning. A requested report bundle never silently removes its images or report. Investigations without retained images need no image review.

For older images with faint labels, choose **Download original** to retain a separate audit copy, remove the image from this report, then export a readable replacement from its view. Neither image review nor report generation changes historical pixels or recomputes old analyses.

Reports number their figures and include **readable data and key** tables beside them. These use each image's captured inputs: node labels, selections, relationship endpoints, complete source memberships and analytical settings. New exports also retain available view labels/tables and exact displayed heatmap matrices. Shared-filter context can differ from an individual pane's population, camera or filters; the caption must describe view-specific meanings and limitations. Missing historical attributes are labelled **Not recorded**, never filled from the current investigation. This visible text complements image colors and the author-written description.

Cohort, note-target, and table-column pickers use native checkboxes. Use Tab to reach the picker button, then Enter or Space to open it. Search by name or ID, Tab to checkboxes, and use Space to change selections. **Previous page** and **Next page** show up to 50 matches per page. Filtering and changing pages retain selections. Choose **Done** or press Escape to close the picker and return to its button. The Reproducibility Report panel remains nonmodal so linked views can still be used.

Calculation scope controls and Run buttons refer to their eligible-input previews. Only calculation outcomes and errors are announced; the fourteen previews are not live announcements. Image and layer moves, item deletions, and caption review retain a useful keyboard focus position. A download notice does not take focus and stays available while its dismissal button has focus.

HTML reports contain native headings, named tables, keyboard-focusable table scrolling regions, figure captions, and separately named original-image downloads. PDF reports use PDFKit 0.20.2 to generate tagged PDF 1.7 with English language metadata, embedded fonts, heading bookmarks, scoped table headers, tagged links, figures described by their captions, and an audit appendix. A generation error offers session saving; it never downloads an untagged replacement. Reports remain usable offline and do not rerun analyses.

New image captures preserve table column and row headers, flatten multi-level headings into complete paths, repeat merged values with an explanation, and omit interactive filter rows. Headerless tables retain their first data row. Old captured network metrics receive an accessible presentation equivalent without rewriting the archived image or supporting record.

The optional summary, caption and note language declarations are validated language tags, retained in schema 5 and covered by the existing integrity checks. HTML `lang` attributes and PDF structure-element language metadata identify these passages. Report interface text/headings remain English. Changing a caption language invalidates its author review; no text is translated or normalized.

Before each PDF or HTML-bundle export with outstanding image checks, an accessible modal offers Export anyway, Review images, and Cancel. Export anyway acknowledges only the exact captured snapshot. Its image/description/review state, acknowledgement time and fixed reason are covered by the state checksum, and the report lists the outstanding checks with an Accessibility review incomplete notice. The live investigation remains unchanged; saved acknowledgements never suppress the next warning. Invalid snapshots, unsupported PDF glyphs and generation failures cannot be overridden. Standalone session and local saves remain available without image-readiness checks.

Undo retains the ten latest cohort/note/image removals and cohort-membership replacements for the current in-memory investigation, outside serialized scientific state. Image recovery restores the original evidence reference. Cohort recovery rejects missing members. This is short-term recovery, not a chronological action log or durable backup. Download notices likewise have a runtime recent-message list in Optional tools; Table retains its latest cohort-creation outcome.

Download with description packages an unchanged original image together with offline HTML/text descriptions, its compact image record and historical supporting record when present. It requires a reviewed caption, retains image bytes/checksums, and does not replace the complete reopenable investigation bundle. Original-image downloads stay unchanged.

ZIP image files retain the name chosen in the image export dialog, including the extension, spaces, case and Unicode. Each image has its own `figures/<stable image ID>/<chosen filename>` folder so repeated filenames cannot overwrite one another. The manifest and report use the same paths. Unsafe names in older imported sessions are reduced to safe basenames for ZIP extraction; original filename metadata and image bytes remain intact. Previously saved ID-named image paths still load with their original integrity checks.

Reproducibility Report, Aggregate, and Crosstab PDFs check font coverage before downloading. Bundled symbol and CJK fallback fonts preserve identifiers and symbols that Roboto cannot display. Any remaining unsupported characters produce an explanation identifying their Unicode code points; save the HTML bundle or standalone session to retain the exact text. Wide Crosstab PDFs split columns into ordered panels with repeated row identifiers and keep displayed counts, proportions, zeroes, and totals.

View export actions are keyboard buttons: use Tab, then Enter or Space to open the export dialog. Closing or cancelling returns focus to the export action unless you moved into another linked view. Export dialogs have named close controls and format selectors. Image-capture failures show a dismissible alert and retain settings for retry. Network offers PNG, JPEG, and SVG; Map offers PNG and JPEG. WebP is not offered because report retention does not support it.

New network grouping labels use dark text on an opaque white backing, independently of group color or opacity. Review older retained images and export replacements for faint labels; saving or reopening never changes their original bytes. In image review, each thumbnail is associated with its saved caption and accessible description.

English-language reports are the release target. Automated accessibility and PDF/UA checks support review; they do not establish Section 508 compliance. Follow the [accessibility acceptance checklist](../testing/reproducibility-report-accessibility.md) for NVDA, PDF reading order, actual browser zoom, keyboard scrolling across supported browsers, and figure color/contrast review before release.
