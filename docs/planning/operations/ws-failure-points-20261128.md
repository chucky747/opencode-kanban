# Kanban failure points, 2026-11-28

Scope: `plugins/kanban`, read-only review. I ran no suite and changed no source; my commands were `git status`,
`Get-FileHash`, `gh api` reads and `Select-String` counts. Anything marked PREVIOUSLY VERIFIED comes from a file.

## 1. Proven, and on what

- **Current code, full suite.** `npx --yes bun run verify` exit 0: 266 pass / 0 fail / 1,780 assertions across
  19 files, typecheck 0, design check `0 problems` (`HANDOFF.md:22-24`, `ws-kanban-github-sync-status-20261127.md:247`). Run by the fixing child, not re-run for this file.
- **Repeat run on current bytes.** An independent read-only reviewer ran it 3 times: 1 failed, exit 1, `265 pass
  / 1 fail / 1,779 assertions` in `tests\sync_worker.test.ts`, test "a legacy saved identity is adopted
  atomically with pending IDs intact; a join never reuses accepted history", through `src/sync/identity.ts:73:21`
  ("Kanban could not safely read or save this installation's sync identity."). Not fixed by the destination change.
- **Current code, built GUI.** `node --test tests/gui_smoke.test.mjs` exit 0: 26 pass / 0 fail
  (`HANDOFF.md:23-24`, status evidence `:248`). The file holds 26 top-level `test(` calls, counted here.
- **Current bundle.** `dist/gui-experimental.cjs` is 172,194 bytes with SHA-256
  `b98efc6110b1fd023383f8269e700f84811eeee2252d53f6ff996777987733d8` (`Get-FileHash` this session; status evidence `:250`).
- **Earlier baseline. PREVIOUSLY VERIFIED, NOT re-run.** 258 pass / 0 fail / 1,756 assertions, 18 files, 23
  built-GUI tests, bundle `befe3b50…` at 170,993 bytes (`HANDOFF.md:49-56`, status `:148`); superseded.
- **Docs refresh design check. PREVIOUSLY VERIFIED, NOT re-run.** `node scripts/design-check.mjs` exit 0, final
  line `0 problems`, 17 UI files (`HANDOFF.md:53-56`).
- **Memory.** The 2026-11-28 consolidation child ran the reviewed `check` from `plugins/kanban`, exit 0: `count
  3`, `findings []`, `source_changed 0`, `unrecorded 0`, `unresolved_claims 0`, `incomplete 0`, `forgotten 0`,
  `retired 0`, `review_required 0`. Notes: `board-on-server` (`525c96fe…`, 2 active claims), `github-sync`
  (`f09a0cdb…`, 6 active claims), `owner-decisions` (`ac9f8e3a…`, 5 decisions, `storage-window-owned` superseded
  by `docs/memory/board-on-server.md`); SHAs in `docs/memory/provenance.json:3-58`. Run by that child, not me.
  My re-run today, exit 0, reports `source_changed 5` after later edits, so a curator re-apply is open.
- **Real private GitHub round trip. PREVIOUSLY VERIFIED by the G5/G6 children, not re-run by me.**
  `jtmb/kanban-board-sync`, seed `0eb9b91d…` (`ws-kanban-github-sync-g6-20261127.md:100-102`), both-way sync,
  same-field conflict, restart exactly-once (`g8:306`, `g5:41-47`). A read-only live child check after the
  20:58 UTC service restart ran `gh api repos/jtmb/kanban-board-sync/git/ref/heads/main --jq .object.sha`,
  exit 0, and read head `23b7c0de92b32592f579c6eb07ad7127e5253327`: 5 commits, linear from the seed,
  `behind_by 0`, the two new "Update shared Kanban board" commits after the restart touching only `board.json`.
  My re-check, exit 0, reads head `e2f06099…`, `ahead_by 120`, `behind_by 0`, `board.json` the only changed file.

Plainly: 258/0 and the 23-test figure are previous results, not re-run here; 266/0 is the fixing child's.

## 2. Failure points in my own code

Ranked by user-visible impact.

1. **Board project mismatch. Fixed in the working tree, not committed.** `src/store.ts:42-48` used
   `session.project.worktree` as the board scope and RPC destination. The fix adds `sessionDirectory`
   (`store.ts:55-58`) and `destinationPlan` / `boardFailureText` (`destination.ts:9,25`); the panel sends the
   session's own directory first with one project-scope fallback (`controller.ts:153,163,169,177,243`,
   `panel.tsx:52,60,76,77,111`, `github-settings.tsx:12,28,61,73`, `github-sync.tsx:14,19,59`, `gui.tsx:172`).
   The server refusal is unchanged (`index.ts:17-23`). Tests: `destination.test.ts` (5), `gui_smoke.test.mjs:694,
   710,724`. The two-worktree key check (`destination.test.ts:23,26`) is a PRESERVATION guard that passes on old
   code; the real regression detector is `gui_smoke.test.mjs:694` with assertion `:704`, plus the refusal test
   `:724`. Symptom before: "Board unavailable: The selected session does not belong to the RPC destination
   project." Symptom now: only a stale session directory is refused, with a project-named message (status
   `:254-257`). Limits: the refusal never replayed live (`HANDOFF.md:12-14,27-28`); a running app keeps its old
   bundle until reload (`HANDOFF.md:300-303`).
2. **Owner-controls gate.** `src/gui/main.ts:11` raises "Only the local Desktop owner can change this project's
   GitHub sync settings."; `main.ts:58-71` checks the session over a `sameMachine` sidecar fetch and returns
   false on any mismatch. Symptom: in a non-owner or isolated Desktop profile, Settings → Kanban → GitHub Sync
   is read-only and the renderer log shows `[plugin] opencode-kanban [object DOMException]`
   (`HANDOFF.md:45-48`).
3. **Picker lists open tabs only.** `src/ui/github-settings.tsx:25` builds its choices from
   `ctx.sessions.list()`. Symptom: a project that is not open as a session tab cannot be picked; the page asks
   the user to open one first (`github-settings.tsx:50`, `HANDOFF.md:39-41`).
4. **Constant conditional polling.** There is no relay or webhook; each computer makes a conditional check
   (`docs/ARCHITECTURE.md:200-201`). The default idle cadence is 60 s (`src/sync/worker.ts:43`,
   `ARCHITECTURE.md:173-175`). Symptom: up to about one minute before a peer's card appears.
5. **Transient needs-attention while publishing.** The worker retries an `unsafe` read twice, 250 ms then
   500 ms, with cleared ETags (`worker.ts:55-56,241-264`). Symptom: briefly a warning icon where an older build
   printed a text warning; a recovered race is now silent (`HANDOFF.md:92-98`).
6. **Test flake.** The brief reported 257/1 on earlier bytes; the independent reviewer reproduced the same
   shape on current bytes as 265/1 with the test named in section 1. A fixed 20 ms fake-clock window was the
   earlier flake's identified cause and is now an observable worker `idle()` signal (`HANDOFF.md:64-71`,
   `ws-kanban-sync-worker-determinism-20261127.md:9-19,27-34`). The identity flake is Windows file-lock timing
   and is distinct. Symptom: a green suite is not perfectly reproducible.
7. **Uncommitted tree.** `git status --porcelain -uall -- .` exit 0: 28 modified and 55 untracked paths;
   `Test-Path .git` is False, so history lives in the enclosing monorepo. The brief's 26 + 22 was an earlier
   snapshot. Symptom: no diff baseline for review, and real loss risk.

## 3. Failure points outside my control

- **No push channel to a local app.** GitHub cannot call a computer, and the plugin runs no relay or webhook
  (`ARCHITECTURE.md:200-201`). Every peer change costs a poll.
- **RPC destination must resolve to the session's project.** `src/index.ts:17-23` compares the project key of
  `ctx.location` with the session's `projectID`; a directory that resolves elsewhere is refused. `global` is a
  sentinel project id whose worktree is not a scope (`store.ts:32-35`).
- **Sibling plugins.** A broken orchestration plugin made every tool call fail with
  `denyCrossProjectShell is not defined`. That is the reporter's account; I could not reproduce it in this tree.
- **Shared config.** The plugin shares `opencode.json`, the framework manifest and the settings folder with
  other lanes, so one lane's change reaches all of them.
- **Permission denials.** An edit to the plan at `~/.opencode/plan/kanban-github-sync.md` was refused with
  `permission.rejected` (`ws-kanban-github-sync-g8-20261127.md:369-374`).
- **Framework manifest cannot record this lane's verify.** `.opencode/framework.json` has
  `lanes.plugins.test: null` and `verify: null` (read this session), so manual commands are the only evidence
  (`g8:358-362`).
- **Not observable from inside the plugin without instrumenting it:** endpoint lookup, `sameMachine` and header
  authorization (`main.ts:59-64`). I can say what the plugin asked for, not what the host resolved.

## 4. Claims I cannot prove today

| Claim | Check that would close it |
| --- | --- |
| Real GitHub ETag and read-replica timing; the retry fix is proven with an injected clock only (status `:172-173`) | Reproduce a publish/read race against the real repository under instrumentation |
| The other developer's machine can join | Install there and run the documented join (`README.md:129`; one account only so far, `g7:75-76`) |
| The packaged Desktop renders the icon-only header | Run the packaged build, not the built GUI (`HANDOFF.md:135`) |
| A live peer writes into an already-open panel | Two writers, accepting proof data on the board (`g8:306`) |
| Restore into a populated project | An explicit test of that case (`g8:355-357`) |
| The isolated-profile read-only pane | Reproduce on a second profile with renderer logs |
| Identity-test flake on Windows file-lock timing | A repeated-run stress loop of `npx --yes bun run verify` plus instrumented `src/sync/identity.ts` to confirm the lock |

The real GitHub round trip was local to remote only: one account on one machine wrote and read it (`g7:75-76`).

## 5. The first three things I would fix, in order

1. **Baseline and commit the uncommitted tree.** Risk: no diff baseline, so a reviewer cannot separate the
   landed fix from drift, 28 modified plus 55 untracked paths sit outside any component history, and a flaky
   red run cannot be tied to exact bytes.
2. **Reproduce the packaged Desktop panel and the owner-controls gate natively.** Risk: the icon-only header
   and the read-only pane stay unverified on the build users run, and a non-owner profile may still be unable
   to configure sync.
3. **Reproduce a real GitHub read race under instrumentation.** Risk: the 250/500 ms retry stays tuned to a
   model, so real read-replica lag may still flash attention or report a false fault.
