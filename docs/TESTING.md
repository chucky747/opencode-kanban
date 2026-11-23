# Testing

## Automated checks

Run these from `plugins/kanban`:

```powershell
npx --yes bun test                 # unit tests: src/*.test.ts
npx --yes bun run typecheck        # tsc --noEmit
npx --yes bun run build            # dist/gui-experimental.cjs
node --check dist/gui-experimental.cjs
node scripts/verify-porting.mjs <veyra-monorepo checkout>   # PORTING.md blob SHAs
node scripts/design-check.mjs      # token / icon / pointer / uppercase / portability checks
```

| File | Covers |
|---|---|
| `src/model.test.ts` | Ingenium 020 defaults and the column-JSON round trip, snake_case import, priority normalization, corrupt and newer documents |
| `src/board.test.ts` | Ranks, cards, moves, `completedAt`, bulk actions, search and filters, swimlanes, WIP, columns, custom fields and formulas, comments, links, activity, sessions, time-pie geometry, list sort, presentation helpers |
| `src/dnd.test.ts` | Drag threshold, drop index, drop resolution, swimlane index mapping, keyboard moves |
| `src/parity.test.ts` | Hierarchy and cycle prevention, epic swimlane, timeline geometry and rows, quick find and highlighting, reactions, mentions, notifications |
| `src/store.test.ts` | Load gating, serialize/decode round trip, an unreadable value is never overwritten, project keys, preferences |
| `src/paths.test.ts` | Portable path expansion for the server half |
| `src/sync.test.ts` | Cross-window sync: delivery to other windows, key and own-echo filtering, unsubscribe, a missing channel |
| `tests/gui_smoke.test.mjs` | Headless smoke of the **built** bundle in happy-dom with a stub host. It checks the registrations and keybinds, renders the panel with the default columns, adds a card inline, makes an Alt+Arrow move with Undo, saves an edit with an assignment notification, starts a session (create, prompt, link, open tab), adds a column in settings, and renders the List and Timeline tabs |

`bun test` runs both the `src/*.test.ts` unit tests and the smoke file. To run the smoke file on its own under
Node, use `node --test tests/gui_smoke.test.mjs`. It needs a fresh `npx --yes bun run build`.

The host components are stubbed, so the visual and interaction checks happen live in OpenCode Desktop.

## Live checks

1. **Load the plugin.** Start or restart the background service so it loads (`opencode-cli service restart`).
2. **Confirm it is active.** Settings → Extensions → Plugins shows `opencode-kanban`.
3. **Run the behaviours.** Run every behaviour listed in K14 of the plan. The behaviours are also the live rows
   of [PARITY.md](PARITY.md). Record a pass or fail and a screenshot for each one in the plan's evidence file
   (`docs/planning/operations/ws-kanban-<date>.md` in veyra-core).
