# Free text in visualizations

Every graphical view provides **Add text** and a **Notes** list in its toolbar. Notes support multiline plain text, font size, and text color. Drag a note to move it, or drag its lower-right handle to change its wrapping width. Press Enter on a focused note to edit, use arrow keys to move it, and press Delete to remove it.

## Placement

- **Fixed within view** keeps the note at a relative position within the plot as the view is resized. Pan and zoom do not move it.
- **Attach to item** follows an identified node, link, bar, cell, tree branch, sequence position, or result mark. Moving the note changes its label offset without moving the item.
- **Attach to data position** keeps the note at a chosen graph coordinate, map location, date, or other position in the plot. The note does not follow an item that moves away from that position.

Choose **Place on visualization** to position the note. Item placement also provides a searchable list of available items. During keyboard placement, use arrow keys to move the placement point and Enter to place it. Save commits the edit; Cancel or Escape leaves the saved note unchanged. Ctrl+Enter also saves in the editor.

All placements keep the selected font size during chart zoom. A note's position can move with the data while its text stays the same size on screen.

## Plot settings and saved sessions

Notes belong to the loaded data, the graphical view, and its semantic plot settings. Changing axis fields, a value metric, date bins or cumulative mode, an alignment mode, a floorplan, or a result-plot context hides notes from the previous settings. Returning to those settings restores the notes. Camera changes, panel size, renderer choice, and presentation colors do not create a new context.

If a target is filtered out, collapsed, removed, or unavailable on the current page, its note is hidden and retained. The Notes list includes these notes and their unavailable reason. Use **Reattach** to choose a target in the current plot settings, or Delete to remove the note. Notes never transfer automatically to an unrelated item with the same display label.

Committed notes and the plot settings required to restore them are saved with the session and retained when a view closes. Recalculating a network or an analysis keeps notes. A new session or dataset uses its own annotation context. Saved source identities distinguish different inputs even when their filenames match.

## Views and targets

| View | Item targets and data positions |
| --- | --- |
| 2D Network | Nodes and links in Cytoscape or Sigma; native graph coordinates. |
| Bubble | Original nodes and semantic collapsed groups; category positions. |
| Transmission Chain Explorer | Available network nodes and links; graph coordinates within its selected date/lane settings. |
| Map | Displayed individual markers; map or floorplan locations. Clustered or unplaced markers are unavailable until displayed individually. |
| Epi Curve | Exact date bins and series; date/count positions. |
| Heatmap | Cells identified by their underlying row and column keys; category positions. Display label changes cannot transfer notes between records. |
| Gantt Chart | Bars identified by persistent entry and record IDs; date/row positions. |
| Phylogenetic Tree | Tips and clades identified by their descendant tips; positions in the selected tree layout. |
| Alignment View | Original record and aligned nucleotide-column positions, mapped into the selected display mode. |
| Sankey | Field/category nodes and source/target links; normalized positions across the ordered layers and diagram height. |
| Analytical Hulls | Marks within a particular group and result plot, including exact histogram intervals. Pagination controls target availability. |

## Exports

Existing export formats and framing are preserved. A full-network export remains a full-network export; a visible-view export keeps its existing framing.

Fixed notes retain their relative position within the exported plot. Data-attached notes resolve against the exported content. A target outside the current camera can have a note in a full-content export if the target is included. Filtered or otherwise unavailable targets remain hidden.

Higher-resolution images scale the complete output, including text, once. Notes are clipped at their plot boundary and do not expand graph bounds or cover appended key tables. Editing controls, handles, and the Notes list are excluded.

Formatting beyond size and color, callout arrows, backgrounds, borders, rotation, and new export formats are outside this release.
