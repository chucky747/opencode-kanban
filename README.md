# opencode-kanban

A kanban board for each project, in the OpenCode Desktop side panel. It is a port of the task board from
the Veyra (formerly Ingenium) dashboard, rewritten for the OpenCode plugin host. See
[docs/PORTING.md](docs/PORTING.md) for what was carried over and [docs/PARITY.md](docs/PARITY.md) for the
feature-by-feature record.

## Features

- **One board per project.** The board belongs to the project root of the current session, so every session
  and worktree of a project shares it. Boards live in OpenCode's own plugin storage and sync across windows;
  no other server or plugin is needed.
- **Board, List and Timeline views.**
  - **Board:** columns with WIP counts, compact or rich cards, and swimlanes by assignee, priority, type or
    epic.
  - **List:** a sortable table with click-to-edit title, assignee and priority.
  - **Timeline:** start-to-due bars over a day grid, grouped epic → story.
- **Moving cards.**
  - **Drag and drop** across columns and within a column; the order is saved.
  - **Keyboard:** the card menu ("Move to", "Move up", "Move down"), or Alt+Arrow on a focused card.
  - **Undo:** every move shows an Undo toast.
- **Cards.** Each card has a title, Markdown description, column, priority, type (epic, story, task, subtask), a
  parent, an assignee, start and due dates, and time tracking with a progress donut. Custom fields come in ten
  types, including a `"<field> + N days"` formula. A card also has threaded comments with 👍 / 👀 reactions,
  links (blocks / blocked by / relates to) and an activity log.
- **Start a session from a card.** This opens a new chat in the project with the card's title and description as
  the prompt; you can edit the prompt before it is sent. The chat is linked to the card, which lists it with an
  "Open chat" action.
- **Bulk edit, search, filters and quick find.**
  - **Bulk edit:** move several cards, or set their priority or assignee, in one step.
  - **Search and filters:** search the cards and filter by priority, type and assignee.
  - **Quick find:** `mod+shift+j`.
- **@mentions and notifications.** Descriptions and comments complete agent names after `@`. Assignments and
  mentions appear in the board's Inbox, and a system notification is sent when the configured user is named.
- **Board settings.** Add, rename, reorder and delete columns (a deleted column's cards move to a column you
  pick), set WIP limits, mark which columns count as done, and manage the custom fields.

## Requirements

- OpenCode Desktop with the 2.3.2 GUI plugin API.
- No other plugin, skill or server. The server half of this plugin is optional; the board works without it.

## Install

Add the plugin to the `plugins` array of your OpenCode config (`opencode.json` or `opencode.jsonc`):

```jsonc
{
  "plugins": [
    { "package": "./plugins/kanban", "options": { "user": "me" } }
  ]
}
```

`options.user` (optional, default `"me"`) is your name on the board. It is the author of your comments, the
actor in the activity log, and the name that triggers a system notification when someone assigns or mentions it.

A new local plugin is loaded when the background service starts:

```powershell
& "$env:LOCALAPPDATA\Programs\ai.opencode.desktop\resources\opencode-cli.exe" service restart
```

On macOS and Linux, use `opencode service restart`. Settings → Extensions → Plugins then lists `opencode-kanban`.

## Usage

| Entry point | What it does |
|---|---|
| `+` menu before the panel tabs → **Board** | Opens the board tab in the side panel |
| **Board** button in the chat header | Opens the board; shows the number of cards that are not done |
| Command palette **Open board**, `mod+shift+k` | Opens the board |
| Command palette **Find card**, `mod+shift+j` | Quick find over the project's cards |
| `/card <title>` | Opens the new-card dialog with the title (or the composer text) filled in |
| `/card-open <id or title>`, **Open card…** | Opens one card's detail view |
| Project menu → **Add card…** | Opens the new-card dialog |

Keyboard on a focused card: Enter opens it, Alt+Arrow moves it, and Space selects it in bulk mode.

## Build

Bun is not assumed to be installed; `npx --yes bun` runs it without a global install.

```powershell
npx --yes bun install
npx --yes bun test
npx --yes bun run typecheck
npx --yes bun run build      # writes dist/gui-experimental.cjs (committed)
```

## Limits

- **No left-sidebar entry.** The 2.3.2 plugin API has no top-level sidebar registry. The board is a side-panel tab
  with the entry points listed above.
- **Draft fallback cannot link.** If a server cannot create sessions through the API, "Start session" opens a
  draft chat with the prompt filled in. That draft cannot be linked to the card.
- **WIP limits are advisory.** As in Ingenium, they warn but never block a move.
- **Alt+Arrow and host shortcuts.** The app also binds Alt+Arrow. If it takes the key first, use the card menu's
  "Move to", "Move up" and "Move down".
- **Not ported.** Ingenium's capture-from-mail/chat/docs, tenancy, task reservations and the Veyra jobs API have no
  OpenCode equivalent (see [docs/PARITY.md](docs/PARITY.md)).

## License

MIT
## Swarm integration (optional)

With Swarm active, **Project** switches between boards grouped by server, and
**All boards** shows the projects and the latest counts saved by this manager.
**Start session** can target a project on another connected node. The card
links to that chat and shows its live status. Boards still live on the
manager, not on the remote server. Without Swarm, the normal per-project
board works without these controls.
