# Architecture

## Halves

- **Window half:** `src/gui.tsx` is built to `dist/gui-experimental.cjs`. It is SolidJS and registers:
  - a side-region `Panel` (`opencode-kanban:main`);
  - the `session.panel` `+`-menu item;
  - four `Command`s: open, find, `/card` and `/card-open`;
  - the `session.header` and `session.location.menu` slots.
- **Server half:** `src/index.ts`, optional. It registers the `opencode-kanban.server` plugin RPC (`expandPath`,
  `ping`). The board never depends on it.

## Modules

| Module | Role | Host-free |
|---|---|---|
| `src/model.ts` | Board document types, Ingenium defaults, `migrate()`, `decodeBoard()` / `encodeBoard()` | yes |
| `src/board.ts` | Pure operations: ranks, cards, moves, bulk, search / filters / swimlanes, WIP, columns, custom fields + formula, comments + reactions, links, hierarchy, list sort, time-pie geometry | yes |
| `src/dnd.ts` | Drag threshold, drop index, drop → move, swimlane index mapping, keyboard moves | yes |
| `src/notifications.ts`, `src/mentions.ts`, `src/quickfind.ts`, `src/timeline.ts` | Notifications, @mentions, quick find, timeline geometry | yes |
| `src/store.ts` | Storage schema, project location, `boardHandle()` over a `Persisted`, preferences | yes |
| `src/sync.ts` | Cross-window sync over a `BroadcastChannel` (publish / subscribe, own-echo filter) | yes |
| `src/ui/*.tsx` | Solid views using host `ctx.ui` components and `--v2-*` tokens | no |

## Storage

- **One store per project.** `ctx.storage.store("board", { schema: { doc: string }, scope: { server, directory } })`.
  - The directory is the session's project root (`session.project.worktree`), falling back to the session's own
    directory.
  - The value is the board document as JSON text, so a change in shape never makes the host drop it.
  - Unreadable text, or a newer format, is reported and never overwritten. The panel offers "Export raw JSON" and,
    after you confirm, "Start an empty board".
- **Preferences.** Density, swimlane and list sort live in the declared `Store.global` `prefs`.
- **Persisted by the host, synced by the plugin.** On Desktop 2.3.2 the host persists every write, but a window
  that already loaded a value does not see another window's later write until it reloads (verified live on
  2026-11-22). So `src/sync.ts` sends each board and preferences write over a `BroadcastChannel`
  (`opencode-kanban`), and the other windows apply it. All app windows share one origin. If the channel is
  missing, sync degrades to "visible after reload".
- **Stores are opened under the setup owner.** A store opened inside a slot or panel scope is disposed with that
  scope and never loads again. `openBoard` therefore opens each project's store once, under the plugin's setup
  owner (`setRootOwner`), and caches the handle per window.
- **Dialogs from commands run outside the request effect.** Commands hand requests to the panel. Because a dialog
  belongs to the scope that opened it, the panel opens the dialog in a microtask. That stops re-running the effect
  from closing it.

Every mutation is a pure `Board → Board` function applied through `Controller.commit`. That function writes the
store, shows a success or error toast, and, for moves and deletes, an Undo toast that writes the previous board
back.

## Ordering

Each card has a fractional string `rank` (base 36) within its column.

- **A move rewrites only the moved card's rank**, using `rankBetween(prev, next)`.
- **Colliding ranks trigger a rebalance.** The column is respaced evenly (`spreadRanks`), then the move is retried.
- **Sort order** is `rank`, then `createdAt`.

## Drag and drop

Drag and drop is built on Pointer Events, with no library.

1. **Press.** A press on a card arms a drag.
2. **Drag.** After 8px of travel, a floating overlay follows the pointer.
3. **Target.** `document.elementFromPoint` finds the column (`data-kb-column`, `data-kb-lane`). `dropIndex()`
   then uses card midpoints to find the slot, and a 2px focus-colour line marks it.
4. **Drop.** Releasing the pointer resolves the move (`resolveDrop`, `laneIndexToColumnIndex` with swimlanes) and
   commits it with Undo.

Escape cancels a drag. The keyboard alternatives are the card menu and Alt+Arrow (`keyboardMove`).

## Sessions

"Start session" runs these steps:

1. A dialog shows the editable prompt (title, then description).
2. `server.client.session.create({ title, location: { directory } })`.
3. `session.prompt({ sessionID, text })`.
4. `linkSession` records `{ sessionID, server, title, createdAt }` on the card and logs `session_started`.
5. `ctx.tabs.open({ server, id }, { focus: true })`.

The fallback is `ctx.layout.draft(...)`, which cannot be linked to the card.

## Optional Swarm integration

Kanban defines a local token for `opencode-swarm.nodes` and exposes extra
controls only while protocol version 1 is active. Boards are still stored on
the manager and isolated by `{ server, directory }`. The store wrapper
updates Kanban’s own global overview index on write, reset and undo. Open
counts include all non-done cards; in-progress counts exclude the first
non-done column. The overview lists projects from Swarm and summaries from
this manager, not from other managers’ storage.

The card’s board and the new chat’s destination are independent. Use the
chosen server client to start the chat, then update the original board
handle and persist the destination server with the session ID. The optional
status view reads the linked session through Swarm without moving the card.
