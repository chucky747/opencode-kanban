# Set up opencode-kanban

This is the executable checklist for an agent. The plugin needs no account, key
or credential; the only decision is the display name written on cards.

## What this changes

| Change | Where |
| --- | --- |
| Installs dependencies | `plugins/kanban/node_modules`, the lockfile unchanged |
| Builds the Desktop bundle | `plugins/kanban/dist/gui-experimental.cjs` |
| Adds one plugin entry (optional `user` name) | `~/.config/opencode/opencode.jsonc` |
| Restarts the background service | the running OpenCode install |
| Stores boards | the OpenCode server's plugin storage for the current project |

It creates no credential, no external service and no window-local board. A board
belongs to the project and lives on the server that owns the session.

## Prerequisites

| Requirement | Check | Expected |
| --- | --- | --- |
| OpenCode Desktop with the 2.3.2 GUI plugin API | **Settings → About** | a compatible Desktop build |
| Bun, fetched by `npx` (Node 20 or newer provides `npx`) | `npx --yes bun --version` | a version prints |
| The server half loaded on the server that owns the session | the plugin list after setup | `opencode-kanban` listed |

`npx --yes bun` fetches Bun when it is not installed; no global Bun is required.

## 1. Inspect (read-only)

```sh
git -C plugins/kanban status --porcelain
```

Expected: empty, or only changes the owner intends to ship. A dirty `src/` means
the bundle would not match the reviewed source; stop and report.

Read the `plugins` array of the config for an existing kanban entry and ask for
the display name if the owner has not given one. Do not invent one.

## 2. Dry run (no writes)

1. Show the owner the entry:

   ```jsonc
   { "package": "./plugins/kanban", "options": { "user": "<owner's name>" } }
   ```

2. Back up the config:
   `cp ~/.config/opencode/opencode.jsonc ~/.config/opencode/opencode.jsonc.bak`
   (Windows: `Copy-Item`).

3. Install and type-check without loading the plugin:

   ```sh
   cd plugins/kanban
   npx --yes bun install --frozen-lockfile
   npx --yes bun run typecheck
   ```

Expected: the lockfile is unchanged and the type check exits 0.

## 3. Apply

```sh
npx --yes bun run build
```

Merge the entry into the existing `plugins` array and restart the service:

```powershell
& "$env:LOCALAPPDATA\Programs\ai.opencode.desktop\resources\opencode-cli.exe" service restart
```

On macOS and Linux run `opencode service restart`.

## 4. Verify

```sh
npx --yes bun run verify
```

Expected: `build`, the test suite, `typecheck` and `scripts/design-check.mjs` all
pass and the command exits 0. The suite uses a stub host for the GUI; it does not
prove a packaged-Desktop interaction.

In the running app:

- **Settings → Extensions → Plugins** lists `opencode-kanban` as active.
- The side panel opens a board for the current project.
- Creating a card and moving it between columns survives a reload, and the move
  shows an Undo toast.

## 5. Roll back

1. Restore the config from the backup and restart the service.
2. Optionally delete `dist/gui-experimental.cjs` and `node_modules`.

Boards already saved in the project's plugin storage are not deleted by removing
the plugin; they become invisible until it is loaded again.

## What this does not do

- It does not install OpenCode Desktop.
- It does not create the project; the board follows the session's project.
- It does not enable Swarm. Cross-node boards appear only when Swarm is
  installed, and the local board works without it.
- It does not migrate a board that an older build stored in the window; the
  README's upgrade note covers that path.
