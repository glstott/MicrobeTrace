# Reproducibility Report accessibility acceptance

Release target: English reports, Revised Section 508 / applicable WCAG 2.0 A and AA requirements. Automated checks are evidence, not a Section 508 certification. Do not release with confirmed applicable failures or without recording the manual results below.

## Current repair verification — 13 November 2026

The [repair record](../../output/accessibility/hhs-remediation-20261113/verification.html) maps all 11 confirmed failure groups and eight design/coverage concerns to their changes and evidence. It records 155 combined unit checks plus 21 renderer checks passing, 16 settled WCAG 2.0 A/AA browser/output states without automated violations, actual Chrome 200% zoom, and native keyboard table scrolling in Chrome 157 and Edge 156. The first combined audit caught a processing fade; its raw observation is retained and the settled rerun is identified explicitly.

Actual 76-page standard, 77-page acknowledged, and one-page Crosstab PDFs each passed all 106 veraPDF PDF/UA-1 rules. Separate inspection verified table scopes, English document/foreign-passage language, monotonic logical page order, destinations, and unchanged original image checksums. Two bundles matched their session, manifest and HTML identifiers; native File → Add Data reopening preserved completed outputs and completion times. Human NVDA/PAC/Acrobat acceptance and author review remain pending. The acknowledged sample deliberately contains an unfinished image and is not claimed to be Section 508 compliant.

Users may export a report with missing descriptions or unfinished image review after responding to **Accessibility warning**. **Export anyway** records the acknowledgement in that captured artifact, **Review images** focuses the affected caption or review control, and **Cancel** preserves the investigation/filename without downloading. Each affected PDF or bundle export asks again, including after reopening a previously acknowledged file. Standalone sessions and local links remain available without this report warning; invalid data and failed PDF generation cannot use it as a bypass.

Cypress regression cases were updated but **Cypress was not run** for this repair. The dated findings and validation reports below are retained as historical evidence, rather than overwritten with current claims. The [published user guide](https://github.com/CDCgov/MicrobeTrace/wiki/Reproducibility-Report) and current screenshots were synchronized in wiki commit `6470b2a2309114c75e683a712ed8ba4346abd0cb`.

## Repeatable checks

- Unit checks: caption readiness and stable IDs, legacy opening, caption integrity/tampering, plain-text escaping, unchanged figure bytes/evidence/results, semantic HTML, PDF structure/annotations/fonts, picker pagination and focus, table cohorts, save/download behavior.
- Focused Cypress: `investigation-accessibility`, `investigation-authoring`, `investigation-correctness`, `investigation-exported-images`, `investigation-pdf`, `investigation-session-roundtrip`, `investigation-table-cohorts`, and `session-save-notice` under `cypress/e2e/view-state/`. Also exercise Table column/filter controls and representative network, chart, map, table, and dashboard image exports. Follow root `AGENTS.md` for browser preflight, stale-process cleanup, retained evidence, and isolated reruns.
- Validate the actual downloaded PDF using a current veraPDF installation: `verapdf.bat -f ua1 --format json generated-report.pdf`. Retain its output. Inspect language, title-display preference, embedded fonts/ToUnicode maps, structure tree, table header scope, linked annotations/parent tree, destinations/bookmarks, and extracted literal identifiers/checksums/Unicode text. A `/Marked true` flag alone is insufficient.
- Render representative PDF pages, including multipage tables and the final appendix. Confirm no clipped cells, missing rows, misplaced links, or unreadable content. Repeated visual headers must not create duplicate logical header rows.

Evidence for the 12 November 2026 remediation is under `output/accessibility/508-implementation-20261112/`. Keep the earlier `reproducibility-report-20261110` baseline separate. The [verification summary](../../output/accessibility/508-implementation-20261112/verification-summary.html) records 178 passing unit checks, 53 passing Chrome cases across 16 specs, and 11 passing Edge accessibility cases. One dashboard splitter-drag assertion passed on retry; no final failures remain. The actual generated PDF passed all 106 veraPDF PDF/UA-1 rules (238,936 checks). These automated results do not complete the manual release gate.

## Follow-up findings: 12 November 2026

The [follow-up audit](../../output/accessibility/508-followup-20261112/audit-summary.html) confirms additional gaps. Release remains blocked by applicable failures and the manual gate below, despite the passing report-generator checks.

| Priority | Scope | Confirmed gap |
| --- | --- | --- |
| High | Exported figures in HTML/PDF and bundles | The default pale grouping color is also used for group-label text. The synthetic `North` label has approximately 1.26:1 contrast at 50% opacity on white. Fix label styling for future exports and review retained figures without silently changing their bytes. |
| High | View-to-report image export | View export icons use action anchors that cannot receive keyboard focus and do not expose button semantics. The 2D control was reproduced; other view templates share this pattern. |
| High | Shared export dialogs | Network, Dashboard, and Aggregate export dialogs retain unnamed close buttons and enabled Export actions at approximately 3.97:1. Dashboard also has an unnamed format selector. Audit the actual rendered popup rather than an empty `appendTo="body"` wrapper. |
| Medium | Report image review | Thumbnails still use a view/filename alternative with no association to the saved meaningful caption. The HTML/PDF outputs already associate their captions. |
| Aggregate tagging remediated; Crosstab remains | Direct view PDFs | The original Aggregate sample failed six PDF/UA-1 rules. New Aggregate exports use the shared tagged renderer, with the font-coverage limitation documented in the later recheck below. A fresh Crosstab export still lacks tags/language/title metadata and fails six PDF/UA-1 rules. |

The follow-up generated an actual 62-page report containing PNG, JPEG, and SVG figures: all 106 PDF/UA-1 rules passed (323,859 checks). Matching HTML had no automated WCAG 2.0 A/AA markup violations; all three images decoded with their descriptions. Session/manifest captions, original image bytes, supporting records, and completed calculations were preserved. These checks cannot establish descriptive adequacy or detect contrast inside images. A 320px viewport was inspected, but actual 200% browser zoom was not performed.

A related functional/feedback defect was also reproduced: WebP is offered by view exports but rejected by report-image retention, producing neither a download nor a visible/announced explanation. It is recorded separately from established WCAG failures. Raw SVG originals also lack embedded title/description metadata; preserve accompanying descriptions when distributing original images separately.

No application source or Cypress tests were changed or run during this follow-up. Browser-local storage/clipboard and style round trips were not repeated; the earlier focused tests remain the evidence for those operations. The audit record distinguishes the report outputs from adjacent legacy view exporters.

## Aggregate PDF remediation: 12 November 2026

Aggregate PDF export now uses the same lazy-loaded tagged PDFKit renderer as Reproducibility Report. It writes English document language, a descriptive title and title-display preference, embedded fonts, heading bookmarks, logical tables, column and row header scopes, and document-structure tab order. A table stays logically continuous across pages; repeated visual headers, the decorative logo, and page numbers are artifacts. Displayed table order, counts, percentage formatting, and literal identifiers are preserved without recalculating the analysis. Renderer failures show an alert and keep the current settings available for retry.

The [Aggregate PDF validation record](../../output/accessibility/aggregate-pdf-20261112/verification.html) includes actual one-page and seven-page Aggregate downloads, plus a 21-page Reproducibility Report regression export. Each passed all 106 veraPDF PDF/UA-1 rules. The multipage export preserves three ordered tables, 163 data rows, accented/Greek text, a long identifier, and plain-text markup. Ten unit checks passed, including the shared report-PDF regressions and failure/duplicate-submission handling. Browser checks confirmed unchanged table data and a recoverable export failure with no fallback download.

The existing Aggregate Cypress export spec now also asserts PDF title, language, structure, and column-header tags. **Cypress has not been run for this remediation.** Manual PAC/Acrobat and screen-reader acceptance remain pending; machine validation does not establish full Section 508 compliance. Other follow-up findings and the Crosstab exporter remain outside this Aggregate-only change.

## Post-Aggregate recheck: 12 November 2026

The [current recheck record](../../output/accessibility/508-recheck-20261112/audit-summary.html) confirms a new **high-priority shared PDF font-coverage defect**. Both Reproducibility Report and Aggregate PDFs replace unsupported identifier characters and the check mark `✓` with missing glyphs and U+0000 in extracted text. The two distinct test identifiers `case-病例-01` and `case-患者-01` become indistinguishable in the PDF. The matching HTML and saved session preserve the exact text. English document language does not make it acceptable to discard characters in identifiers or symbols used in otherwise English text.

The actual report identifier case fails two PDF/UA-1 rules (invalid zero Unicode mapping and `.notdef` glyph use). The Aggregate identifier case fails three rules, including glyph-width consistency. The ordinary seven-page Aggregate control still passes all 106 rules: the tagging and language remediation remains intact, while font fallback and text preflight require a separate fix. Add suitable bundled fallback fonts and block export with a clear explanation for any remaining unsupported characters; do not silently substitute or normalize analytical identifiers. Add actual-PDF extraction and validation cases covering these inputs.

A fresh direct Crosstab PDF now confirms the previously source-only concern: no document structure tree, language, or title metadata; six failed PDF/UA-1 rules. Keyboard access to the 2D export icon, the settled Network Image dialog's unnamed close button and 3.97:1 Export action, the 1.26:1 grouping-label style, and the image-review thumbnail's missing caption association were also reconfirmed. Matching HTML had no automated WCAG 2.0 A/AA markup violations, which does not validate text in a separate PDF or within its embedded images.

This recheck changed no application source and ran no Cypress or unit suites. It used synthetic browser exports, exact text comparison, font inspection, veraPDF, and representative rendered-page review. Manual NVDA/PAC/Acrobat checks, actual 200% browser zoom, and the other release-gate items below remain pending.

## Repair verification: 12 November 2026

The defects from the follow-up and post-Aggregate recheck above are repaired. See the [current repair verification](../../output/accessibility/508-fixes-20261112/verification.html) for retained logs, actual PDFs, rendered pages, and browser results. Earlier failing samples remain unchanged as baseline evidence.

- Shared PDF font coverage now preflights captured text, lazily loads bundled symbol/CJK fallbacks, and rejects remaining unsupported characters without a download or identifier substitution. Distinct CJK identifiers, the check mark, accented letters, and Greek text remain distinct in extraction and rendering. A browser check with mathematical alpha (`U+1D6FC`) confirmed an announced error, no PDF download, unchanged investigation state, and the standalone-session route. HTML and standalone files preserve that exact character.
- Crosstab now uses the shared tagged PDF renderer with English/title metadata and row/column header scopes. Wide columns become ordered panels, retaining row identifiers, displayed proportions/zeroes, and totals. Tables remain logically continuous across page breaks.
- Export actions across views are native, named buttons. Fifteen export dialogs have named close controls, labelled filename/format controls, a local accessible palette, narrow-width handling, and focus restoration. Six representative rendered dialogs (Network, Aggregate, Crosstab, Table, Dashboard, Map) have no automated WCAG 2.0 A/AA violations and restore focus after cancellation. The settled Network dialog also passes at 390px width. Axe reports its usual focus-sentinel item for manual review; this is not a recorded automated violation.
- New Sigma and Cytoscape grouping labels use opaque dark text on a white backing; hull appearance is retained. The canvas regression checks full, half, and zero hull opacity. A fresh PNG and its PDF figure were visually reviewed. Older image bytes are preserved, so their contrast still requires author review or a replacement export.
- Image-review thumbnails now refer to their full saved captions. Unsupported WebP choices were removed from Network/Map, and image-export failures are exposed through a nonmodal dismissible alert with settings retained for retry.

All **71 focused unit checks** pass; application TypeScript checking passes. Six actual downloaded PDFs each pass **all 106 veraPDF PDF/UA-1 rules**: Unicode report, Unicode Aggregate, count/proportion Crosstabs, a nine-page wide Crosstab, and a report with the new figure. Exact text, all 85 wide-table row identifiers across all three panels, column order, and totals were checked. Representative PDF pages were rendered and inspected.

The actual bundle's HTML passes automated WCAG 2.0 A/AA checks with details collapsed/expanded at 1280px and 390px, including offline image decoding and caption associations. Native keyboard scrolling moves a wide region from 0 to 40px. Axe cannot determine contrast for some partially clipped horizontal-table cells at narrow width; retain these as manual-review items. An adjacent preexisting narrow Network toolbar overlap can intercept a pointer click on Export at 390px; keyboard activation works. This remains a responsive-toolbar follow-up, outside the repaired dialog itself. No actual 200% browser-zoom claim is made.

**Cypress was not run for these repairs.** Updated regression selectors and Crosstab PDF structure assertions are ready for the next requested Cypress run. The manual release gate below remains pending; these repairs and machine results do not establish Section 508 compliance.

## HHS checklist repairs: 13 November 2026

The supplied HHS workbook's 65 Results and six Time-Based Media checkpoints were audited in `output/accessibility/hhs-checklist-20261113/`. The original workbook and failing example are unchanged. The subsequent repair evidence is under `output/accessibility/hhs-repairs-20261113/`.

See the [repair verification record](../../output/accessibility/hhs-repairs-20261113/verification.html). All 106 focused unit checks pass. Actual report, legacy/no-image, and wide-Crosstab PDFs pass veraPDF PDF/UA-1 with zero failed checks. The report has a tagged section index, no earlier-page jumps in logical text order, and no untagged or missing link destinations. Browser checks cover blocked review/focus, unchanged original downloads, captured heatmap values, bundle integrity and clean-page reopening without replacing completed calculations. Expanded/collapsed HTML and a narrow layout have no automated WCAG A/AA violations; narrow offscreen table cells remain an axe contrast review item, and their keyboard scrolling works. These results do not close the manual release gate.

- PDF section indexes now use `TOC`/`TOCI`. Repeated interactive footer links are removed; a single end-of-document return and heading bookmarks retain navigation. Actual-PDF tests traverse content references in tag order to detect earlier-page jumps. Table captions/headers stay with the start of their data, and figure headings stay with their images when space permits.
- Figures and appendix references have visible numbers and distinct return labels. PDF text explicitly identifies original files as bundle contents rather than offering inert download instructions.
- Figures have visible, tagged readable-data/key tables built from their own captured inputs. These include labels, selections, endpoints, complete mixed-source membership and analytical context. New exports also freeze available SVG labels, rendered view/legend tables and the public Plotly heatmap matrix. Missing historical attributes are labelled, never borrowed from current state. Source-membership counts can overlap; graph relationships are listed once by their captured IDs.
- Image export readiness now requires a recorded author review tied to the exact image checksum, title and caption. Title/caption edits invalidate it. The record is optional for legacy loading and standalone/local saving, persists under schema version 5, and participates in snapshot/manifest integrity. It is an author attestation, not a computed compliance flag or a Section 508 certification.
- Image review provides a keyboard-scrollable full-size preview and an original-byte download. An author can preserve a historical audit copy, remove a faint image from the publication report, and export a readable replacement. The software never silently changes historical pixels or falsely marks old images as reviewed. Review controls focus correctly from blocked exports and have associated errors.

These changes address software and authoring gaps. Actual reader reflow/zoom, keyboard operation/focus, screen-reader table/figure/link navigation, and description/contrast adequacy still require the manual acceptance record below. Do not turn that pending gate into a pass based on an author checkbox, unit tests, PDF tags, or veraPDF alone. English is still the report-language release target; foreign-language narrative needs per-passage language support before a broader language claim.

**No Cypress suite was run for these repairs.** The focused tests and shared synthetic-image helpers were updated for the explicit review workflow; run them only on request.

## Manual release gate

Record tester, date, software/browser/assistive-technology versions, result, and evidence for each item. These checks are **pending** until a tester records them; automated axe and veraPDF results do not substitute for them.

| Check | Procedure | Recorded result |
| --- | --- | --- |
| NVDA: panel | Start at the report toolbar button; open/close every tool; navigate labels, counts, caption errors, checkbox search/pages, scopes, previews, and named Run buttons. Confirm outcome/error announcements, nonmodal access to linked views, and focus after closing, deleting, and reordering. | Pending manual review |
| NVDA: offline HTML | Open the HTML from the ZIP without a network connection. Navigate landmarks/headings/section links, collapsed and expanded details, named tables and row/column headers, figure descriptions, and separately named download links. Confirm a sensible reading order. | Pending manual review |
| PAC/Acrobat: PDF | Inspect the downloaded PDF's tag/reading-order views, headings/bookmarks, figure alternatives and captions, table navigation across page breaks, section/page-reference/return/footer links, and annotation order. Include a long identifier, checksum, sequence, accented characters, and Greek letters. | Pending manual review |
| Actual 200% browser zoom | Set the browser's own zoom to 200%, rather than simulating it by resizing. Exercise the panel, picker, Save dialog, and offline HTML; confirm readable text, reachable actions, and two-dimensional scrolling only where necessary for tables/figures. | Actual Chrome 200% report/warning controls verified on 13 November; complete human/assistive-technology workflow review remains pending. |
| Supported-browser scrolling | In Chrome, Edge, and every other supported release browser, Tab to a wide HTML table's labelled region and scroll using keyboard arrows. Test expanded details and a narrow window. Record versions; the earlier Chrome scrolling warning was not a confirmed failure. | Automated native ArrowRight check passed in Chrome 157 and Edge 156 (scrollLeft 0 to 40 at 390px width). Manual/additional-browser review pending. |
| Figure meanings and contrast | Review actual network, chart, map, table, and dashboard figures. Check essential labels and legend text contrast, and whether categories/patterns conveyed by color also have descriptions or other cues. Captions must convey important relationships, trends, units, and limitations. Retain original images unchanged. | Pending author/manual review |

## Suggested synthetic descriptions

Adapt these to the image actually exported; do not paste descriptions that contradict its contents.

- Network: “Three visible northern cases are circles. Solid lines show eligible genetic or contact relationships. The legend names each source color; overlapping sources contribute one relationship. Hidden southern cases are absent.”
- Chart: State the plotted measure, units, cohort/population, strongest trend or comparison, and the meaning of series/legend colors.
- Map: Name the geographic population, whether locations are exact or aggregated, the spatial pattern that matters, and symbol/color meanings and missing-location limitations.
- Table: Identify its population and filters, important columns/units, key comparison, and whether the image contains only one page. The saved supporting data contains exact rows.
- Dashboard: Describe its panes and how their shared population relates; explain the key cross-view finding and every essential legend meaning.

The software identifies missing, whitespace-only, filename-only, and view-only captions and unfinished image review after pending exports finish. The warning requires an explicit response before downloading the report and offers review or cancellation as alternatives to exporting anyway. Whether a caption is an adequate alternative for a particular visualization remains an authoring and manual-review responsibility. Legacy sessions/images may have no captions; they still open and remain savable as standalone sessions/local links.

## Attached HHS webpage checklist: 13 November 2026

The [item-by-item review](../../output/accessibility/html-checklist-20261113/checklist-review.html) maps all 85 checkpoints in the attached March 2020 HHS web-application workbook: 35 implementation checks verified, 35 not applicable to the static report, eight requiring author review, two concerning publication procedures, and five requiring manual acceptance. This is not a compliance certification. Report-specific image descriptions, contrast/color meanings, language choices, screen-reader behavior and applicable attachment/PDF acceptance remain release responsibilities.

Actual full, acknowledged-incomplete, described-image and no-image HTML outputs passed Nu HTML Checker 26.11.9 without errors or warnings. Eleven axe/browser states were exercised; ten have no findings. The forced-colors scan reports three banner text targets using authored pale colors, while an isolated computed-style and screenshot check confirms black text on white (21:1). The raw finding and its false-positive assessment are retained. Native keyboard disclosures/table scrolling, 390px layout, real 200% Chrome zoom and stylesheet removal were checked. All 136 focused unit tests passed; Cypress was not run for this review.

Native figure captions now occupy a valid first-child position, with the figure heading immediately before them. Repeated image downloads, evidence links and audit disclosures include image/record numbers. Bundle and described-image ZIPs preserve the chosen image basename under separate stable-ID folders, including duplicate filenames. Actual ZIP inspection and reopening verified unchanged image bytes/checksums, matching manifest paths, and preserved completed calculation results. Legacy ID-based paths remain valid on restore.

## Fresh HTML and PDF reassessment: 13 November 2026

The [new 156-checkpoint review](../../output/accessibility/report-508-recheck-20261113/checklist-audit.html) covers the unchanged supplied HHS PDF workbook (71 checkpoints) and web-application workbook (85). Fresh reviewed, explicitly acknowledged-incomplete and no-image reports were generated from the current app. All three PDFs passed all 106 veraPDF PDF/UA-1 rules; the actual HTML files passed Nu validation without errors or warnings. Ten normal HTML axe states have no findings; the known forced-colors banner false positive is retained with computed-style and screenshot evidence. Native PDF text measured at least 5.24:1 contrast. Character geometry checks found no page-boundary clipping or replacement glyphs. These checks do not complete manual acceptance.

Full conformance remains unverified. A newly reproduced dashboard capture defect omits visible network nodes/labels and mixed-origin key colors even after rendering and animation settle. The retained dashboard image in the reviewed HTML/PDF has the same issue. The review links a settled source screenshot and its downloaded PNG, marks PDF 2C and Web 2C/14I as blocked by this output defect, and records the required capture repair and replacement/review of affected retained figures. An earlier capture during fading was entirely white; the settled rerun confirms a separate persistent loss of graph/key content. Original archived images were not modified.

NVDA reading-order/table/figure/link acceptance, PAC/Acrobat PDF reading order/reflow/keyboard behavior, figure description/contrast/color review and publisher attachment procedures remain pending. The intentionally acknowledged missing-caption report is structurally valid but is not certified accessible. No application source was changed, and no Cypress tests were run during this reassessment.

## Dashboard capture repair: 16 November 2026

The software cause of F01 from the 13 November review is repaired. Dashboard raster export now takes the network's synchronous renderer composite before HTML capture, retaining WebGL nodes, labels and relationships. Mixed-source color keys are captured from their displayed segment geometry and current control values, including proportions and transparency. Only the export's cloned document is replaced; live rendering and controls are preserved.

Raster captures wait for visible, stable targets, loaded fonts, finite animations, pending dashboard restoration and camera motion. Preparation is registered as a pending image export immediately, so session/report saves wait for it too. Supporting evidence is frozen after that preparation. A hidden/unready target fails with an explanation after a bounded wait, and preparation failures or a replaced investigation release the pending save without attaching an image to a new session.

Verification used the synthetic `02-configured.microbetrace` investigation in Chrome:

- All 73 focused unit tests passed for raster capture, figure retention, saving, renderer lifecycle and key tables. Application TypeScript checking passed.
- A real export started during a one-second loading fade retained the orange/blue nodes and both colors specifically within the Duo-Link swatch. See the [corrected dashboard](../../output/accessibility/dashboard-capture-20261116/dashboard.png) and [region/fade measurements](../../output/accessibility/dashboard-capture-20261116/browser-checks.json).
- The [new bundle](../../output/accessibility/dashboard-capture-20261116/corrected-investigation.zip) preserves the chosen filename `Dashboard source colors.png`. Its image bytes and the embedded HTML image match the downloaded PNG. The PDF embeds the exact same image pixels; see the [rendered PDF figure page](../../output/accessibility/dashboard-capture-20261116/pdf-figure-page.png) and [output checks](../../output/accessibility/dashboard-capture-20261116/output-checks.json). Reopening the ZIP preserved the full figure records and both completed calculation records without replacement runs.
- The fresh 38-page PDF passed all 106 veraPDF PDF/UA-1 rules, with zero failed checks; [raw validation](../../output/accessibility/dashboard-capture-20261116/verapdf.json) is retained. Actual HTML scans found no violations in collapsed, expanded or 390px expanded layouts. Narrow-layout contrast scanning left 111 targets incomplete, requiring visual/manual assessment; [scan and round-trip results](../../output/accessibility/dashboard-capture-20261116/roundtrip-html-checks.json) distinguish incomplete checks from passes.
- A focused Cypress regression was added for the loading fade, network pixels, mixed-key colors, exact downloaded bytes and unchanged analytical records. Its TypeScript transpiles, but Cypress was not run for this repair.

This closes the reproduced software capture blocker for newly exported figures, not the complete PDF 2C or Web 2C/14I author-review requirements. Previously retained defective images remain unchanged to protect historical evidence. Export a replacement from the restored view, review its caption and appearance, and remove the defective image from future reports. The dated 13 November audit remains an unchanged historical record.

NVDA, PAC/Acrobat reading order/reflow/keyboard checks, supported-browser acceptance, figure descriptions/contrast/color meanings and publisher procedures still require recorded manual review. Synthetic test captions and automated checkbox interactions are not human accessibility approval. No Section 508 compliance claim is made.

### Focused Cypress follow-up: 16 November 2026

All 15 tests in the five selected specs passed on the first attempt in headless Chrome 157, with no failed, pending, skipped or retried tests. Export journeys passed 2/2 in 43.1 seconds; report/snapshot checks passed 13/13 in 237.4 seconds. Coverage includes the new dashboard loading-fade/WebGL/mixed-key pixel regression, exact retained PNG/SVG bytes and offline HTML, reviewed captions and image ordering/removal, PDF download, Map/Network export, and restoration of viewports/completed results through session files, bundles and local links. This is focused coverage, not a full related-view or branch regression, and does not replace manual accessibility acceptance. The [run report](../../tmp/cypress-focused-20261116/report.html) links complete console logs and detailed attempt results for both batches.

## Changes during image capture: 16 November 2026

A paused renderer reproduced a consistency gap: node data and a completed calculation record could change before the dashboard finished rendering, while an image with the earlier supporting record was still downloaded and retained. The [before-repair reproduction](../../tmp/capture-consistency-20261116/race-before.json) is retained as evidence.

Live image exports now guard their capture interval with a runtime change counter and a comparison of serializable inputs, files, settings, filters, cohorts, layers, scopes, calculation records, view states and readable view content. Notified changes remain detectable even if later reverted; direct unnotified edits are checked too. A changed capture is discarded with a retry message, releases pending saves, and preserves current edits, completed results and earlier figures. Network exports carry the same capture and frozen export options from initial canvas readback through legend composition, rather than starting a new record after the first asynchronous read.

The guard ends once all live image sources have been copied. Later edits during encoding or metadata preparation can proceed while the completed image retains its earlier immutable evidence. Network readiness also waits for queued rendering and pane resize/show callbacks, and refreshes the viewport transform before camera metadata is frozen. Existing images, session schema version 5 and the explicit report accessibility-warning override remain unchanged.

- All **146 focused unit tests passed**, covering interrupted captures, direct/notified/reverted changes, current camera/label edits, frozen export options, retry, saved-image preservation, pending saves and renderer readiness. Application TypeScript checking passed.
- Actual browser checks reproduced and rejected a background update during **Dashboard PNG, Network PNG and Network SVG** capture. Every failed capture produced zero downloads and zero retained figures; every settled retry preserved the new data/result and matching downloaded bytes, filename and checksum. See the [browser results](../../tmp/capture-consistency-20261116/browser-checks.json).
- A separate browser check paused encoding after pixel capture, changed the investigation, and verified a successful image with the earlier supporting data/calculation record, unchanged newer live edits/results, matching image checksum and a pending save that waited for completion. See the [encoding results](../../tmp/capture-consistency-20261116/encoding-checks.json).
- Three Cypress regression cases were added for changed captures and successful retries across these export formats. The updated spec transpiles. **Cypress was not rerun after this repair**; the earlier 15-test result predates these changes. This verification does not complete manual accessibility acceptance.

## Automated validation of downloaded PDFs

The PDF download spec now sends the actual browser-produced file to a Node task and an independent Python inspection plus veraPDF PDF/UA-1 validation. Expected snapshot IDs, state checksums and original-image checksums come from the real captured snapshot passed to the PDF service. Assertions also cover the authored title/caption, accented and Greek text, a long identifier and sequence, and all three native structure/navigation features: heading bookmarks, named destinations and linked annotations.

The independent inspection checks English metadata, title display, embedded fonts and Unicode maps, meaningful structure tags, figure counts and alternatives, table-header scopes, page/content/ParentTree associations, logical page order, annotation ownership and destinations, and extracted literal inputs. A tagged-document flag alone is insufficient. Missing tools, missing/partial/failed validation, parsing errors and the wrong profile/version fail the check. The pinned veraPDF 1.30.4 profile must pass all 106 rules. These machine checks do not certify Section 508 compliance or replace the manual release gate.

The **Reproducibility Report PDF** pull-request workflow installs Node 24, Python 3.12, Java 17, pypdf 6.21.4 and the checksum-verified veraPDF installer. It uses the existing regression runner for browser preflight (Chrome preferred, Electron fallback), a shared local server, configured retries and an isolated rerun of final failures. The standard regression still includes the PDF spec once; a new `report-pdf` selection runs it alone. Workflow evidence includes the actual PDF, expected metadata, extracted text, structural results, raw veraPDF report, console output and screenshots. Each attempt has a separate download directory, preserving earlier attempts.

For local setup, create a test-only Python environment and install the tools. Java must be available; CI uses Java 17. On Windows:

```powershell
python -m venv tmp/pdf-validation-venv
$env:PDF_VALIDATION_PYTHON = (Resolve-Path tmp/pdf-validation-venv/Scripts/python.exe).Path
& $env:PDF_VALIDATION_PYTHON -m pip install -r scripts/pdf-validation/requirements.txt
& $env:PDF_VALIDATION_PYTHON scripts/pdf-validation/install_verapdf.py
$env:VERAPDF_HOME = (Resolve-Path tmp/verapdf/validator).Path
npm.cmd run test:pdf-validation
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
npm.cmd run e2e:report:pdf
```

`e2e:report:pdf` starts and stops its own server on port 4210. Use `e2e:report:pdf:local` against an already-running server. On other systems, `PDF_VALIDATION_PYTHON` points to the environment's `bin/python`. Reports are retained under `cypress/downloads/investigation-pdf/`; runner logs and attempt summaries are under `tmp/cypress-report-pdf/`. Validation never downloads or silently skips prerequisites during a test.

The installer uses the [official unattended-install format](https://docs.verapdf.org/install/) and the validator explicitly selects the [PDF/UA-1 profile](https://docs.verapdf.org/cli/validation/). Updating pinned tools requires reviewing the installer checksum, expected profile rules and validator regression results together.

Implementation verification on 16 November: all five validator unit tests (including failure subcases) and three regression-plan tests passed. A fresh tool installation completed with the pinned checksum. The new task was invoked directly, without Cypress, against a fresh 50-page browser-generated report with two retained PNG/SVG figures: structure/content checks and all 106 PDF/UA-1 rules passed. Wrong expected metadata, unavailable Python and paths outside the configured download folder were rejected. The [task results](../../tmp/pdf-validation-20261116/bridge-results.json) and [full validation](../../tmp/pdf-validation-20261116/browser-generated.pdf.validation.json) are retained. Task TypeScript checking, workflow YAML parsing and updated-spec transpilation passed. **Neither Cypress nor the GitHub Actions workflow was run for this implementation.** Manual accessibility acceptance remains pending.

## Capture and accessibility browser coverage

The **Reproducibility Report Checks** workflow now has separate Chrome and Edge jobs. Each runs the same `report-accessibility` selection: accessibility, capture, exported images, PDF, session round trips and table cohorts (six specs). This includes the dedicated accessibility spec, which was outside the earlier five-spec focused run. Actual browser identity, retries and isolated failures remain recorded by the shared regression runner. An explicitly requested Edge run fails preflight if Edge is unavailable; it cannot silently count Chrome as Edge coverage. Automatic/Chrome runs retain the existing Electron fallback and report the substitution.

The new capture spec adds eight cases:

- A real network-camera animation finishes before capture; the image records its final camera and preserves completed calculations.
- A camera change during readback discards the image, releases waiting saves and permits retry with the same filename and updated camera.
- Saves queued during readback and during encoding wait for image completion. Both preserve exact downloaded image bytes and historical supporting records through reopening; the encoding case also retains newer live edits/results.
- A genuinely unready view reaches the bounded readiness timeout, announces an error, releases waiting saves and supports retry without losing its filename.
- Exports at scales 2 and 5 retain the expected dimensions, selected/unselected node colors, both mixed-source key colors and exact downloaded bytes.
- A dashboard containing both Sigma and MapLibre retains both rendered views and their camera positions. A local synthetic map style isolates canvas capture from external tile availability.

That mixed-view check reproduced a missing-basemap defect: MapLibre 6 expects `preserveDrawingBuffer` inside `canvasContextAttributes`, so the former top-level option left its saved pixels transparent. The corrected option retains the visible basemap in dashboard PNGs and subsequent report images. Existing retained images remain historical records; re-export affected images to replace them.

After installing the PDF validation prerequisites above, run the combined suite on Windows with:

```powershell
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
npm.cmd run e2e:report:accessibility
```

Use `e2e:report:accessibility:local` with an existing server on port 4210. Set `MICROBETRACE_TEST_BROWSER` to `edge` to request Edge explicitly, or remove it for the usual Chrome preference. CI starts one server per browser job. Each uses the existing deterministic batching, complete logs, configured retries and isolated reruns of final failures. Evidence includes actual PDFs/validation, captured sessions, console output and failure screenshots under the browser-specific artifact. Local runner evidence is under `tmp/cypress-report-accessibility/`.

Implementation checks: all eight suite/browser-selection unit tests passed; application TypeScript checking, new-spec/helper transpilation and workflow YAML parsing passed. Direct Chrome checks passed for all eight new scenarios, including real queued saves and clean-page restoration: [camera/save/scale/timeout results](../../tmp/report-coverage-20261116/browser-checks.json), [mixed-dashboard measurements](../../tmp/report-coverage-20261116/mixed-checks.json) and the [downloaded mixed-dashboard image](../../output/playwright/report-coverage-20261116/mixed-export.png) are retained. A separate type check found no errors in the two new capture files; full Cypress dependency checking still reports existing shared-helper typing errors. **The new Cypress cases and expanded CI matrix have not been run; Edge remains unverified.** Automated coverage does not complete NVDA, PAC/Acrobat, human figure review or supported-browser manual acceptance, and does not establish Section 508 compliance.

## Independent cohort comparisons: 16 November 2026

Each calculation with Cohort scope now offers a labelled native selector for a named cohort or the existing selected-cohort union. Successful named-cohort runs retain separate records per operation/cohort; reruns replace only that cohort's record. Comparison tables have captions, column and row headers, and labelled keyboard-focusable scrolling regions. Names recorded at run time are retained; stable cohort IDs distinguish duplicate names. Changing the chosen cohort or combined selection does not stale another cohort's independent result. Relevant data/settings/membership changes still mark affected records stale, without replacing their outputs. Deleting a cohort preserves its historical results; Undo restores its calculation targets.

Session files, compressed bundles, browser-local snapshots, manifests and historical figure evidence include these optional version-five fields. Missing fields in earlier snapshots remain absent; no historical results are inferred. Input and output integrity checks cover the retained records. The shared HTML/PDF model includes side-by-side values and run-specific audit details without starting calculations.

Verification:

- All **203 focused unit tests passed**, including ten new cohort-result cases and two panel cases. Coverage includes overlapping/hidden members, independent operation choices, invalid/empty inputs, per-cohort caches, stale/deleted cohorts, failed/skipped/cancelled/superseded runs, successful replacements, unchanged legacy snapshots, manifest tampering, archived input references, historical image evidence and session round trips.
- Native Chrome operations produced distinct saved statistics for two populations (one versus three eligible relationships). Both completed records, chosen target and node/cohort selections survived a real bundle download and fresh-page reopening exactly. See [browser checks](../../tmp/cohort-comparisons-20261116/browser-checks.json) and the [comparison display](../../output/playwright/cohort-comparisons-20261116/comparison.png).
- The actual bundle HTML includes both records and comparisons; the independently downloaded 23-page PDF includes both run IDs and input checksums. It passed structural/content inspection and all **106 veraPDF PDF/UA-1 rules**, with zero failed checks. Comparison pages were rendered and visually inspected. See [output checks](../../tmp/cohort-comparisons-20261116/output-checks.json) and [PDF validation](../../tmp/cohort-comparisons-20261116/pdf-validation.json).
- Actual HTML at 1280px and 390px had no automated WCAG 2.0 A/AA violations. Desktop HTML had no incomplete checks; narrow HTML had 52 contrast targets requiring manual assessment. The populated panel had no violations and 15 incomplete contrast targets. See [HTML checks](../../tmp/cohort-comparisons-20261116/html-checks.json). These incomplete checks and NVDA/PAC acceptance remain open.
- Application TypeScript checking and the updated cohort Cypress spec's transpilation passed. A browser regression was added to `investigation-table-cohorts.cy.ts`, already selected by the report accessibility suite. **Cypress was not run for this change.**

Additional manual acceptance: with NVDA, select different named cohorts for two operations, run each, and read their comparison headers, saved values, statuses and completion times. Verify switching choices leaves other records intact, deleted cohorts remain understandable, and comparison tables can be navigated in both HTML and the PDF reader across page breaks. Existing manual acceptance requirements still apply; these results are not a Section 508 compliance claim.
