# 2026-11-27 — Kanban GitHub sync: G6 first-computer cutover and join proof

Status: **PASSED for the steps below**, with the limits listed at the end. The owner's real board was
backed up and seeded once into the private data repository, and a second, isolated profile joined the same
logical board without publishing its own local task.

- Target: `jtmb/kanban-board-sync`, repository ID `1474817066`, **private** (re-checked after every step).
- Board branch `main`, document `board.json`, shared board ID `veyracore20261127`, interval 30,000 ms.
- Owner project key: `100c05211bfe2ceef0724159a1a5b1ea4073e680` (resolved from the live service RPC).
- Shared projection fingerprint (canonical, plugin `projectBoard`): `dbab24ab5a4c88f89adcffa2bb7ad39b2a8ea58ccefe4584416d38eb716dae87`.
- No source was pushed, no collaborator was invited, no token was printed, no service was restarted, and
  the isolated test profile never targeted anything but `main` in this data-only repository.

## Method

The running Desktop service (`opencode-cli.exe serve --service`, loopback `127.0.0.1:28894`) was driven
through its own RPC `opencode-kanban.server/*` endpoints. Authentication used the service's local
`service.json` password inside a short-lived script; the value was never echoed, logged or written to a
repo file. One helper script per step was piped to `npx --yes bun` on stdin, so no probe file was created
in the checkout. Projection, fingerprint, config validation, the atomic settings writer and the local
backup writer are the component's own functions (`src/sync/projection.ts`, `config.ts`,
`settings-store.ts`), not reimplementations.

`location[directory]` had to name the **project directory** (`<repo-root>/plugins/kanban`), not the
monorepo root: with the root, every call returned
`board_error: The selected session does not belong to the RPC destination project.` The session's own
`location.directory` is the component directory, and that is what the Desktop sends.

`syncStatus` exposes exactly `state, lastCheckAt, nextRetryAt, pending, conflicts`. It has **no**
`setupBackup` field on this build, so no record-level backup reference exists to record; the backups
below are the ones the plugin writes.

## A. Owner board, read-only

| Item | Value |
| --- | --- |
| RPC `read` projectID | `100c05211bfe2ceef0724159a1a5b1ea4073e680` (expected value confirmed) |
| Local board version | `143` |
| `legacyImported` | `false` |
| Document bytes / SHA-256 | `128007` / `59c10472a9dce5ffc046060368f0525aec34f88d31df02284d85125000980dcc` |
| Ordered columns | `todo` 0 cards/0 comments, `in_progress` 0/0, `review` 0/0, `done` 14 cards/73 comments |
| Totals | 14 cards, 73 comments, 4 columns |
| Shared fingerprint | `dbab24ab5a4c88f89adcffa2bb7ad39b2a8ea58ccefe4584416d38eb716dae87` |
| Quarantine | **0** (`{}`), no suspected secret, no excluded dependency |
| Projection rewrites | 23 texts (checkout-relative or `[local path omitted]`) |
| Local-only exclusions seen by preview | `sessionLinks` 0, `commentSessions` 72, `notifications` 14 |
| Sync state before settings | `state: off`, no bound connection, `syncInfo.retained: false` |

Backup (exact read document, owner-private, outside the checkout):

- Directory: `%LOCALAPPDATA%\opencode-kanban\backups`
- File: `2026-11-27T19-52-17-673Z-v143-1b504ad5-0949-4248-9bd4-0dd979540577.json`
- Size `128007` bytes, SHA-256 `59c10472a9dce5ffc046060368f0525aec34f88d31df02284d85125000980dcc`, source version `143`
- The bind step wrote a second, byte-identical backup at `19:53:43.773Z`
  (`2026-11-27T19-53-43-773Z-v143-6f087640-6a25-4a68-b842-4a41750c08d7.json`, same size and SHA-256).

The raw local document legitimately contains 79 `ses_…` matches, 38 drive-letter path tokens and 15
Unix-home path tokens. The **shared projection** contains none of them; see section B verification.

## B. Owner settings and production seed

Settings written with the component's own validated atomic writer (`writeProject`), then re-read:

- File: `%LOCALAPPDATA%\opencode-kanban\sync.json` (`OPENCODE_KANBAN_HOME` is unset for the live service)
- Envelope: `{"version":1,"projects":{"100c05211bfe2ceef0724159a1a5b1ea4073e680":{…}}}`
- Config: `boardId veyracore20261127`, `repo {id 1474817066, nameWithOwner jtmb/kanban-board-sync}`,
  `branch main`, `path board.json`, `intervalMs 30000`, `paused false`, `mode seed`,
  `replica {name owner-desktop}`; `validateConfig` accepted it and the file round-trips unchanged.

Location reload and activation:

| Step | Result |
| --- | --- |
| `POST /api/location/reload` | HTTP `204`, 1,647 ms |
| `GET /api/plugin?location[directory]=<repo-root>/plugins/kanban` | `opencode-kanban: active` |

RPC `syncPreview` (3,403 ms) returned:

`connected: true`, `private: true`, `account: jtmb`, `writeAccess: verified`,
`head: c63ef758345612def22188ea19a4ae5e5daaeed8`, `remotePresent: false`, `version: 143`,
`localEmpty: false`, `quarantine: 0`, `reconnect: false`,
`local {cards 14, comments 73, columns [0/0, 0/0, 0/0, 14/73]}`,
`excluded {sessionLinks 0, commentSessions 72, notifications 14, rewrittenTexts 23}`.
`rewrittenTexts 23` matches the offline computation, which confirms the service uses the same checkout
for projection and therefore the same canonical fingerprint.

RPC `syncBind` was called **once**, starting `19:53:40.247Z`:

- Immediate reply `19:53:45.896Z`: `state: needs-attention`, message
  `Confirm this board's Seed or Join before enabling sync.` This is the pre-worker snapshot; the worker
  starts on the following reload tick.
- `19:53:47.665Z` `syncing`; `19:53:49.167Z` `connected` with `lastCheckAt` `19:53:48.806Z`,
  `pending 0`, `conflicts 0`.
- `syncInfo` afterwards: `bound: true`, `retained: true`, config unchanged.

Production commit:

| Field | Value |
| --- | --- |
| Commit | `0eb9b91d1b86ff052379095f595f41ed4a1e17d5` |
| Parent | `c63ef758345612def22188ea19a4ae5e5daaeed8` |
| Committer date / message | `2026-11-27T19:53:45Z` / `Seed Kanban board` |
| Document bytes | `122037` |
| `schema` / `boardId` | `2` / `veyracore20261127` |
| Top-level keys | `accepted, board, boardId, conflicts, schema, updatedAt` (exactly) |
| Board keys | `activity, cards, columns, comments, customFieldDefs, links, version` (exactly) |
| Ordered counts | `todo` 0/0, `in_progress` 0/0, `review` 0/0, `done` 14/73 |
| Shared fingerprint | `dbab24ab5a4c88f89adcffa2bb7ad39b2a8ea58ccefe4584416d38eb716dae87` (equal to the backup) |
| Plugin `validateRemote` | accepted (schema 2, boardId, 14 cards, 73 comments) |
| Projection of the remote document | 0 rewrites, 0 quarantined entries, canonically equal to the document |
| Sentinel scan | `ses_…` 0, `/home|/Users|/root` 0, `%USERPROFILE%` 0, `file:///` 0, UNC 0, `notifications` 0 |

The only drive-letter-looking hits in the raw text were JSON `\n` escapes after a colon inside comment
prose (for example a heading ending in `:`); a strict absolute-path scan returned 0 and the component's
own path rewriter found nothing left to rewrite.

No echo commit: `main` stayed at `0eb9b91d…` when re-checked at `19:54:45Z` and `19:55:30Z` (one full
30 s interval), repository commit count `3`, still `private: true`, ID `1474817066`.

## C. Isolated join proof

One private headless server, `opencode-cli.exe serve --hostname 127.0.0.1 --port 48003`, no `--service`,
own state under `%TEMP%\opencode\kanban-g6\join` (home, XDG dirs, `OPENCODE_DB`,
`OPENCODE_KANBAN_HOME`, `OPENCODE_CONFIG_DIR`, `GH_CONFIG_DIR` for the existing CLI login,
`OPENCODE_DISABLE_PROJECT_CONFIG=1`, `OPENCODE_DISABLE_MODELS_FETCH=1`,
`OPENCODE_DISABLE_AUTOUPDATE=1`, random `OPENCODE_SERVER_PASSWORD`). The plugin list was supplied through
`OPENCODE_CONFIG_CONTENT` with the single entry `{package: <repo-root>/plugins/kanban}`, so no checkout
file was edited. `GET /api/plugin` listed `opencode-kanban: active` and no other monorepo plugin.

| Step | Result |
| --- | --- |
| Session / project | `ses_de16b5327ffe2eXJI1XPOPjcnk`, projectID `100c05211bfe2ceef0724159a1a5b1ea4073e680`, empty board |
| Local sentinel created (must not be published) | one card `G6 isolated local sentinel` in `todo`, local version `1` |
| Settings | `mode join`, `branch main`, board ID `veyracore20261127`, `paused false`, replica `isolated-join-profile`, explicit `approval {head 0eb9b91d…, version 1}`; re-read clean |
| `POST /api/location/reload` | HTTP `204`; plugin `active` |
| `syncPreview` | `connected true`, `private true`, `writeAccess verified`, `head 0eb9b91d…`, `remotePresent true`, local 1/0, remote 14/73, `quarantine 0`, `reconnect false` |
| `syncBind` (once) | start `19:58:38.070Z`; `connected` `19:58:43.802Z` (`lastCheckAt` `19:58:42.945Z`), `pending 0`, `conflicts 0` |
| Paused after join | settings rewritten `paused true` (same target, allowed by the writer); status `paused` with the same `lastCheckAt` |
| Joined board | local version `2`, 14 cards, 73 comments, sentinel **absent**, fingerprint `dbab24ab5a4c88f89adcffa2bb7ad39b2a8ea58ccefe4584416d38eb716dae87`, quarantine 0 |
| Pre-join backup on the isolated profile | `2026-11-27T19-58-40-728Z-v1-51ae3680-84cf-40ae-a6ae-53db9452e671.json`, 911 bytes, SHA-256 `123c4911781d049706c462b3223f7df5e3f1cdc89af7534c8831126b9efafb31`, contains the sentinel card |
| Production untouched | head still `0eb9b91d…`, commit count still `3`, sentinel absent from the remote document, `accepted` map empty |
| Disconnect | settings entry removed, then RPC `syncDisconnect`; status `off`; local copy retained (14 cards, 73 comments) |
| Restore (isolated only) | pre-join backup imported into a fresh project on the same isolated server: `uploaded: true`, version `1`, 1 card, byte-identical to the backup (SHA-256 `123c4911…` on both sides) |
| Stop | process stopped; `Get-NetTCPConnection -State Listen -LocalPort 48003` empty (`no listener on 48003`) |

The restore path used the board's own insert-if-absent import into an empty project, because the current
write surface (`mutate`) cannot rewrite an existing board and `upload` intentionally refuses a present
board. That is exactly why the bind-time backup, not a re-upload, is the recovery artifact for a joined
board.

Both profiles resolved the same projectID, so the join maps one logical board through the settings key,
and the sentinel card is preserved in the isolated backup while never appearing on `main`.

## Final state

- Owner: `state: connected`, `pending 0`, `conflicts 0`, `bound: true`, local version `143`, shared
  fingerprint still `dbab24ab…`.
- `main` head: `0eb9b91d1b86ff052379095f595f41ed4a1e17d5`, 3 commits, repository still private.
- The two local document reads around the final check differed only in local-only byte size
  (`127858`/`128007`) with an unchanged version and an unchanged shared projection; no shared field moved.

## Final verification (final files)

`node scripts/design-check.mjs` from the component, then `npx --yes bun run verify`; both exit 0. Unedited
tail of the verify run (its build step regenerates `dist/gui-experimental.cjs` from the current source):

```text
$ vite build
dist/gui-experimental.cjs  170.72 kB │ gzip: 49.01 kB
✓ built in 1.08s
bun test v1.4.5 (a7733435c)
 247 pass
 0 fail
 1642 expect() calls
Ran 247 tests across 18 files. [7.87s]
$ tsc --noEmit
checked 17 UI files and 84 shipped files
0 problems
```

Exit code `0` for `npx --yes bun run verify`, exit code `0` for `node scripts/design-check.mjs`.

## Representative commands

```powershell
# Read the owner board and write the private backup (script piped on stdin, nothing written to the checkout)
npx --yes bun run -   # imports src/sync/{projection,settings-store,paths}.ts and calls RPC read via fetch

# Production commit verification at an exact ref
gh api --hostname github.com -H 'Accept: application/vnd.github.raw+json' `
  'repos/jtmb/kanban-board-sync/contents/board.json?ref=<sha>'

# Isolated instance
opencode-cli.exe serve --hostname 127.0.0.1 --port 48003   # env: isolated XDG, HOME, DB and KANBAN_HOME as above
```

All RPC calls returned HTTP 200 with `output`; `POST /api/location/reload` returned 204; every `gh`
check exited 0; the final listener check exited 0.

## Honest limits

- **No native Desktop window was observed in this step.** Status, preview and bind were read through the
  service RPC; the packaged Settings page and Board shortcut were not inspected here. The owner's Desktop
  is running and reports the binding as `connected`, but this evidence does not include a GUI observation.
- **Both GitHub identities are the owner's account** (`jtmb`). This proves two independent servers with
  separate storage and replica names joining one board, **not** two people's account access. No invitation
  was sent and the developer's machine was not touched.
- **The RPC location is the project directory.** The requested monorepo-root location is rejected by the
  plugin's session/project check; all calls therefore used `<repo-root>/plugins/kanban`, the session's own
  `location.directory`. This is a property of the plugin, not a workaround of it.
- **Bind's immediate status is pre-worker.** `syncBind` replies `needs-attention` with
  `Confirm this board's Seed or Join…` before the worker's next tick; `connected` follows ~7 s later. The
  board was not written twice: one seed commit exists, with parent `c63ef75…`.
- **Isolated config path.** The scratch instance was configured with `OPENCODE_CONFIG_CONTENT` and kept
  its state under `%TEMP%`; the harness denies writes to the repository `artifacts/` directory, so no
  artifact tree was committed and no probe file was added to the checkout.
- **Credential reuse.** The service used the owner's existing authenticated `gh` account
  (`GH_CONFIG_DIR` for the isolated profile). No token or password appears in this file, in board data, in
  the settings file, or in the commit.
- **Conflict-recovery UI not re-exercised here.** G5 covers conflicts; G6 exercised seed, join, pause,
  disconnect and restore only.
