# Reproducibility Report wiki draft

Open **preview.html** to review the end-user page with its screenshots. **Reproducibility-Report.md** is the GitHub wiki page source. The page follows the use-case, preparation, numbered-step, screenshot, and troubleshooting structure of the [Evolutionary Rate View wiki page](https://github.com/CDCgov/MicrobeTrace/wiki/Evolutionary-Rate-View).

The nineteen PNG illustrations in **images/reproducibility-report/** use fictional samples. Eighteen show feature controls or the generated HTML report; one is the first page of the generated PDF. Current image-review, report-overview, warning and PDF-index captures accompany the retained worked-example illustrations. Screenshots are cropped to the relevant interface or report section where appropriate.

The expanded guide covers saving and reopening, retained analytical and display settings, exported images and captions, original figure supporting records, saved findings, PDF navigation, cohorts, linked and unlinked notes, relationship layers, all calculation scope controls, local links, and download status. Its worked example compares current six-sample, seven-relationship statistics with the four-sample, two-relationship cohort result retained behind an earlier figure. Those counts and the separate completed runs were verified in the saved bundle. The example PDF's section links and first-page rendering were also checked.

## Published page and future updates

The guide is published at [Reproducibility Report](https://github.com/CDCgov/MicrobeTrace/wiki/Reproducibility-Report), with a link under **More** on the wiki home page. The original page and seventeen illustrations were published in commit `928bd866f3f5004723da3f1036f9008c05416d76`. The current warning, recovery, language, keyboard and described-image instructions plus four refreshed/new illustrations were synchronized in wiki commit `6470b2a2309114c75e683a712ed8ba4346abd0cb`; the remote wiki HEAD and five-file change list were verified. The application worktree was not committed.

1. Edit **Reproducibility-Report.md** and review **preview.html** locally.
2. For the published version, replace each image's local `src="images/reproducibility-report/..."` with `src="https://raw.githubusercontent.com/wiki/CDCgov/MicrobeTrace/images/reproducibility-report/..."`. The local paths in this package support offline review.
3. Update the page and corresponding images in the separate `CDCgov/MicrobeTrace.wiki.git` repository. Keep unrelated wiki pages unchanged.
4. Check that all nineteen images load after publishing, and update the development notice when the feature becomes available in the intended release.

## Capture observation for review

During the initial nine-image capture, switching from the unpinned, rearranged 2D network to the Table view logged `Sigma: Container has no width` in the browser console. The Table and cohort controls remained usable. This did not recur during the expanded-guide capture. The observation is kept out of the end-user wiki text and may warrant a separate renderer follow-up. No application code was changed while preparing this draft.
