# Kanban settings access: a named reason instead of a DOMException (2026-11-28)

Card `mx0sdimg-3o-e1vb1c`. Lane: `plugins/kanban/**`. No commit, permission change or GitHub write.

## What changed

- `opencode-kanban.settings` gained a read-only `access` method that returns a record
  `{ owner, code, reason, failed?, detail? }` instead of rejecting an ownership check across the bridge.
  The main-process check is `inspectAccess` in `src/gui/main.ts`; the shared vocabulary and sentences are in
  `src/gui/access.ts`; the IPC schema is `src/gui/settings-ipc.ts`.
- Reason codes: `no-endpoint`, `not-same-machine`, `endpoint-id`, `session-refused`, `session-unreachable`,
  `session-mismatch`, `project-mismatch`, `invalid-session`, `invalid-project`, `not-sidecar`, `aborted`, plus the
  renderer-only `not-desktop` and `host-unavailable`. Each carries the failing check (`failed`) and the compared
  values (`detail`).
- The settings page separates "This Desktop profile cannot change this project's sync settings" from "The desktop
  host refused the ownership check", names the situation, states that the board, sync status and conflict review
  still work, hides the owner controls and offers **Check again**. `Access details` shows the record.
- Main writes the same record at `debug` level to the desktop log. Endpoint headers, passwords and tokens are never
  read into it; the endpoint is named by host and port only.

## Rendered page (isolated / not-desktop), captured from the built bundle

From `tests/gui_smoke.test.mjs`, `harness({ desktop: false })`, `page.textContent` and the status node:

```
<p role="status" data-kb-sync-access="not-desktop">This Desktop profile cannot change this project's sync settings: this window is not running inside OpenCode Desktop. The board, sync status and conflict review still work here.</p>
<details data-kb-sync-diagnostic=""><summary>Access details</summary><pre>not-desktop · ctx.desktop: this window has no Desktop main process</pre></details>
```

Page text around the status (owner controls absent; repository/branch render as values, not inputs):

```
... Server sidecar
This Desktop profile cannot change this project's sync settings: this window is not running inside OpenCode Desktop.
The board, sync status and conflict review still work here.
Check again Access details not-desktop · ctx.desktop: this window has no Desktop main process
Repository A private GitHub repository dedicated to board data. test/board
Branch main
GitHub account Sign in on the server using the approved GitHub credential helper. Never enter a token here.
Board connection Test the target first. Setup keeps a local backup and asks for confirmation.
Check interval 30 seconds
...
Status off Last successful check — Next retry — Pending changes 0 Conflicts 0 to review
```

No `Test connection`, `Seed`/`Join`, `Disconnect`, `Pause`, `Sync now` or conflict action button is rendered.

## Diagnostic records (no credential)

Command: `npx --yes bun artifacts/temp/kanban-access-record.mjs` (from `plugins/kanban`), exit 0.

```
SAME_MACHINE {"owner":false,"code":"not-same-machine","reason":"This Desktop profile cannot change this project's sync settings: this project's server runs on another computer, so only that computer can change sync settings. The board, sync status and conflict review still work here.","failed":"sameMachine","detail":"expected true; got false for 127.0.0.1:4096"}
NO_ENDPOINT {"owner":false,"code":"no-endpoint","reason":"This Desktop profile cannot change this project's sync settings: Desktop has not registered this computer's own server yet. Wait a moment, then use Check again. The board, sync status and conflict review still work here.","failed":"endpoint","detail":"serverEndpoints.get(\"sidecar\") returned nothing"}
PROJECT_MISMATCH {"owner":false,"code":"project-mismatch","reason":"This Desktop profile cannot change this project's sync settings: this chat belongs to a different project than the selected board. The board, sync status and conflict review still work here.","failed":"projectMatch","detail":"expected project-1; got project-2 for session project project-2 in C:/work/other"}
REFUSED {"owner":false,"code":"session-refused","reason":"The desktop host refused the ownership check: Desktop's own server did not confirm this chat, so writes are disabled rather than failing later. The board, sync status and conflict review still work here.","failed":"response","detail":"HTTP 401 from 127.0.0.1:4096"}
```

The fixture endpoint carries `authorization: Basic Z2hwX3N5bnRoZXRpY2NyZWRlbnRpYWw=`.

Grep of the same output for credential shapes:

```
PS> $hits = $out | Select-String -Pattern "ghp_|github_pat_|gho_|ghs_|ghu_|Bearer|Basic |authorization|token|password|secret|Z2hwX3N5bnRoZXRpY2NyZWRlbnRpYWw" -AllMatches
no credential-shaped match in the records
exit=0
```

`tests/settings_access.test.ts` repeats that scan as an assertion over eight records, including the owner path. It also
feeds an endpoint id of the form `http://user:sekret@127.0.0.1:4096`; the record shows `[redacted]@` and never `sekret`,
so user info in a host-supplied id cannot reach the log.

## Commands and exit codes

| Command (from `plugins/kanban`) | Result |
|---|---|
| `npx --yes bun test` (before) | 282 pass, 0 fail, 1,890 expect, 22 files, exit 0 |
| `npx --yes bun test` (after) | 286 pass, 0 fail, 1,927 expect, 23 files, exit 0 |
| `node --test tests/gui_smoke.test.mjs` (before) | 26 pass, exit 0 |
| `node --test tests/gui_smoke.test.mjs` (after) | 28 pass, exit 0 |
| `npx --yes bun run build` | exit 0 (`dist/gui-experimental.cjs`, 181.06 kB) |
| `npx --yes bun run typecheck` | exit 0 |
| `node scripts/design-check.mjs` | `0 problems`, exit 0 (17 UI files, 102 shipped files) |

The owner path is covered by the unchanged built-GUI test
`native GitHub Sync page uses the Board target, owner IPC and read-only connection testing` (passing): the repository
and branch inputs, `Test connection`, interval select, Pause/Resume and Disconnect all render and write through the
IPC as before.

**Not re-run:** the live private-GitHub round trip (`jtmb/kanban-board-sync`). It needs the owner's credential and
network; the last verified run remains G5/G6 (`docs/planning/operations/ws-kanban-github-sync-g5-20261127.md`,
`-g6-`). No packaged Desktop window was observed in this workstream.

## Limits

- An isolated Desktop profile may still be read-only when the host reports `no-endpoint` or `not-same-machine`; the
  page now names that check and offers **Check again**, but making such a profile writable is a host-profile change
  outside this lane.
- The not-desktop and refused-host pages were rendered from the built bundle against the stub host, not observed in a
  packaged window.

## Changed files

`src/gui/access.ts` (new), `src/gui/main.ts`, `src/gui/settings-ipc.ts`, `src/ui/github-settings.tsx`,
`tests/settings_access.test.ts` (new), `tests/sync_settings.test.ts`, `tests/gui_smoke.test.mjs`,
`dist/gui-experimental.cjs` (build output), `README.md`, `HANDOFF.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`.
`src/destination.ts` and `src/registration.ts` were not touched.
