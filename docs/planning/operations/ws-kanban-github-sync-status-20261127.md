# 2026-11-27 — Kanban GitHub sync: icon-only status and silent conditional watcher

Owner request: the Board header repeated “GitHub sync: Connected · 0 pending · 0 conflicts  Sync now” and rewrote
text on every update. This workstream replaces that sentence with one compact icon and turns the worker into a
silent conditional watcher. It follows the earlier G1–G4 evidence; the plan's 30-second default and Board-level
Sync now/conflict review are superseded for the Board surface by this request.

## Behaviour delivered

- **Board status:** one button with no layout text. Connected, paused and off show a muted `github` icon; a real
  in-flight request shows the host spinner; `needs-attention`, `error` or a positive conflict count shows the
  `warning` icon, with the conflict count as the only possible text. `title` and `aria-label` describe the state
  in words; neither is a text node. Clicking opens Settings → Kanban → GitHub Sync for the Board's project.
  `Sync now`, pending counts, last-check times, cadence and conflict review are only in Settings. The original
  Board gear and the 320/500/790 px header/toolbar placements are unchanged.
- **Event transitions:** `syncChanged` is emitted only when state, pending count, conflict count or message
  changes. A new `lastCheckAt`, a retry-deadline move within the same state, or an idle check emits nothing. The
  internal status still records the fresh timestamp for `syncStatus`.
- **Spinner:** the worker arms a delayed `syncing` notification only after a request has been running for 300 ms
  (injectable); a fast no-op clears the timer and never flashes. Tests inject a long delay to keep events quiet.
- **Conditional watcher:** the GitHub transport gained optional `probeHead` and `probeDocument` methods that send
  `If-None-Match` with the saved ETags. A `304 Not Modified` returns `{ notModified: true }` without a body; the
  worker then performs no document decode, no store write and no status event. A changed branch head or document
  ETag is the only pull trigger. `x-poll-interval` raises the next idle deadline; errors back off from 5 seconds
  to a 5-minute cap; a local write still wakes the same worker through the existing 2-second/4-second debounce.
- **Cadence:** new connections default to 60 seconds; the 15/30/60/120/300 presets remain selectable and act as
  the minimum idle spacing, jittered by up to 5%. A saved 30-second choice is still honoured.
- **Transport safety:** ETag values are validated before use as a header; a 304 is not mistaken for a redirect;
  probe responses are checked for the exact ref name, commit type and SHA. Publication clears both ETags because
  the branch moved.

## Files changed

- `src/sync/github.ts` — conditional probe types and methods, `apiResponse` with `If-None-Match`/304 handling,
  ETag and `x-poll-interval` parsing.
- `src/sync/worker.ts` — conditional pull path, 304 early return, ETag lifecycle, `x-poll-interval` floor,
  transition-only `notify`, delayed spinner, 60-second fallback.
- `src/sync/bind.ts` — new-connection default interval 60 seconds.
- `src/ui/github-sync.tsx` — icon-only `GitHubSyncControl`.
- `src/ui/panel.tsx` — one control wired to GitHub settings; Board-level Sync now and conflict review removed.
- `tests/sync_worker.test.ts` — conditional/no-op, x-poll-interval, wake-on-write and backoff/transition tests.
- `src/sync/github.test.ts` — conditional header/304/new-ETag transport test.
- `tests/gui_smoke.test.mjs` — icon-only, spinner, warning count, no-churn, settings click and 320/500/790 tests.
- `README.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `HANDOFF.md`, rebuilt `dist/gui-experimental.cjs`.

## Checks (final files)

All commands ran from `plugins/kanban` with cached Bun and `npm_config_offline=true`; no network, app, service,
browser or model was launched. Test data was synthetic; host APIs, clock and transport were injected.

| Check | Exit | Result |
|---|---:|---|
| `npx --yes bun run verify` | 0 | build 43 modules / 170.99 kB; `253 pass`, `0 fail`, `1693 expect()` calls across 18 files; `tsc --noEmit` clean; design check `0 problems` |
| `npx --yes bun test` | 0 | `253 pass`, `0 fail`, `1693 expect() calls` (247 before this work, plus 6 new tests) |
| `node --test tests/gui_smoke.test.mjs` | 0 | `tests 22`, `pass 22`, `fail 0` (20 before this work) |
| `node --check dist/gui-experimental.cjs` | 0 | bundle syntax accepted |
| `node scripts/design-check.mjs` | 0 | checked 17 UI files and 89 shipped files; 24 icons all known; 0 problems |

GUI bundle SHA-256: `befe3b5021e68f63122b06d05493214ba876f35554bc3b806756a374afb53530`.

## Tests added

Worker (`tests/sync_worker.test.ts`):

- Five idle conditional checks answer 304: store writes, document reads and status events stay unchanged; a new
  head and document ETag then pull exactly once and emit `changed`.
- `x-poll-interval` holds back the 30-second preset; `localWrite()` still wakes the watcher between 1,999 and
  2,000 ms, and the next idle check waits for the renewed floor.
- Exponential backoff attempts at 0, 5,000, 15,000 and 35,000 ms; the repeated `needs-attention` state emits one
  event total even though `nextRetryAt` moves. A later success emits one `connected`, then pause and resume emit
  one event each.

Transport (`src/sync/github.test.ts`):

- `probeHead` sends `If-None-Match`, accepts a 304 with no body and returns its `x-poll-interval`; `probeDocument`
  does the same; a changed ref response returns the new ETag.

Built GUI (`tests/gui_smoke.test.mjs`):

- Connected is one text-free icon opening `github-sync`; the gear remains; 320/500/790 px keep one control in the
  toolbar/header; `Sync now` and conflict review are in Settings, not the Board.
- A `syncing` injection shows only the spinner; `needs-attention` with two conflicts shows the warning icon and
  `2`; five injected idle timestamps leave the control's outer HTML unchanged.
- Existing project-event, board migration and responsive tests still pass.

## Limits and deviations

- **No live proof here.** Packaged Desktop rendering, tooltip geometry and real GitHub ETag behaviour were not
  exercised; only the built GUI with a stand-in host and a scripted transport were. The owner still needs to
  confirm the packaged window and a live private repository.
- **Two small REST calls when unchanged.** `probeHead` verifies the pinned repository metadata and then sends the
  conditional ref request; `probeDocument` adds a conditional contents request only after a head/ETag change.
  The check avoids the document download, decode and store write, but it is not a single-request webhook.
- **Default changed.** New connections now start at 60 seconds per the owner's request; the earlier plan said 30.
- **Board conflict review removed.** It stays in Settings → Kanban → GitHub Sync, where Sync now already lives;
  the Board icon is the only shortcut.
- **`syncChanged` ignores `nextRetryAt` alone.** The settings page's Next retry row updates on the next meaningful
  transition; the worker still waits on the correct deadline.

## 2026-11-27 (later): a transient read race is not an attention state

Owner-visible defect: at 23:04:03Z `syncStatus` briefly reported `needs-attention` with
“The GitHub binding, history, response, or board is unsafe.” during an active publish; the automatic retry at
23:04:49Z cleared it to `connected`. No pending item or conflict was lost, but the warning was visible in the
Board icon and the native Settings panel. The cause is a read/compare race, not an unsafe repository: the worker
read the branch head or the document at the exact commit just after its own commit or while a peer's publish was
landing, and the two answers momentarily disagreed. Every such disagreement was reported immediately because
`unsafe` is an attention code.

### Behaviour delivered

- **Bounded quiet retry.** The branch-head read, the descendant check, both conditional probes and the document
  read/decode now run inside `observe()`. `observeQuietly()` retries an `unsafe` result twice (250 ms, then
  500 ms) before anything is reported, clearing both saved ETags first so a stale tag cannot answer 304 again.
  The cached board-ID check and the repository-metadata check stay outside the retry: a binding mismatch or a
  wrong/unpublishable repository is a local fact, not a race.
- **No event when a retry succeeds.** The retry turns the delayed spinner off and re-arms it only after the read
  succeeds, so a recovered race emits no `syncChanged` event at all — not `syncing`, not `needs-attention`. The
  success path still records the fresh `lastCheckAt`, which is a silent field update.
- **Genuine conditions keep escalating.** Wrong repository id (`unsafe`), `private=false` (`private`), a missing
  branch or file (`missing`), schema mismatch (`schema`), corrupt, oversized or oversized-adjacent documents,
  a binding mismatch and every non-race failure still produce one `needs-attention` event with the existing
  message. A race that repeats past the two retries reaches the same `catch` and reports
  “The GitHub binding, history, response, or board is unsafe.” exactly once.
- **Publishing is untouched.** No commit is retried as part of this change, so an accepted publish cannot be
  duplicated; the lost-reply path still reads back and reconciles before any resend.
- **Abort is honoured.** `stop()` aborts the retry sleep so a closing location cannot keep a worker alive for the
  backoff.

### Files changed

- `src/sync/worker.ts` — `observe()`/`observeQuietly()`/`settle()`/`pull()` split, the two-retry 250 ms read-race
  budget, ETag reset per retry, spinner hold during a retry, `readSleeper` abort.
- `tests/sync_worker.test.ts` — scripted raced reads in the fixture transport plus four regressions (one race,
  two races, persistent document, genuine conditions).
- `tests/gui_smoke.test.mjs` — the recovered status sequence never shows the warning icon or label.
- `docs/TESTING.md` — the seventh-review fixture description.
- `docs/ARCHITECTURE.md` — the read-race retry and what still reports needs-attention.
- `HANDOFF.md` — state and the next live check.

### Checks (final files)

All commands ran from `plugins/kanban`; no app, service, browser, model or network call was used. Test data was
synthetic, with an injected clock, in-memory store and scripted transport.

| Check | Exit | Result |
|---|---:|---|
| `npx --yes bun run verify` | 0 | build 43 modules / 170.99 kB; `258 pass`, `0 fail`, `1756 expect()` calls across 18 files; `tsc --noEmit` clean; design check 17 UI files / 91 shipped files, 0 problems |
| `node --test tests/gui_smoke.test.mjs` | 0 | `tests 23`, `pass 23`, `fail 0` |

GUI bundle SHA-256 is unchanged at
`befe3b5021e68f63122b06d05493214ba876f35554bc3b806756a374afb53530`: this fix changes no renderer code and the
rebuilt bundle is byte-identical to the recorded one.

### Tests added

- One raced head read after a peer commit, then a valid read: state stays `connected`, `lastCheckAt` becomes the
  retry time, no `syncChanged` event of any state is emitted, three reads and no commit, the peer's card is
  applied and the pending queue is unchanged.
- Two consecutive raced document reads: recovered within the budget, no event, four reads, connected with
  `lastCheckAt` at the second retry.
- A document that stays invalid: exactly one `needs-attention` event with
  “The GitHub binding, history, response, or board is unsafe.”, exactly three reads and three head reads, no
  commit, pending queue intact.
- Wrong repository id, `private=false` and schema 3: one `needs-attention` event each on the first failure; the
  schema document is read once; no repository, head or document call repeats inside the 5-second backoff.
- Built GUI: the injected recovered sequence (`syncing` then `connected` with a newer check time) keeps the
  GitHub mark, never renders the warning icon, and never puts the pending count into the text.

### Limits and deviations

- **No live reproduction.** The 23:04Z incident was not replayed against GitHub; the race is modelled with
  scripted transport answers. Real GitHub read-replica timing and ETag behaviour remain unverified here.
- **The retry is deliberately short.** Two retries cover a single-instance read lag; a longer outage still
  reports attention and backs off normally. A genuinely slow final attempt may still show the honest in-flight
  spinner, which is not a warning.
- **No self-inflicted retry of commits.** Idempotency of an accepted publish is unchanged and still depends on
  the existing read-back/receipt reconciliation.
- **One existing fixture was stabilized, not weakened.** “peer changes reach both subscribers …” asserted two
  commits inside one fixed 20 ms fake-clock window; the longer read path moved that to the boundary and it failed
  5 of 6 focused runs. It now drains real event-loop turns without moving the injected clock until the pending
  queue is empty (bounded at 50 turns) and still asserts exactly `[32_000, 32_000]`. It passed 6 of 6 focused
  runs and 3 of 3 whole-file runs afterwards.

## 2026-11-28: RPC destination is the session's own directory

Report: a real project ("scheduled") showed `Board unavailable: The selected session does not belong to the RPC
destination project.` and its Board was unusable.

### Diagnosis (read-only live RPC)

The running Desktop service (`opencode-cli serve --service`, loopback `127.0.0.1:28894`) was queried with Basic auth
from its own `service.json`; no secret was printed. Every RPC used the query parameter
`location[directory]=<dir>` and the body envelope `{"input":{"sessionID":"..."}}`.

Live sessions and their scopes:

| Session | `session.projectID` | `session.location.directory` | project `directory` resolved at that scope | `read` at (a) project worktree | `read` at (b) own directory |
| --- | --- | --- | --- | --- | --- |
| `ses_df9b861baffecUvaijCeQGR05s` (title `scheduled | ...`, subpath `plugins/scheduled`) | `100c05211bfe2ceef0724159a1a5b1ea4073e680` | `<repo-root>/plugins/scheduled` | `<repo-root>` | HTTP 200, `projectID` `100c0521...`, version 301 | HTTP 200, `projectID` `100c0521...`, version 301 |
| `ses_dfe9c19ecffewFsScBr9cnc0PQ` (normal project) | `56e4e6aeff599b44a0ee78b844799e5913d6effe` | `<repos>/xbox-revival-project` | same directory | HTTP 200, `projectID` `56e4e6ae...`, version 169 | HTTP 200, `projectID` `56e4e6ae...`, version 169 |

The field that decides the refusal is the project the **RPC destination directory** resolves to, compared with
`session.projectID` (and, for `global`, the normalized path). It is not `session.location.directory` by itself and
not `project.worktree` by itself. A destination that resolves to another project produces the exact error live:

| Probe | Result |
| --- | --- |
| `read` for the scheduling-project session at destination `<home>/Scheduled` (resolves to project `fdd1276a...`) | HTTP 400 `board_error: The selected session does not belong to the RPC destination project.` |
| `read` for the scheduling-project session at destination `<repos>/xbox-revival-project` (resolves to `56e4e6ae...`) | HTTP 400, same `board_error` |

**Honest limit on the live report.** The reported refusal could not be replayed for that session today: both the
project worktree and its own directory resolve to its project `100c0521...`, so both return 200. The live service
proves the check and the mismatch mechanism, but the exact renderer session that produced the message was not
identified. The renderer-side defect is therefore proven with fixtures: `projectLocation` preferred
`session.project.worktree`, so the RPC destination could be a project scope rather than the session's own directory.

### Fix

- `src/store.ts`: `projectLocation` keeps the worktree scope for display, index and the legacy store, but ignores a
  `global`-sentinel worktree. New `sessionDirectory(session)` returns the session's own location directory
  (`session.location.directory`, then the tab directory, then the worktree).
- `src/destination.ts` (new): `destinationPlan` puts the session's own directory first and the project scope second
  (one fallback only); `boardFailureText` turns the identity refusal into a message naming this chat's project.
- `src/ui/controller.ts`: every board call (`read`, `mutate`, `upload`, `importLegacy`) uses that destination; the
  first refused read retries exactly once with the project scope, then reports. No loop after that.
- `src/ui/panel.tsx`, `src/ui/github-sync.tsx`, `src/ui/github-settings.tsx`, `src/gui.tsx`: the panel, its GitHub
  status control, the Project menu/All-boards override and the GitHub Sync picker all carry the session's own
  directory, while grouping, labels and the picker's location key stay on the project scope.
- The server-side identity check in `src/index.ts` / `src/server-board.ts` is unchanged.

Worktrees of one git project still share one board: the server keys by `projectID`, and both worktree sessions now
key the same board while sending their own directories. `global`-sentinel sessions key by their own normalized path.

### Tests added (8)

- `src/destination.test.ts` (5): worktree vs own directory sends own directory; two worktrees key one board;
  `global` ignores the sentinel worktree; the plan is at most two entries; the refusal message names the project.
- `tests/gui_smoke.test.mjs` (3, built bundle): a worktree/own-directory mismatch loads the Board from the own
  directory; a `global` session loads from its own path; a destination refused twice gives exactly two reads, the
  project-named message and no further attempt.

### Verification (final files)

| Check | Exit | Result |
| --- | ---: | --- |
| `npx --yes bun run verify` | 0 | build 44 modules / 172.19 kB; `266 pass`, `0 fail`, `1780 expect()` calls across 19 files; `tsc --noEmit` clean; design check 17 UI files / 95 shipped files, `0 problems` |
| `node --test tests/gui_smoke.test.mjs` | 0 | `tests 26`, `pass 26`, `fail 0` |

The rebuilt `dist/gui-experimental.cjs` SHA-256 is `B98EFC6110B1FD023383F8269E700F84811EEEE2252D53F6FF996777987733D8`.

### Remaining risk

- **Stale session objects.** If the renderer's own directory is stale too, both attempts are refused and the Board
  shows the actionable message. It does not recover by itself; reopening the chat is the recovery.
- **Nested/duplicate project records.** A session whose `projectID` no longer matches the project its directory
  resolves to still cannot open that board (server check unchanged); the message now names the project.
- **No live native reproduction.** The reported "scheduled" panel was not replayed in the packaged Desktop; the
  built-GUI fixture and the live read-only probes are the evidence here.

No commit, push, service restart, config, permission or memory change happened in this workstream.

