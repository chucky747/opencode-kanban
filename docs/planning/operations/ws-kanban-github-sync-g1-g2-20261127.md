# 2026-11-27 — Kanban GitHub sync: G1/G2 lane evidence

Base revision `dc46bfe`, checked with the working-copy changes. All commands ran from `plugins/kanban`.
The `npx` commands used `npm_config_offline=true` and cached Bun 1.4.5; no network was used.

- **G1:** interrupted writes and acknowledgments reopened with one board edit and one sequence of operation
  IDs. Unconfigured projects had no sync state or sync writes. Two worktree paths resolved to one project
  binding; a separate store stayed independent until an explicit Join, which installed the shared snapshot
  and backed up rather than queued its old board. A local edit made during a simulated request stayed queued.
- **G2:** two isolated stores converged on the same shared fingerprint and conflict IDs after replay.
  Off-clock edits to different fields merged. Same-field/move conflicts kept the first accepted value,
  retained the alternate, and supported guarded recovery. Focused tests covered reorder, deletion, schema
  and link guards, comments/reactions, Undo, session-only delivery proof, path rewriting, and quarantine
  without copying synthetic secrets into projected data or conflict evidence.

| Check | Exit | Result |
|---|---:|---|
| `npx --yes bun test src/sync/storage.test.ts src/sync/changes.test.ts src/sync/projection.test.ts src/tools.test.ts` | 0 | 30 passed, 0 failed; 211 expectations |
| `npx --yes bun test` | 0 | 185 passed, 0 failed across 15 files; 558 expectations |
| `npx --yes bun run typecheck` | 0 | No TypeScript errors |
| `node scripts/design-check.mjs` | 0 | 0 problems |
| `npx --yes bun run build` | 0 | GUI bundle unchanged; SHA-256 `d950c84355c3911538c6335a94e762499a7b29ed31094f2673e1e2f642d9b217` |

These are storage and merge checks with synthetic data, not proof of GitHub transport or two live OpenCode
servers. The worker, UI, rollout and network proof remain with Build. No service restart or Git write occurred.

## 2026-11-27: G3 private GitHub transport

Base revision `dc46bfe` plus working-copy changes. Commands ran from `plugins/kanban` with
`npm_config_offline=true` for the cached Bun runner. The transport used only an injected command script;
zero real GitHub requests or repository/source writes, and no service restart.

- **Exact read and conditional write:** one happy-path publication used 7 scripted commands, including
  the branch-head read, exact-commit raw bytes and blob fingerprint check, repository and branch checks,
  and exactly one mutation with the expected head and one file addition.
- **Faults:** stale head before mutation made 0 mutations; stale head at mutation made 1 attempt and
  0 retries. The accepted-but-lost reply made 1 mutation; read-back recognized 2 accepted operation IDs
  (1 applied and 1 conflicted). Two replays made 0 more mutations. The original snapshot was unchanged
  on failure; the storage suite verified an edit made during publication stayed queued on reconciliation.
- **Fail closed:** the scripted faults cover access loss, public/internal visibility, incorrect ID/name,
  redirects, throttling with delay, timeout, missing branch/file, and rewritten history. Invalid JSON,
  future schema, wrong board ID, oversize data, duplicate IDs, bad links, cycles, and synthetic private
  fields/known-secret formats were refused. Typed errors contained neither synthetic credential nor
  response-body sentinels. A 104-operation batch acknowledged 1 applied and 103 conflicted operations
  while retaining exactly the last 100 conflict records. The checkpoint covers accepted operations
  even when conflict detail has aged out.

| Check | Exit | Result |
|---|---:|---|
| `npx --yes bun test src/sync/github.test.ts src/sync/storage.test.ts` | 0 | 27 passed, 0 failed; 587 expectations |
| `npx --yes bun test` | 0 | 202 passed, 0 failed across 16 files; 1,052 expectations |
| `npx --yes bun run typecheck` | 0 | No TypeScript errors |
| `node scripts/design-check.mjs` | 0 | 0 problems |
| `npx --yes bun run build` | 0 | 32 modules; 138.96 kB GUI bundle, unchanged SHA-256 `d950c84355c3911538c6335a94e762499a7b29ed31094f2673e1e2f642d9b217` |

G3 does not prove the real helper's behavior inside the running service or access to any target. Build must
wire the worker and settings, verify live authentication, and check that a new head extends the saved one
before applying a snapshot. Do not send owner data until the approved private target and live proof pass.

## 2026-11-27: Review fixes

Base `dc46bfe` plus working-copy changes. Commands ran from `plugins/kanban` using cached Bun 1.4.5
with `npm_config_offline=true`. No network, repository creation, service restart, or source commit.

- **Replica IDs:** Join refuses a used ID from either a remote checkpoint or a receipt. A fresh replica
  starts at sequence 1; the scripted publish and acknowledgment kept both the prior and new card.
- **Path exposure:** Ordinary links and prose are kept. Raw and URL-encoded local paths in links are
  omitted or made checkout-relative. Conflict actor and reason text get the same scrub.
- **Undo:** Undo cancels the exact unsent batch; it produces no inverse operation. After a peer's deletion,
  Undo refuses even while this copy's own delete remains queued. A partial receipt and an in-flight send
  also prevent Undo; if a send's outcome is unknown, the sequence stays reserved rather than being reused.
- **Column order:** One operation checks the entire prior order. First accepted wins; identical order is a
  no-op, and the other attempt is recoverable once its original order matches again.

| Check | Exit | Result |
|---|---:|---|
| `npx --yes bun run verify` | 0 | Build: 32 modules, 138.96 kB; 209 pass, 0 fail, 1,095 expectations across 16 files; typecheck clean; design: 15 UI files, 67 shipped files, 23 recognized icons, 0 problems |
| `npx --yes bun test` | 0 | 209 pass, 0 fail, 1,095 expectations across 16 files |
| `npx --yes bun run typecheck` | 0 | `tsc --noEmit`, no errors |
| `npx --yes bun test src/sync/github.test.ts` | 0 | 17 pass, 0 fail, 493 expectations |

Build output was unchanged (SHA-256 `d950c84355c3911538c6335a94e762499a7b29ed31094f2673e1e2f642d9b217`).
The worker remains outside this check. Build must use `preparePublish` before sending and pass verified
checkpoints to Join and reconciliation. The verification script is in the Kanban package, not the monorepo root.

## 2026-11-27: G4 server worker and Board controls

Base `dc46bfe` plus working-copy changes. Checks ran from `plugins/kanban`; the Bun launcher used
`npm_config_offline=true`. All test data, credentials failures, clock changes and network replies were
synthetic. No GitHub call, new repository, source commit, Desktop launch or service restart.

| Check | Exit | Result |
|---|---:|---|
| `npx --yes bun test tests/sync_worker.test.ts` | 0 | 6 passed, 0 failed, 69 expectations |
| `npx --yes bun run verify` | 0 | Build: 34 modules, 146.43 kB; Bun: 217 passed, 0 failed, 1,164 expectations across 17 files; typecheck clean; design: 16 UI files, 74 shipped files, 23 recognized icons, 0 problems |
| `node --check dist/gui-experimental.cjs` | 0 | Bundle syntax accepted |
| `node --test tests/gui_smoke.test.mjs` | 0 | 16 passed, 0 failed |

GUI bundle SHA-256: `2a9f0663a6602e489260569381e1772a66d2019e4c0541e4d2c39df11d0cbf8f`.

- **Startup and one job:** the test runs the server plugin's actual setup and scope finalizer with a stub
  host, temporary owner settings, injected clock and fake GitHub transport. Two worktree locations registered
  the same project; exactly one startup head check at fake 0 ms downloaded a peer card, with no panel or
  status call. The other location stayed live after the first closed, and the last close stopped polling.
- **Panel and agent writes:** the panel write at 0 ms committed at 2,000 ms (nothing at 1,999 ms). The
  real agent tool write at 2,000 ms committed at 4,000 ms. Both cards reached the fake remote, queue empty.
- **Clock and fault behavior:** idle checked at 30,000 ms, with no revision bump. Reload from 30 to 60 seconds
  moved the next check to 90,000 ms with no restart. Pause blocked Sync now; repeated Sync now during a
  pending request added no job. A 42-second rate limit at 94,000 ms withheld the next check until 136,000 ms,
  including after location teardown/reopen. Credential loss and malformed settings preserved the local queue.
- **Reconciliation:** a peer receipt emitted revision 2 to two already-subscribed listeners with zero echo
  commits. A later stale-head attempt and accepted-but-lost reply resulted in two attempts overall, one
  accepted local publication and no third attempt; the local queue cleared from confirmed checkpoints.
  Conflict review rejected an old revision and a successful reapply published a fresh queued edit.
- **Built GUI:** the stub Desktop mounted the bundle with Board settings unchanged. At 320 and 500 px the
  sync control moved into the toolbar; at 790 px it was in the header. Sync now routed to the selected
  project, ignored foreign status events, and disabled for retry. Both already-mounted panels refreshed
  on board and status events. The conflict alternate rendered as text, not markup.

**Still unproven:** actual installed-server startup activation for a project whose location the host has
not yet loaded, event delivery/geometry in packaged Desktop, and real credential and GitHub behavior.
The server cannot seed from the file; it accepts a checked existing remote for an explicitly configured
empty local board. G4S owns confirmed setup for populated local boards and the native owner-only writer.
The worker skips exact-file reads once the checked head matches; the G3 transport is unchanged and does not
add HTTP conditional requests in this item.

## 2026-11-27: Second review fixes

Base `dc46bfe` plus working-copy changes. Ran from `plugins/kanban` with cached Bun 1.4.5 and
`npm_config_offline=true`. Tests used separate in-memory server stores, synthetic board data, and injected
GitHub and host APIs. No network, app or service launch/restart, browser, model call, repository creation,
or source commit.

- **Copy identity:** Two independent stores joined a history with no operation checkpoints using identical
  settings. The pre-fix test lost the second store's card as a replay. After the fix both saved distinct
  server-generated IDs, each started at sequence 1, both first edits were published, and both queues emptied
  at the same shared-board fingerprint. Reloading settings changes the display name without replacing the
  saved ID. A legacy record lacking its ID reports a typed error before bind; rebinding preserves pending
  edits and recovers the original ID when those edits may already have been submitted.
- **Path exposure:** The same filter replaces or relativizes paths encoded once or twice without decoding
  nearby prose or ordinary links. The remote reader rejected the synthetic examples in board text and in
  either conflict label. It accepted the offending board fixture before the fix.

| Check | Exit | Result |
|---|---:|---|
| Focused pre-fix tests (`npx --yes bun test src/sync/storage.test.ts src/sync/projection.test.ts src/sync/github.test.ts -t 'independent empty-history\|encoded local paths\|fails closed on encoded paths\|conflict actor and reason'`) | 1 | 4 reproduced failures |
| `npx --yes bun run verify` | 0 | 34 modules; 222 pass, 0 fail, 1,225 expectations across 17 files; typecheck clean; design check 0 problems |
| `npx --yes bun test` | 0 | 222 pass, 0 fail, 1,225 expectations across 17 files |
| `git status --short -- plugins/kanban` (repository root) | 0 | Existing and review work remain uncommitted |

The GUI bundle SHA-256 is unchanged from G4: `2a9f0663a6602e489260569381e1772a66d2019e4c0541e4d2c39df11d0cbf8f`.
Installed Desktop and real GitHub behavior remain unverified by this review.

## 2026-11-27: G4S native GitHub Sync settings

Candidate: `dc46bfe` plus uncommitted component files. Tests ran in `plugins/kanban`, with
`npm_config_offline=true` for Bun. Only synthetic boards, temporary files, an injected clock and
stand-in host/transport APIs were used. No app, service, browser or model was launched; no real GitHub
call, repository creation, service restart or source commit occurred.

| Local check | Result |
|---|---|
| Owner writer and scope | Fixed `sync.json` and `backups/`, strict settings and mode, no custom file paths, atomic replacement, wrong project/server denied, stable replica ID, malformed data untouched, backup cap and linked-file/directory confinement. |
| Binding | Preview makes no writes. Seed proves absence at the exact head and writes only after backup; Join reads at the exact head and uses owner approval for replacement. Existing/absent document mismatches, quarantine, stale approval and transport failure preserve the working copy. A new file entry cannot auto-join. |
| Worker and disconnect | The injected clock covers 30-second polling, changing to 60 seconds, pause/resume and reload. Removing the owner entry and calling disconnect stops remote work, preserving the local board, saved head and pending queue. Cross-project bind is denied. |
| Built GUI with stand-in host | Search registration and native rows, explicit picker and Board shortcut, denied/remote read-only paths, read-only connection test, five interval presets, pause/resume, seed backup and confirmation, disconnect confirmation and cancellation, and header/toolbar controls at 320/500/790 px. The renderer test denies access to Node filesystem APIs. |

`npx --yes bun run verify` — exit 0. Final lines:

```text
 232 pass
 0 fail
 1362 expect() calls
Ran 232 tests across 18 files. [5.15s]
$ tsc --noEmit
checked 17 UI files and 80 shipped files
icons used (24): arrow-left, arrow-up, bubble-5, bullet-list, checklist, chevron-down, chevron-left, chevron-right, circle-exclamation, close, copy, folder, github, layout-left, link, magnifying-glass, plus, settings-gear, sliders, speech-bubble, square-arrow-top-right, task, trash, warning - all in IconName: true
0 problems
```

`node --test tests/gui_smoke.test.mjs` — exit 0, 19 tests, 19 pass, 0 fail/cancelled/skipped/todo.
`npx --yes bun test` — exit 0, 232 pass, 0 fail, 1,362 assertions.
`node --check dist/gui-experimental.cjs` and `node scripts/design-check.mjs` — exit 0 each.
Bundle SHA-256: `206412bbd1417ceba4ddd4fdc8c9f5c6fcedd64dca094365db0303d802f34aca`.

**Limits and next check:** Real Desktop window observation was not done here and must be confirmed by the
owner later. Search/shortcut navigation, the original Board gear, live layout, local owner authorization,
and persistence after closing and restarting the packaged app remain unverified there. Real GitHub and
two-server proof remain open. The picker uses projects represented by open sessions so the server can
verify the selected project. Setup connects to an existing repository only. Disconnect retains history
and permits reconnecting the same target; changing to a different target is deliberately refused until
there is an explicit history-archive flow. If a Seed commit is accepted but its receipt cannot be saved,
the same Seed cannot overwrite the remote; inspect it before an approved Join.

## 2026-11-27: Third review fixes

Local evidence only, using cached Bun 1.4.5 with `npm_config_offline=true`, synthetic boards, separate
temporary identity folders, an injected clock, and fake host and GitHub APIs. No network, repository
creation, app/service/browser/model launch, restart or source commit.

- The copied-store test reserved independent edits at the same sequences and observed distinct random
  operation IDs before rebinding. The destination kept its own installation ID and rewrote only the
  pending IDs. The winner advanced the fake branch just before the loser could commit. Read-back left
  the loser's queue intact; its retry used the new head. Both edits landed once, both queues cleared, and
  both stores matched the shared board fingerprint. Two fresh joins also got distinct IDs.
- Legacy adoption wrote an identity file without changing pending IDs; a fresh join refused to claim an
  ID already in shared history. The receipt tests also distinguish two IDs with the same sequence under
  one prefix, confirm accepted conflicts, and verify bounded compaction stops at a sequence gap.
- Mixed, double, triple and four-round encodings were screened. Descriptions, custom field and array
  values, and conflict actor/reason were covered; plain prose and `/users/alice` stayed unchanged. The
  remote reader rejected recognized encoded local paths rather than silently rewriting them.

`npx --yes bun run verify` — exit 0. Final lines:

```text
 237 pass
 0 fail
 1432 expect() calls
Ran 237 tests across 18 files. [5.45s]
$ tsc --noEmit
checked 17 UI files and 82 shipped files
icons used (24): arrow-left, arrow-up, bubble-5, bullet-list, checklist, chevron-down, chevron-left, chevron-right, circle-exclamation, close, copy, folder, github, layout-left, link, magnifying-glass, plus, settings-gear, sliders, speech-bubble, square-arrow-top-right, task, trash, warning - all in IconName: true
0 problems
```

`npx --yes bun test` — exit 0, 237 pass, 0 fail, 1,432 assertions across 18 files.
`node --test tests/gui_smoke.test.mjs` — exit 0, 19 pass, 0 fail.
`node --check dist/gui-experimental.cjs` — exit 0.
Bundle SHA-256: `709e17406ad9c4dd2c5c19aeee4c909f4c2683a7d911b04603dd8ae29114622d`.

**Limits and next check:** Schema 1 remote files fail closed; local legacy identity migration is supported,
but remote schema 1 migration is not part of this fix. If a sparse replica history exhausts its 500 exact-ID
slots without a contiguous prefix to compact, publishing stops and the queue stays local. Do not copy
installation identity files between active replicas. Packaged Desktop and real GitHub verification still
belong to Build under the existing plan.

**Correction (2026-11-27, fifth review):** The limits sentence above is stale and is left as written only to
keep the record. The implemented receipt is an exact-ID window of 2,000 operation IDs per replica
(`MAX_ACCEPTED_IDS`) with no compaction; when a publish would exceed it, publishing stops with
`receipt_window_full` and the queued edits are kept locally. Nothing about that behavior is a 500-slot limit
with a contiguous prefix to compact.

## 2026-11-27: Fourth review fixes

Local evidence only: cached Bun with `npm_config_offline=true`, synthetic boards and paths, fake host and
GitHub APIs, and an injected clock. No network, repository creation, app/service/browser/model launch,
restart or source commit.

| Review item | Observed behavior |
| --- | --- |
| Restore after a lost reply | The original creation was accepted, its reply was lost, and a peer deleted the card. A failed read and a mismatched repository ID both left the restored record unchanged. A verified read then cleared the exact accepted IDs, imported their recoverable conflict, and matched the peer's board without another commit. A separate stale-head race recognized the original IDs even after the restore rekeyed the pending operations. |
| Exact receipts | After 501 publishes with one shared replica ID, a distinct sequence-1 token was not acknowledged. It published once; replay made no new commit. The 2,000th exact ID was retained; the next publish stopped with Needs attention and left the durable queue intact. A schema 2 document containing `floor` was rejected. |
| Windows paths | Plain, mixed-slash and percent-encoded device/extended/UNC forms were omitted in text, custom fields, arrays and conflicts. Remote validation rejected unscreened copies. Ordinary prose and URLs were unchanged. |
| Durable rate limit | GitHub replied after the last location closed. Storage held the deadline and the replacement waited. A fresh worker outside the registry also read the saved deadline and waited through Pause, Resume and Sync now. |
| Unsupported format | Preview, bind and worker status returned “Unsupported shared-board format. Update the Kanban plugin on every computer. Nothing was published.” The built Test connection control displayed it unchanged. There were no commits or board writes. |

- `npx --yes bun run verify` — exit 0: build, 244 tests, typecheck, and design check (`0 problems`).
- `npx --yes bun test` — exit 0: 244 passed, 0 failed, 1,589 assertions across 18 files.
- `node --test tests/gui_smoke.test.mjs` — exit 0: 20 passed, 0 failed.
- `node --check dist/gui-experimental.cjs` — exit 0. Bundle SHA-256:
  `d734dbbff793a9a708926dea3d5fa9d27ee8b129f70a4146b7ee736f36558d94`.

**Still open:** No migration for an older shared-board format, packaged Desktop verification or live
two-server GitHub proof. The repository framework still lacks lane and repository verification commands;
Build owns any manifest change.

## 2026-11-27: Fifth review fixes

Local evidence only: cached Bun 1.4.5 with `npm_config_offline=true`, synthetic boards and paths, a fake host,
scripted GitHub replies and an injected clock. No network, repository creation, app/service/browser/model
launch, restart or source commit.

| Review item | Observed behavior |
| --- | --- |
| Target change must not spin | A retained binding whose owner settings name another target reports `needs-attention` with “The saved queue belongs to a different target and cannot be redirected. Disconnect and reconnect this board to change it.” The fake clock showed no repository call, no commit, one worker cycle per 30-second interval, and no store call at all while time stood still (25 ms of real idle plus `29,999` ms of fake idle). The same holds when the settings keep naming a different repository during the cycle — the stale path that used to re-arm an immediate cycle without sleeping. The durable queue and the saved replica ID were unchanged. |
| Public route kept | A public route whose first segment only looks like a machine home (`home`, `Users` or `mnt`) is published unchanged, including through `projectBoard` on a card title and description (0 rewritten texts). A literal path in an `http(s)` URL before `?`/`#` is now a route. Query-encoded (`?next=…/home/<user>/secret.md`), fragment, `file:` URL and plain-prose home paths are still scrubbed; an escaped machine path in a URL path is still scrubbed, so the earlier “fails closed on encoded paths” reader test still rejects it. Device, extended-length and UNC coverage is unchanged. |
| Backlog batch constant | `PUBLISH_BATCH` (50) is separate from `MAX_REMOTE_CONFLICTS` (100). A 120-operation backlog (60 created cards, each queuing its creation and activity entry) drained in three commits acknowledging 50, 50 and 20 operations; the queue emptied, the remote held all 60 cards, no conflicts were created, and the conflict cap still reads 100. |
| Stale receipt wording | The Third-review limits paragraph said “500 exact-ID slots … contiguous prefix to compact”. It is corrected in place by the dated correction line above: 2,000 exact IDs per replica, no compaction, `receipt_window_full` with the queue kept. |

| Check | Exit | Result |
| --- | ---: | --- |
| `npx --yes bun run verify` | 1 | Build (43 modules, 170.72 kB), `247 pass, 0 fail, 1642 expect() calls` across 18 files and `tsc --noEmit` all pass. `design-check` fails only on three portability lines in the parallel G5 evidence file `docs/planning/operations/ws-kanban-github-sync-g5-20261127.md`, which this workstream may not edit. |
| `npx --yes bun test` | 0 | `247 pass`, `0 fail`, `1642 expect() calls`, `Ran 247 tests across 18 files.` (244 before this review plus 3 regressions) |
| `node --test tests/gui_smoke.test.mjs` | 0 | `tests 20`, `pass 20`, `fail 0` |
| `node --check dist/gui-experimental.cjs` | 0 | Bundle syntax accepted |
| `node scripts/design-check.mjs` | 1 | `checked 17 UI files and 83 shipped files`, 24 icons all known, `3 problem(s)` — all three in the G5 evidence file named above |

`npx --yes bun run verify` final lines, unedited:

```text
 247 pass
 0 fail
 1642 expect() calls
Ran 247 tests across 18 files. [8.13s]
$ tsc --noEmit
checked 17 UI files and 83 shipped files
icons used (24): arrow-left, arrow-up, bubble-5, bullet-list, checklist, chevron-down, chevron-left, chevron-right, circle-exclamation, close, copy, folder, github, layout-left, link, magnifying-glass, plus, settings-gear, sliders, speech-bubble, square-arrow-top-right, task, trash, warning - all in IconName: true
docs\planning\operations\ws-kanban-github-sync-g5-20261127.md:10 [portability-path] `<home>/.config/opencode/plugins/kanban`.
docs\planning\operations\ws-kanban-github-sync-g5-20261127.md:23 [portability-path] resolved config to `<home>\.config\opencode` and the project's own `opencode.jsonc` loaded every
docs\planning\operations\ws-kanban-github-sync-g5-20261127.md:79 [portability-path] POST http://127.0.0.1:48001/api/rpc/opencode-kanban.server/mutate?location[directory]=<home>/.config/opencode/plugins/kanban
3 problem(s)
error: script "verify" exited with code 1
```

The three quoted portability lines are otherwise verbatim; the account name and home prefix are replaced with
`<home>` here only, so this evidence file does not repeat another machine's account path.

Bundle SHA-256 is `6c71394b4423d2220863fba6c6860fd017e141bf3f0d8bee79b4596fe52551a8`, deterministic across two
builds and unchanged by this review (no UI file was edited). It differs from the fourth review's recorded
hash because the working copy's UI sources changed after that record; that difference is not from this work.

**Still open:** The three `design-check` portability problems live in the G5 evidence file owned by that
workstream; Build or the G5 author must redact those paths before `bun run verify` can exit 0. Migration for an
older shared-board format, packaged Desktop verification and the live two-server GitHub proof also remain open.
The repository framework still lacks lane and repository verification commands; Build owns any manifest change.
