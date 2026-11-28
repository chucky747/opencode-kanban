# Kanban side-panel resize evidence — 2026-11-26

Scope: the clipped Board header, tab controls and card columns visible in the supplied Desktop screenshots.
The board model, saved projects and RPC interfaces are unchanged.

The layout follows the Board pane's width, not the app window's width. Below 740 CSS px the tab controls
move under the tabs; below 600 px the header actions get their own row; below 430 px search gets the full
row. Below 560 px the columns stack into one vertical list in each swimlane. Wider panes keep the normal
horizontal grid. Search, filters, grouping, card actions and keyboard moves remain available.

Baseline: a Chromium preview of the pre-change built bundle with the Swarm controls, 12 unread inbox items
and long project/card labels reproduced the narrow-pane bug. At 400 CSS px the title slot measured 12 px,
search was 18 px, “All boards” used two lines, and Bulk edit crossed the panel edge.

The layout regression in `tests/gui_smoke.test.mjs` exercises the actual built GUI using a stub host.
An independent Chromium layout probe uses the same bundle with a stub host and synthetic data, resizing
a single mounted panel. It measures element rectangles and both board scroll axes instead of inferring
fit from CSS classes. The probe does not modify live board data or the user's window size.

## Final evidence

The final Chromium run (`measure.cjs candidate` then `check-layout.cjs expect-fixed expect-wide-fit`, bundled
component and stub host) exited 0. It checked ten successive widths on one mount from 320 to 1200 CSS px,
including shrinking then expanding, with search focus retained, zero overlapping or clipped header controls
and single-line tab labels at every width. At 400 px the title and search were each 376 px wide.

| Panel width | Board layout | Board visible / scroll width | Result |
| ---: | --- | ---: | --- |
| 320 px | Stacked | 305 / 305 px | Four ordered statuses and eight cards fit horizontally; vertical scroll reaches the rest |
| 400 px | Stacked | 385 / 385 px | Same; a second run with two priority swimlanes fit all eight status groups and eight cards |
| 500 px | Stacked | 485 / 485 px | Same, with long labels and card actions inside the pane |
| 540 px | Stacked | 525 / 525 px | No horizontal overflow |
| 790 px | Side by side | 790 / 1032 px | Horizontal overflow limited to the four column minimums, gaps and padding |
| 1200 px | Side by side | 1200 / 1200 px | All four statuses and card actions visible side by side; long titles do not grow the grid |

The old bundle failed the same regression at 640 px (“All boards” rendered on two lines). The regular
component tests, typecheck, GUI build, bundle syntax check, design check and GUI smoke test all exited 0.
The suite recorded 165 passing tests and 408 assertions. The installed host returned the same bytes as
`dist/gui-experimental.cjs` from `GET /api/plugin/gui`, SHA-256
`d950c84355c3911538c6335a94e762499a7b29ed31094f2673e1e2f642d9b217`. No shared service restart or
manual reload was performed. Measured preview geometry is not a visual inspection of the user's open tab.
