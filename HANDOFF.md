# Handoff

## 2026-11-30 round-4 review follow-up: normalize move names before screening and writing

The read-only round-3 inventory found a saved, unpaused binding for board `veyracore20261127` in
`jtmb/kanban-board-sync`, but the worker needs attention because that branch still uses the old one-file layout.
At that snapshot, 692 operations were pending; 8 queued move operations across four cards and 15 local move-history
rows across six cards contained `fromName` or `toName`. The shared `main:board.json` had 0 such moves, including in
move-shaped conflict records. No remote writes were made.

Round 4 fixes two remaining boundaries:

- The old single-file commit path now uploads the canonical serialized bytes of the normalized, validated document,
  rather than the original input.
- Queued move-name fields are removed before queue safety screening and replay. Library board files are normalized
  before exact-shape and secret/path checks; the library read returns normalized text. Other unsafe fields still fail.
- Tests pin the exact uploaded bytes, name-only recovery through publish and library read, and rejection of an
  unrelated secret in each boundary.

The shared format remains version 2; `from` and `to` stay intact. Final checks passed:

- `npx --yes bun run verify` from `plugins/kanban`: exit 0; build 46 modules / 184.03 kB, 324 tests / 0 failures /
  2,231 assertions across 26 files, typecheck clean, design check 0 problems.
- `node plugins/scripts/check-plugin-portability.mjs kanban` from the repository root: exit 0, 1 plugin checked,
  0 findings.
- `node scripts/check-docs-links.mjs` from the repository root: exit 0, 267 files and 636 relative links checked.

The full command output is in
[`artifacts/temp/move-columns-round4.log`](artifacts/temp/move-columns-round4.log). The focused regression tests also
passed before the full run. The component's exact `npx --yes bun test` command first hit the known legacy saved-identity
failure (323 pass / 1 fail); an immediate repeat passed all 324 tests / 2,231 assertions. The memory helper reports the
move-compatibility claims active; its one new `source-changed` warning is for the final test-file type correction,
which was checked again by the full run. Nine source-change warnings on other component notes were already present.

**Open / next actions.**

- Build: the component's test script exists, but `.opencode/framework.json` still declares
  `lanes.plugins.test: null` and `verify: null`; there is no `.opencode/project.json` repository check. Add reviewed
  lane and repository commands after this review; this lane does not edit `.opencode/**`.
- Delivery gate: `delivery_check` did not pass because the repository-wide `artifacts/temp` measurement is
  48,488,385,161 bytes (45.16 GiB), above the 21,474,836,480-byte (20 GiB) policy ceiling, with 434,112 files.
  Its ownership cache assigns this session 0 directories and 0 leases. The root scratch owner/Build must inspect the
  policy dry-run and reclaim eligible out-of-lane scratch; this lane did not sweep other sessions' artifacts.
- Memory: the updated reviewed note is applied; its spent proposal remains in per-user state because the edit tool
  returned `Permission denied: edit`. No shell workaround was attempted.

The uncited first- and third-round logs were removed. Second-round evidence remains linked in the historical section.
The removed files' byte sizes were not recorded before deletion.

No remote write, commit, reload, restart, or worktree was used.

## 2026-11-30 review follow-up: move history remains compatible with schema 2

The first move-history implementation projected name snapshots into the shared schema-2 board. That would fail older
validators' exact-projection check. The fix keeps `fromName` and `toName` local; shared documents continue to contain
only the established `from` and `to` IDs. `kanban.get` returns exact IDs (only names are clipped), and GUI history
still shows `Name (id)` using local snapshots or a legacy fallback. The GUI bundle was rebuilt and contains the new
history formatter. Existing boards are not migrated; no service reload or restart was performed.

**Memory.** Reviewed helper proposal was applied as `move-activity-sync-compatibility`; the post-apply `check`
reported the new claims active with no findings. It also reported the nine pre-existing source-changed warnings on
other notes. The task draft under `artifacts/temp` was removed. The spent proposal remains in per-user memory state
because deletion through the permitted edit tool was rejected; no shell workaround was attempted.

**State.** `npx --yes bun test`: 320 pass / 0 fail / 2,196 expectations across 26 files; `npx --yes bun run typecheck`
exit 0; `npx --yes bun run verify` exit 0; portability and docs-link checks exit 0. Full outputs and memory receipts:
[move-columns-round2.log](artifacts/temp/move-columns-round2.log).

**Open.** No code blocker. The task-owned proposal cleanup is blocked by the edit permission refusal at its per-user state
path; see the proposal receipt in the verification log.

**Next:** Parent/Build reviews the compatibility fix and handles the authorized proposal cleanup. No commit, reload or
restart was performed.

## 2026-11-29: a second machine can choose which registered project to join

A fresh draft preview with no configured board ID used to look for its own newly generated ID, find no entry, and
report no remote board — so the normal path was Seed, which registered a second entry for a project the repository
already holds. Preview now presents the registered projects and lets the caller pick one; a Seed with no binding is
refused while the index lists a project.

- **Behaviour.** With no local binding, preview reads `boards/index.json` and returns
  `selection: { required, reason, projects: [{ id, name, file, present, updatedAt }] }`. `required: true` when
  projects are registered; the Settings page shows a **Shared project** picker and hides Seed until one is chosen.
  Choosing re-runs preview with `draft.boardId`, so the saved config carries the chosen board ID and the Join binds
  to that project's board. `bind` refuses a Seed with no local binding while the index lists projects, naming them.
  A configured board ID is unchanged: no selection, no extra reads, and the same silent Join. An absent or empty
  index still Seeds and preview states why in `selection.reason`; a corrupt index refuses in both preview and bind
  instead of being treated as empty. Adding a genuinely new project to a populated repository stays the explicit
  `register` entry point.
- **Files.** `src/sync/layout-remote.ts` (`catalog()` with `absent | empty | listed | legacy | unreadable`, and
  `updatedAt` on the layout project status), `src/sync/library.ts` (`verify()` reports each file's `updatedAt`),
  `src/sync/bind.ts` (draft `boardId`, the selection result, the Seed guard), `src/sync/schemas.ts` and `src/rpc.ts`
  (`selection` in the preview schema, `updatedAt` in `syncLayout`, `boardId` in the preview draft),
  `src/ui/github-settings.tsx` (the picker). Tests: new `tests/project_selection.test.ts`;
  `tests/layout_wiring.test.ts`, `tests/multi_project_layout.test.ts` and `tests/sync_worker.test.ts` carry the new
  `updatedAt` field.
- **Headless route.** `syncLayout` lists `projects[]` with `{ id, name, file, present, updatedAt }`. `syncPreview`
  with no draft returns `selection`; call it again with `draft: { repository, branch, boardId }` to choose, store the
  returned `config` in `sync.json` (`mode: "join"`), then `syncBind`. A Seed with no binding is refused while
  projects are registered. Exact steps are in
  [Architecture](docs/ARCHITECTURE.md#headless-setup-without-the-settings-page).
- **State.** `bun test` in `plugins/kanban`: 316 pass / 0 fail / 2,183 assertions / 26 files, exit 0 (was 310 pass /
  0 fail / 2,144 / 25); three consecutive runs on the final files. `bun run typecheck` exit 0. `bun run build`
  exit 0 (46 modules, `gui-experimental.cjs` 183.91 kB). `node --test tests/gui_smoke.test.mjs`: 28 pass, exit 0;
  `node scripts/design-check.mjs` 0 problems, exit 0; root `node scripts/check-docs-links.mjs` exit 0.
  One earlier full run hit the known legacy-identity flake in `tests/sync_worker.test.ts` once; that test passed
  alone and in three consecutive full reruns, and no assertion in this workstream touches it.
- **Mutation evidence.** Disabling the Seed guard failed the no-duplicate and unreadable-index tests; making the
  draft ignore `boardId` failed the selection-bind test. Both were restored before the final run.
- **Open.** No live GitHub call or credential was used; the private-repository round trip for the selection flow is
  unverified. No commit or push. `dist/gui-experimental.cjs` is the rebuild `bun run build` produced from these
  sources.

**Next:** Build reviews the selection flow and the Settings picker; the owner picks a project in the packaged Desktop
to confirm the picker renders. Evidence:
[ws-kanban-multi-project-sync-20261129](docs/planning/operations/ws-kanban-multi-project-sync-20261129.md).

## 2026-11-29: the worker and binding now sync through the multi-project layout

`7eb064a` wired the layout into the code that actually syncs: the worker, the binding flow, the server entry points
and the RPC surface. Every read and every write for a wired project now resolves its `boards/<slug>.json` through
`boards/index.json` at an exact head, and a write commits the index and the board file together. Nothing was pushed,
and no live GitHub call or credential was used.

- **Files.** `src/sync/layout-remote.ts` presents one project's layout file as the wire document the sync code
  already understands and turns every write into the atomic layout commit; its `layoutStatus()` is the read-only
  report. `src/sync/worker.ts` builds its remote from `layoutTransport`, `src/sync/bind.ts` seeds through it,
  `src/sync/server.ts` registers, renames, archives, migrates and reports through `boardLibrary`, and `src/rpc.ts`
  exposes the read-only `syncLayout` view.
- **The old single-file publish is unreachable, and asserted.** A commit reaching the wired transport without the
  layout's file list throws `the old single-file publish reached the wired transport`, so a regression fails a test
  instead of quietly writing `board.json` again; the same round trip asserts the old path is never created.
- **State.** `bun run verify` exit 0 in `plugins/kanban`: `bun test` 310 pass / 0 fail / 2,144 assertions / 25 files
  (was 302 / 2,078 / 24), build and typecheck clean, design check 0 problems. At the repository root
  `node scripts/check-docs-links.mjs` exits 0.
- **Docs.** `docs/ARCHITECTURE.md` now describes the shipped wiring and the asserted-unreachable single-file route;
  `docs/TESTING.md` covers `tests/layout_wiring.test.ts` and carries the current counts.
- **Known limitation (real, users will hit it).** Joining an existing project from a second machine resolves by the
  configured board ID. A fresh draft preview has no ID yet, so it cannot choose among several registered projects in
  the repository: it looks for its own newly generated ID, finds no entry, and reports no remote board. Seed on the
  first machine, reconnecting a saved connection, the explicit migration, and settings that already carry a
  registered board ID all work. Choosing a project from `boards/index.json` during preview is a UI decision that has
  not been made.

**Next:** Build reviews the wiring and decides the preview project-picker question above; the private-repository
round trip is still unverified for the new layout because no live call was made. Evidence:
[ws-kanban-multi-project-sync-20261129](docs/planning/operations/ws-kanban-multi-project-sync-20261129.md).

## 2026-11-29: multi-project sync layout — one repo, one file per project

The shared-board design changed from one `board.json` per branch to one repository with `boards/index.json` and
`boards/<slug>.json` per project on the default branch. Implemented and tested locally; **nothing was pushed**.

- **Rules.** Slugs are lowercase, hyphenated and stable; collisions get `-2`, `-3`, never an overwrite; a rename keeps
  the slug and only an explicit `migrateSlug` moves the file. Deletion archives to `boards/archive/`. A write carries
  the branch head and the document `version`; either mismatch refuses with `version_conflict` and nothing is
  overwritten. Index plus board are one atomic commit. An old per-branch `board.json` is reported as `legacy_layout`
  and only `migrateLegacy` copies it; the old branch is left untouched.
- **Files.** `src/sync/layout.ts` (pure rules), `src/sync/library.ts` (codec and repository operations),
  `GitHubTransport.commit` now takes 1–64 file additions, `tests/multi_project_layout.test.ts` (11 tests),
  one new transport test. `docs/ARCHITECTURE.md` and `docs/TESTING.md` document it.
- **State.** `bun test` 302 pass / 0 fail / 2,078 assertions / 24 files, exit 0 (was 289 / 1,948 / 23).
  `bun run typecheck` exit 0. `bun run build` exit 0. In that run `bun run verify` exited 1 only at the design check.
- **Design check.** `node scripts/design-check.mjs` reported two runtime-assumption findings in `setup.md` (lines 10, 55):
  the guide named the package manager as though it were always installed. That file is untracked and belongs to the
  concurrent plugin README/setup workstream, which owns it. The workstream fixed it to probe the runtime with
  `npx --yes bun` and keep Bun optional; the check now exits 0. No finding named a file changed here.
- **Open.** The worker and bind flow were switched to the layout in this same commit — see the wiring entry above for
  the shipped path, the test that asserts the single-file route unreachable, and the preview limitation. No live
  GitHub call or credential was used, so the private-repository round trip is unverified for the new layout.

**Next:** Build decides whether to fix `setup.md` (owner: the README/setup agent). The worker wiring for
`boardLibrary` landed; the wiring entry above carries its state and its open question. Evidence:
[ws-kanban-multi-project-sync-20261129](docs/planning/operations/ws-kanban-multi-project-sync-20261129.md).

## 2026-11-29: ownership check read the session id off the wrong level

The main-process owner check took `id` from the top level of `GET /api/session/<id>`, but the host returns
`{ data: <session> }` — the shape its own generated client reads. It therefore compared `undefined` with the chat id
and refused the **owning** chat as a different one, which made the GitHub Sync pane read-only and removed Seed, Join,
Test connection, interval and pause.

- **Fix, committed `182c94c`.** `src/gui/main.ts` and `src/gui/access.ts` unwrap the envelope and still accept a bare
  session object. Three cases are pinned: same chat → `owner`; different chat → `session-mismatch` with both ids; host
  cannot name the chat → the new `session-unidentified`.
- **It fails closed.** An absent id never authorises a write, because the route is addressed by id and
  project/directory cannot distinguish a foreign chat. A mutation that disables the comparison fails two tests.
- **Evidence.** `bun test`: 289 pass / 0 fail / 1,948 assertions / 23 files. Natively in a private 2.4.2 profile,
  `Test connection` reported a private repository and verified write access, and **Seed through the dialog** moved the
  remote to commit `63155dd7` with `board.json` `15519086…` at 473 bytes; the earlier field-level round trip was
  `0816c669` → `ee10b526` and a join pulled with commits still 3.
- **Pinned revision.** `4bbaa2f` with tree digest
  `2da28fc3119c6733a74bbdf40e5f8dd66686fce779030cbf7acc3fe92a6bfbe0` over 123 tracked files and bundle sha256
  `c454b2b99565fa8d3abfa4455152d359e1f6fdea4a62050f85563bab1588ede8` at 181,627 bytes. `4bbaa2f` is the
  three-package revision pin; `182c94c` is the ownership fix contained inside it, not an alternative to it.

**Open.** The settings row renders only after a remount; a live id-mismatch cannot be produced from the UI (the page
names one chat and the host echoes the path id), so that branch rests on the unit test and the mutation check. The
fixture repository `jtmb/kanban-roundtrip-g4s-20261129-024604` still exists because deletion demands GitHub sudo
re-authentication, and `gh`'s token was deliberately not widened.

**Next:** Build re-runs `bun test` (289 pass / 0 fail / 1,948 assertions) and the packaged-Desktop check on the
pinned revision `4bbaa2f`, then decides the fixture repository's fate. It can only be deleted with GitHub sudo
re-authentication, and `gh`'s token must not be widened. No commit, service restart or permission change happened in
this workstream.

## 2026-11-28: settings ownership denials are named, recorded and read-only by design

The main-process owner gate no longer rejects with a bare error. `opencode-kanban.settings` has a read-only `access`
method that answers `owner` or a structured reason record, so a non-owner/isolated profile and a refused host call no
longer both surface as `[plugin] opencode-kanban [object DOMException]`.

- **Which situation it is.** `src/gui/access.ts` owns the codes and one sentence each. The page separates "This
  Desktop profile cannot change this project's sync settings" (`not-desktop`, `not-sidecar`, `no-endpoint`,
  `not-same-machine`, `endpoint-id`, `session-mismatch`, `project-mismatch`) from "The desktop host refused the
  ownership check" (`session-refused`, `session-unreachable`, `host-unavailable`), states that the board, sync status
  and conflict review still work, hides the owner controls, and offers **Check again**.
- **The record names the check.** `inspectAccess` (`src/gui/main.ts`) fills `failed` and `detail` with the compared
  values (`sameMachine`, `endpoint.id`, HTTP status, session/project ids and directories, host:port). Main writes the
  same record at `debug` level to the desktop log. Headers, passwords and tokens are never read into it; the endpoint
  is named by host and port only.
- **Read path stays usable.** In a denied profile the Connection, Connect, Automatic sync and Status and recovery
  sections still render from the server RPC; repository/branch are values, not inputs. No ownership button is shown.

**State.** `npx --yes bun test`: 286 pass / 0 fail, 1,927 assertions, 23 files, exit 0 (was 282/0, 1,890, 22).
`node --test tests/gui_smoke.test.mjs`: 28 pass, exit 0 (was 26). `npx --yes bun run build`: exit 0.
`npx --yes bun run typecheck`: exit 0. `node scripts/design-check.mjs`: 0 problems, exit 0. Evidence and the rendered
text: [ws-kanban-access-reason-20261128](docs/planning/operations/ws-kanban-access-reason-20261128.md).

**Open.** The live private-GitHub round trip was not re-run (it needs the owner's credential and network); the last
verified run remains G5/G6. An isolated profile can still be read-only when the host reports `no-endpoint` or
`not-same-machine`; making it writable is a host-profile change, not this lane. No packaged Desktop window was
observed.

**Next:** Build re-runs the packaged Desktop check on a second profile and decides whether the host should register
`sidecar`/`sameMachine` differently there. No commit, service restart, GitHub write or permission change happened.

## 2026-11-28: duplicate project ids for one directory — directory-first comparison

The registration fix worked and exposed the next layer: `crazy-racer` has **three** host project rows for one canonical
directory (`402ea59d…` on the chat, `d3a0a3a9…` on the fresh instance, plus `baa206d1…`), so the id comparison still
refused a chat in the same project. The guard is not relaxed: the canonical directory is now the first comparison.

- **Accept by directory, never by a different directory.** A chat whose id differs is accepted only when
  `sameDirectory()` matches the instance's canonical directory; a different directory still refuses exactly as before.
  A same-id session in a different directory remains the documented worktree rule (one project, several directories,
  one board), so the "different directory refuses even when ids match" mutation applies to the picker, not to
  Kanban's worktree path.
- **Storage stays per chat-project.** The board key is still `boardProjectKey(chat.projectID, chat.directory)`, so the
  duplicate ids keep separate keyspaces; a write under the chat's id is not readable under the instance's id.
- **The diagnostic names the cause.** `matched: directory — same canonical directory, different project id`, then the
  host's project rows for the directory (id, created, active) and a duplicate verdict. The duplicate is a host data
  problem, not a comparison guess: the `project` table has no unique worktree key; all three rows store the identical
  `worktree` string, the `worktree` table has one identical row per project, `project_directory` is empty, and the
  same pattern exists for non-OneDrive paths (`.config/opencode`, the `Temp/kanban-live` fixtures). Rows appear in
  restart-like clusters and older chats keep the older id, so a reload/re-initialisation is the trigger.

**State.** `npx --yes bun test`: 282 pass / 0 fail, 1,890 assertions, 22 files, exit 0. `node --test
tests/gui_smoke.test.mjs`: 26 pass, exit 0. `npx --yes bun run typecheck`: exit 0. `node scripts/design-check.mjs`:
0 problems. Orchestration suite: 269 tests (268 pass, 1 skipped), exit 0.

**Open.** The host row creation cannot be fixed from a plugin; the diagnosis is the product output. A packaged Desktop
click-through of the new diagnostic was not run.

**Next:** Build decides whether the host duplicate rows should be cleaned up or deduplicated in the host; the plugin
now works with either row and states the problem. No commit, restart, config or permission change happened here.

## 2026-11-28: cross-project chats get an actionable registration refusal plus a diagnostic

A chat in another project (`crazy-racer`) hit Kanban's unchanged identity guard and received the circular "Reopen
this chat in that project" text. The guard still refuses, and the board is still keyed by the verified chat's
project. What changed is the product:

- **Refusal is actionable.** The server builds the message where the chat is verified and the package path is known.
  It names both projects and directories, the chat project's `opencode.jsonc`, both `{ "package": ... }` entries
  (the host's configured source when listed, else this package and the sibling kanban package, else their names)
  and the reload. `src/registration.ts` owns the text; `src/destination.ts` only rewrites a bare old-server message,
  without the circular advice.
- **One-click diagnostic.** New read-only `diagnose` RPC (`src/rpc.ts`) plus a **Diagnose** button on the error
  screen (`src/ui/panel.tsx`, `src/ui/controller.ts`). It reports the chat's and the bound instance's project IDs and
  directories, the derived board keys, the failed comparison and the host's plugin listing for the chat's project.
  No tokens or secrets are read.
- **Registration path proven on a scratch project.** `tests/registration.test.ts` binds the real server plugin to a
  project under `artifacts/temp/kanban-registration/`, reads and writes its board, and proves a foreign chat is
  refused with no `board.<other-project>` key created. Mutation check: with the guard disabled the test failed
  (`Received value: { projectID: "other-project", doc: null }`); restored, it passes.

**State.** `npx --yes bun test`: 276 pass / 0 fail, 1,849 assertions, 21 files, exit 0. `node --test
tests/gui_smoke.test.mjs`: 26 pass, exit 0. `npx --yes bun run typecheck`: exit 0. `npx --yes bun run build`:
exit 0. `node scripts/design-check.mjs`: 0 problems, exit 0. Orchestration suite: 245 tests (244 pass, 1 skipped),
exit 0.

**Open.** The host's `plugin.list` for a location is the only presence signal; if it fails the diagnostic says
`unknown`, never `missing`. A packaged Desktop click-through was not run, and the real `crazy-racer` project
config was not modified (that is the owner's repository).

**Next:** Build verifies the packaged Desktop refusal/diagnostic on the next reload. No commit, restart, config or
permission change happened in this workstream.

## 2026-11-28: RPC destination fixed to the session's own directory

A real project's Board showed `Board unavailable: The selected session does not belong to the RPC destination
project.` The panel sent `projectLocation()` (`session.project.worktree` first) as the RPC destination, but the
server compares the project the **destination directory** resolves to with `session.projectID`. When those differ
(worktree, stale project record or the `global` sentinel worktree `/`), the check correctly refuses. Live read-only
RPC on `127.0.0.1:28894` confirmed the mechanism: the scheduling session
(`ses_df9b861baffecUvaijCeQGR05s`, `projectID 100c0521...`, `location <repo-root>/plugins/scheduled`) returns 200
at both its worktree and its own directory, while a monorepo session aimed at `<repos>/xbox-revival-project` or
`<home>/Scheduled` returns HTTP 400 with that exact message. The reported refusal itself did not replay
(same project at both scopes); fixtures prove the renderer defect. Details and the table are in
[the status evidence](docs/planning/operations/ws-kanban-github-sync-status-20261127.md#2026-11-28-rpc-destination-is-the-sessions-own-directory).

The panel, GitHub status control, Project menu/All-boards override and GitHub Sync picker now send
`session.location.directory` (new `src/store.ts` `sessionDirectory`, new `src/destination.ts` plan) while grouping,
labels and the picker key stay on the project scope; worktrees of one project still share one board through the
`projectID` key, and `global` sessions key by their own path. A refused first read retries once with the project
scope, then shows one message naming this chat's project. The server identity check is unchanged.

**State.** `npx --yes bun run verify` exit 0: build 44 modules / 172.19 kB, `266 pass` / `0 fail` / 1780
expectations across 19 files, typecheck 0, design check 0 problems. `node --test tests/gui_smoke.test.mjs` exit 0
with 26 passed. Bundle SHA-256
`B98EFC6110B1FD023383F8269E700F84811EEEE2252D53F6FF996777987733D8`.

**Open.** A stale renderer session whose own directory is also stale still cannot open the Board; it now shows the
actionable message. The reported "scheduled" panel was not replayed in the packaged Desktop.

**Next:** Build runs the packaged Desktop check on this bundle. No commit, push, service restart, config or
permission change happened in this workstream.

## 2026-11-28: docs refresh — picker source, server identity, isolated-profile limit

Documentation only. No source, test, config, plan or memory file changed. README, this handoff, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#server-sync-lifecycle) / [docs/TESTING.md](docs/TESTING.md) now record
four verified facts:

- **The GitHub Sync project picker comes from open session tabs.** `src/ui/github-settings.tsx` builds its
  choices from `ctx.sessions.list()`, so a project is offered only after one of its sessions is open as a tab.
  A project with no open tab cannot be chosen in the picker; the Board shortcut passes its own target.
- **A server display name is not the RPC identity.** This machine's built-in server displays `DESKTOP-MLO1JLU`;
  the server id used by the owner's RPC probe is `sidecar`. The main-process owner check rejects any other id,
  so settings and RPC code must use the id, never the display name.
- **Isolated Desktop profile limit.** In a separate Desktop profile, selecting the project can leave
  Settings → Kanban → GitHub Sync read-only because the main-process `verify` rejects the request. The renderer
  log is `[plugin] opencode-kanban [object DOMException]`. It is not caused by server identity and not by
  `ctx.desktop`; a normal owner profile is unaffected. This is an observed limit, not a fix.
- **Verified state.** Component suite 258 pass / 0 fail (1,756 assertions), 23 built-GUI tests, design check
  0 problems, and a real private-GitHub round trip on `jtmb/kanban-board-sync` (seed, both-way sync, conflict
  recovery, restart exactly-once).

`node scripts/design-check.mjs` from `plugins/kanban` exited 0; its final line was `0 problems` (17 UI files
scanned). The shipped-file count moved between runs while other work was landing in the tree, so this entry
quotes the exit code and final line, not that count. This is the only command run for this docs change; the
suite counts above were not re-run in this workstream.

**Open.** The read-only pane in an isolated Desktop profile is native behaviour that still needs a packaged-build
reproduction and a decision; there is no relay or webhook.

**Next:** Build re-runs `npx --yes bun run verify` and the packaged Desktop checks on these docs. No commit,
service restart, GitHub write or permission change happened in this workstream.

## 2026-11-27 (test stability): worker clock waits for an observable idle signal

The sync-worker fake clock no longer gives asynchronous filesystem work a fixed 20 ms settle budget.
It advances injected time, wakes due sleepers and waits for every tracked worker's `idle()` promise;
the normal path has no wall-clock delay. A 4-second guard fails with the fake-clock time if that signal
never arrives. Intentionally blocked transport checks advance time without flushing and wait for the
specific head request to start. The old 50-turn pending-queue drain was removed without changing its
commit or board assertions, and the legacy-identity assertions are unchanged.

**State.** Five consecutive `npm exec --offline --yes --package=bun -- bun test` runs each exited 0 with
`258 pass`, `0 fail`, `1756 expect()` calls. The focused worker file exited 0 with `24 pass`, `0 fail`,
`317 expect()` calls in 1.271 seconds. Typecheck exited 0. `node --check dist/gui-experimental.cjs` exited
0 and the bundle SHA-256 remains
`befe3b5021e68f63122b06d05493214ba876f35554bc3b806756a374afb53530`.
See [test-stability evidence](docs/planning/operations/ws-kanban-sync-worker-determinism-20261127.md).

**Root-cause limit.** The named legacy-identity test does not use the fake clock and its reported failure
was not reproduced here. The shared clock's fixed budget was a real timing dependency, already recorded
for the peer-change test; this change removes that dependency but does not claim a proven cause for the
unreproduced legacy-test failure.

**Open.** Local acceptance is complete. Packaged Desktop and live GitHub behavior were not exercised.

**Next:** Build reviews the additive worker `idle()` signal and the test-only clock tracking. No service
restart, real GitHub write, bundle rebuild or source commit happened in this workstream.

## 2026-11-27 (later): transient read race no longer warns

A publish-time read race was briefly shown as `needs-attention` with “The GitHub binding, history, response, or
board is unsafe.” while a check read the head or document just after our own commit or during a peer's publish.
The worker now retries an `unsafe` read twice (250 ms, then 500 ms) with fresh ETags, holding the spinner so a
recovered race emits no `syncChanged` event at all; the success path only moves `lastCheckAt`. Wrong repository
id, `private=false`, a missing branch or file, schema mismatch, corrupt/oversized documents, binding mismatch
and a race that repeats past the two retries still produce one `needs-attention` event with the existing
message. No publish is retried, so an accepted commit is never duplicated. See
[seventh evidence](docs/planning/operations/ws-kanban-github-sync-status-20261127.md#2026-11-27-later-a-transient-read-race-is-not-an-attention-state).

**State.** `npx --yes bun run verify` exit 0: build 43 modules / 170.99 kB, `258 pass` / `0 fail` / 1756
expectations; typecheck 0; design check 0 problems. `node --test tests/gui_smoke.test.mjs` exit 0 with 23
passed. The GUI bundle is unchanged at SHA-256
`befe3b5021e68f63122b06d05493214ba876f35554bc3b806756a374afb53530`.

**Open.** The live 23:04Z incident was not replayed against GitHub; the race is proven with scripted transport
answers only. Real read-replica and ETag timing stays a live check.

**Next:** Build runs the packaged Desktop check on the same bundle. No source commit, service restart or real
GitHub write happened in this workstream.

## 2026-11-27: Icon-only sync status and silent conditional watcher

The Board header no longer prints “GitHub sync: … · … pending · … conflicts  Sync now” or rewrites text on every
check. It shows one compact icon: a muted GitHub mark when connected, paused or off; a spinner only while a real
request is in flight; a warning mark plus a positive conflict count when a person is needed. The tooltip and
accessible name describe the state, and clicking opens Settings → Kanban → GitHub Sync. Sync now, pending counts,
last-check times, cadence and conflict review stay in Settings; the Board gear and the 320/500/790 px layout are
unchanged.

The worker is now a silent conditional watcher. It sends `If-None-Match` for the branch head and document; a 304
does no decode, store write or status event, and only a head/ETag change pulls. `x-poll-interval` raises the idle
floor, errors back off from 5 seconds to 5 minutes, and local writes still wake the same worker. New connections
default to 60 seconds; the 15/30/60/120/300 presets remain the minimum idle spacing. `syncChanged` is emitted only
on state, pending-count, conflict-count or message transitions, never on a new timestamp. See
[sixth evidence](docs/planning/operations/ws-kanban-github-sync-status-20261127.md).

**State.** `npx --yes bun run verify` exit 0: build 43 modules / 170.99 kB, `253 pass` / `0 fail` / 1693
expectations, typecheck 0, design check 0 problems. `node --test tests/gui_smoke.test.mjs` exit 0 with 22 passed;
`node --check dist/gui-experimental.cjs` exit 0. Bundle SHA-256
`befe3b5021e68f63122b06d05493214ba876f35554bc3b806756a374afb53530`.

**Open.**

- Packaged Desktop observation of the icon, tooltip and 320/500/790 px geometry is still the owner's live check.
- Real GitHub ETag/304 behaviour was not exercised; the transport is covered only by scripted replies.
- An unchanged check is two small REST calls (repository metadata plus the conditional ref), not a webhook.

**Next:** Build should run the packaged Desktop check on this bundle and confirm the Board icon opens the native
GitHub Sync page. No real GitHub call, service restart or source commit happened in this workstream.

## 2026-11-27: G7 docs and operability

The GitHub Sync documentation is complete on the current files. README now has a plain **Joining from another
computer** procedure (same build, own GitHub account and granted repository access, Settings → Kanban → GitHub Sync,
Test connection, backup then Join not Seed, shared counts, Connected or resume), the shared-versus-local split, the
safety rules (no relay server, private repository only, deletion keeps commit history, never copy `identity-*.json`
between active servers, schema 2), how to restore a local backup and how to disconnect. Architecture documents the
per-platform settings folder and `OPENCODE_KANBAN_HOME` override, the Desktop-main IPC writer with server-only
reads, the Seed/Join/backup/restore flow, interval presets, cooldown persistence, the 2,000-ID receipt window with
`receipt_window_full`, schema 2, the clone/restore identity rule, and a headless route (settings file with
`mode seed`/`join`, then RPC `syncPreview`/`syncBind`). Testing names the live two-server proof commands and its
limits. See [G7 evidence](docs/planning/operations/ws-kanban-github-sync-g7-20261127.md).

**State.** No source changed. `npx --yes bun run verify` exit 0: build 0, `247 pass` / `0 fail` / 1642
expectations, typecheck 0, design-check 0 problems. `repo_memory.py check plugins/kanban` exit 0 with the six
`github-sync-*` claims active.

**Open.**

- The reviewed memory note `github-sync` now warns `source-changed` for `docs/ARCHITECTURE.md` (it was recorded
  before this docs edit). The curator should re-apply the note; no hand edit was made.
- Native Settings discovery, the Board shortcut, layout, authorization and persistence still need the owner's
  confirmation on the packaged Desktop build.
- G5 proved no GUI panel; the other developer's machine, account access and invitation remain outside scope.

**Next:** Build runs the G8 final-build checks on these files and records the plan's close; the owner confirms the
native Desktop window. No real GitHub write or service restart happened in G7.

## 2026-11-27: Fourth review fixes

Restored copies check GitHub's exact receipts before changing queued IDs, so a lost reply cannot bring back
a card a peer deleted. A full 2,000-ID receipt window stops publishing without dropping edits. Windows
device paths are omitted, GitHub cooldowns survive location closure, and old shared-board files get an
explicit unsupported-format message. See [fourth review evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-fourth-review-fixes).

**Next:** Build should declare lane and repository checks in the framework manifest, review the exact-ID
and fail-closed format rules for component memory, then run the separately authorized packaged Desktop and
two-server GitHub proof. Those live checks and old-format migration remain open. Do not overwrite an
unsupported remote file to resume sync.

## 2026-11-27: Third review fixes

The server now keeps an installation-owned copy ID separate from the board store. A copied store
preserves its queued edits when it takes the destination ID. Sync retries edits not confirmed by
GitHub's shared document; a competing edit with the same sequence no longer counts as proof.
Path screening checks four encoding rounds without changing ordinary routes such as `/users/alice`.
See [third review evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-third-review-fixes).

**Next:** Build should declare the lane and repository checks in the framework manifest and review the
candidate for the separately authorized Desktop and two-server GitHub checks. This review did not run
either live check. A schema 1 document needs a separate migration review; do not overwrite it to resume sync.

## 2026-11-27: G4S native GitHub Sync settings

The Board shortcut opens native GitHub Sync settings for its project. The built-in Desktop server has a local
owner writer; remote selections show read-only status. Seed and Join use an exact-head preview and local
backup. Disconnect retains the board, pending queue and history. A different target is refused while the old
history is retained; reconnect to the same target to resume.

**Next:** Build needs to record a lane check and repository verification in the framework manifest. The owner
still needs to confirm the packaged Desktop window (Settings search, shortcut and original gear, layout,
authorization and persistence) on the candidate. Installed-server activation and separately authorized real
GitHub and two-server proof remain open. See [G4S evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-g4s-native-github-sync-settings).

## 2026-11-27: Second review fixes

The server saves its own copy ID on the first bind; identical settings files no longer cause two servers to
drop each other's first edits as duplicates. Both the publication filter and remote reader catch machine paths
encoded once or twice. See [second review evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-second-review-fixes).

**Next:** Build continues native settings and the separately authorized installed-Desktop and real-GitHub
checks. This review uses only local fixtures and does not close those checks.

## 2026-11-27: G4 worker and Board controls

The server plugin starts one worker per host project when its location loads, even without a panel.
Panel and agent writes wake the same worker. The Board shows status, counts, retry timing and conflict
review. See [G4 evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-g4-server-worker-and-board-controls).

**Next:** Build/G4S adds the native owner-only writer and confirmed setup flow. Build must verify that the
installed server activates the selected project without opening a panel (especially a project the host
loads lazily), and check real Desktop geometry, service credential access and private-target behavior.
No real GitHub connection or service restart was attempted.

## 2026-11-27: G1/G2 review fixes

Join refuses IDs already used by the shared board. Undo cancels only the last unsent batch and cannot bring
back a peer-deleted card. The publication filter checks machine paths inside links, and competing column
reorders preserve the first accepted order. See [review evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-review-fixes).

The G4 worker uses `preparePublish` and checked checkpoints; the second review above supersedes how Join gets
its copy ID. This review did not exercise a live repository or service.

## 2026-11-27: G3 private GitHub transport

The unconnected adapter verifies repository identity and privacy, reads an exact commit, and publishes only if
the branch still points to the expected commit. The scripted suite covers lost replies, replay, and unsafe
responses without using a real repository. See [G3 evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md#2026-11-27-g3-private-github-transport).

**Next:** Build wires the worker and owner-only setup. Keep the last good local copy on errors, check that a
new head extends the saved head, and read back before retrying a write. Live helper, private target,
and two-server proof remain open; no GitHub connection or service restart was attempted in G3.

## 2026-11-27: GitHub sync storage and merge groundwork

G1/G2 add one-write storage for board plus pending changes, an explicitly bound project record, and a guarded
shared-data merge. Neither the worker nor a configuration route is installed. See [Architecture](docs/ARCHITECTURE.md#shared-board-foundation-no-network-or-settings-exposed-yet)
and [G1/G2 evidence](docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md).

**Next:** Build wires the transport and single worker to the checked head and exact operation receipts. The owner-only
setup route, private-repository verification, real dual-server proof, and size/retention limits remain outside G1/G2.

## 2026-11-26: panel-width header, toolbar and board fix

The side-panel shell now responds to the panel's own measured width (`ResizeObserver` in
`src/ui/layout.tsx`; breakpoints in `src/ui/responsive.ts`). Below 600px the header actions move to their own
row so the Board title, project name and actions cannot crush each other; below 740px the tab toolbar moves
under the tab row, keeping the underline aligned; below 430px the search field takes a full row. Tab labels
stay on one line (`All boards` no longer wraps), and the shared `HeaderBar` wraps long card titles and
metadata instead of truncating them. Below 560px the board changes from the horizontal kanban grid to one
full-width column per status, stacked vertically, so Todo through Done stay visible without horizontal
panning; long column names and card titles wrap, and drag auto-scroll follows the vertical stack. At 560px
and wider the horizontal grid returns; its list is `width: 100%` with `min-width: 240px × columns + 16px ×
gaps` (1008px for four columns), so a very long card title wraps inside its column instead of inflating the
board's max-content width. Horizontal overflow remains only when the panel is narrower than those intended
column minimums. The wide (>=740px header/toolbar, >=560px board) layout is preserved.

Regression coverage: `src/ui/responsive.test.ts` maps ~400px, ~790px, the board-stack boundary, the
1008px/four-column minimum and invalid widths; the GUI smoke test resizes the same mounted panel 400 -> 640
-> 790 and checks the header, every tab, Inbox `(12)`, search/filter/group controls and a long detail title,
then 320 -> 500 -> 790 -> 1200 for the board: full-width stacked columns, all four statuses, swimlane groups,
long column/card labels, and a wide list bounded at `width: 100%` / `min-width: 1008px`. Commands and status
are in [TESTING.md](docs/TESTING.md); the tracked `dist/gui-experimental.cjs` was rebuilt.

**Blockers:** none. `node scripts/design-check.mjs` exits 0 after the B1 evidence file's two pre-existing
portability findings were reworded to `npx --yes bun` and `location[directory]=<project-root>`; no factual
result changed. happy-dom has no layout engine, so measured geometry at 320/400/500/790/1200px remains the
live Desktop check.

**Next:** the parent runs the final repository check and the geometry probe against the built bundle.

## 2026-11-25: B1 delivered - server board and agent tools live

The server owns one versioned board per project (`board.<projectID>` in plugin KV). The panel reads and
writes through plugin RPC, listens for the `changed` event, and uploads a populated legacy board once even
when an agent wrote first. Board RPC binds the supplied session to the host destination project. The six
direct tools (`kanban.list/get/create/update/comment/move`) resolve project and author from the calling
session, assert `kanban.<tool>` on `project:<id>`, and require a marked path- or URL-bearing delivery comment
from the exact moving session before Review or Done. The storage decision is recorded in
`docs/memory/board-on-server.md` (origin `user-instruction`).

**B1 delivered 2026-11-25 (owner-authorized shared restart at 17:15 UTC).** `opencode-kanban` is active with
server, rpc and gui; `kanban.create` produced `mwwegy4e-0-s6kj4u` and the already-open panel showed it without
reload; a panel comment `panel-edit-1733` was returned by `kanban.get` and by RPC `read` at `version: 2`; the
move gate refused Review before a delivery comment and accepted it after. Final suite on the current files:
159 pass / 0 fail / 390 expectations, typecheck 0, build 0 (`134.74 kB`, SHA-256 `3ec3466d...`), design-check
0 problems. Details: [B1 evidence](docs/planning/operations/ws-build-framework-b1-20261125.md).

**Host limits found.** `POST /api/location/reload` reuses the cached module instance, so a corrected
`src/server-store.ts` kept failing as `Export named 'importLegacyIntoExisting' not found` until a fresh
process (service restart) loaded it. Live cross-project refusal against a second live location was not
exercised (the foreign location exposed no Kanban RPC); that path stays covered by the unit tests.

**Open.** Verify upload-once/merge on a real populated board when one exists (this project had none; the two
legacy rows on disk are smoke-test fixtures and are left untouched).

## 2026-11-23: K1 agent lookup not shipped

OpenCode Desktop 2.4.1 keeps the canonical board in Desktop-only `drafts.sqlite`, while the server
plugin API reads the server's separate plugin KV store. Existing Desktop board rows decoded through
the panel read path; an isolated server probe missed those keys and confirmed the separate KV backend
with a non-board control. No supported bridge was found, so no lookup tools or secondary store were added.
See [storage parity evidence and repro](docs/ARCHITECTURE.md#agent-lookup-storage-parity). K1's
Desktop/tool parity acceptance remains unmet.

## 2026-11-22: initial port

The Veyra (Ingenium) task board (`jtmb/veyra-monorepo@77dc53c`) has been ported to an OpenCode Desktop side-panel
plugin. It is built under the binding plan `~/.opencode/plan/kanban-sidebar-plugin.md`, whose evidence is copied to
veyra-core `docs/planning/`.

- **State:** all views are written. 135 tests pass, typecheck and build pass, and every live check in OpenCode
  Desktop passes. The results are in veyra-core `docs/planning/operations/ws-kanban-20261122.md`.
- **Defects found and fixed during the live checks:**
  - stores disposed with their slot scope (they now open under the setup owner);
  - a stale Undo overwriting later changes;
  - command dialogs closing at once;
  - Ctrl+Alt chords never reaching keybinds (Find card is now `mod+shift+j`);
  - no live cross-window sync (`src/sync.ts`).
- **Canonical upstream:** `https://github.com/jtmb/opencode-kanban` (private). veyra-core `plugins/kanban` is
  changed first, then pushed with `git subtree split --prefix plugins/kanban`.
- **Owner decisions** (planning conversation, 2026-11-22):
  - local per-project storage, with no Ingenium API sync;
  - one board per project;
  - start a session from a card;
  - full feature parity;
  - plugin name `kanban`, with a new private repository.

These decisions are recorded in this component's memory (`MEMORY.md`).

## Next (superseded 2026-11-29)

**Superseded 2026-11-29:** the current next action is in the 2026-11-29 section at the top of this file — re-run
`bun test` (289) and the packaged-Desktop check on pinned revision `4bbaa2f`, then decide the fixture repository's
fate. The two notes below were written on 2026-11-22 and are kept as history, not as the next step.

- Watch whether the host ever reserves Alt+Arrow ahead of the focused card. The card menu is the documented
  fallback.
- A top-level sidebar entry needs a host API that 2.3.2 does not have.
