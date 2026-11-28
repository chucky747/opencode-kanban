# 2026-11-27 — Kanban GitHub sync: G8 final-build delivery

Status: **PASSED for every command below on the final working files.** This file records the G8
verification only. The binding plan's close was applied outside this component on 2026-11-27 (see
“Plan close attempt” below). The limits the owner accepted that day are listed at the end as
owner-accepted limits. An owner confirmation of the G4S packaged Desktop flow arrived on 2026-11-27;
it is an owner observation, not an automated check, and is recorded below.

- Component root: `<checkout>/plugins/kanban`; checkout root `<checkout>`. Every command ran from the
  component root except the two `git` commands, which ran from `<checkout>`.
- Runner: `npx --yes bun` (Bun 1.4.5, `a7733435c`), Node `v24.18.0`, PowerShell on Windows.
- Read-only with respect to the product: no source, config, Git state or running service was changed.
  No real GitHub write, no commit, no push, no repository visibility change, no service restart.
- The only file added by this step is this evidence file. `README.md`, `docs/ARCHITECTURE.md`,
  `docs/TESTING.md`, `HANDOFF.md`, `MEMORY.md`, `docs/memory/**`, `package.json`, `src/**` and
  `tests/**` were **not** edited here.
- `dist/gui-experimental.cjs` was rebuilt by `vite build` (the tracked bundle is already modified
  against `HEAD`; the whole sync change set is uncommitted in this checkout). The recorded fingerprint
  is the rebuilt output.

## 1–7. Build, suite, typecheck, bundle syntax, GUI smoke, design check, combined gate

Each command was run on its own, in this order, from `<checkout>/plugins/kanban`. PowerShell prints a
`NativeCommandError` banner for a child's stderr; ANSI colour escapes were stripped from the copied
tails. The command text is otherwise unedited.

| # | Command | Exit | Deciding line |
| ---: | --- | ---: | --- |
| 1 | `npx --yes bun run build` | 0 | `dist/gui-experimental.cjs  170.72 kB │ gzip: 49.01 kB` / `✓ built in 1.03s` |
| 2 | `npx --yes bun test` | 0 | `247 pass` / `0 fail` / `1642 expect() calls` / `Ran 247 tests across 18 files. [8.11s]` |
| 3 | `npx --yes bun run typecheck` | 0 | `$ tsc --noEmit` with no diagnostics |
| 4 | `node --check dist/gui-experimental.cjs` | 0 | no output (bundle parses) |
| 5 | `node --test tests/gui_smoke.test.mjs` | 0 | `ℹ tests 20` / `ℹ pass 20` / `ℹ fail 0` |
| 6 | `node scripts/design-check.mjs` | 0 | `0 problems` (17 UI files, 87 shipped files) |
| 7 | `npx --yes bun run verify` | 0 | build + `247 pass` + typecheck + `0 problems` in one gate |

```text
1) npx --yes bun run build
$ vite build
vite v7.3.8 building client environment for production...
transforming...
✓ 43 modules transformed.
rendering chunks...
computing gzip size...
dist/gui-experimental.cjs  170.72 kB │ gzip: 49.01 kB
✓ built in 1.03s
EXIT=0
```

```text
2) npx --yes bun test
bun test v1.4.5 (a7733435c)
 247 pass
 0 fail
 1642 expect() calls
Ran 247 tests across 18 files. [8.11s]
EXIT=0
```

```text
3) npx --yes bun run typecheck
$ tsc --noEmit
EXIT=0
```

```text
4) node --check dist/gui-experimental.cjs
EXIT=0
```

```text
5) node --test tests/gui_smoke.test.mjs
✔ the board stacks full-width columns at 320-500px, keeps swimlanes reachable, and returns to a horizontal grid at 790px (341.3929ms)
ℹ tests 20
ℹ suites 0
ℹ pass 20
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 5126.1596
EXIT=0
```

```text
6) node scripts/design-check.mjs
checked 17 UI files and 87 shipped files
icons used (24): arrow-left, arrow-up, bubble-5, bullet-list, checklist, chevron-down, chevron-left, chevron-right, circle-exclamation, close, copy, folder, github, layout-left, link, magnifying-glass, plus, settings-gear, sliders, speech-bubble, square-arrow-top-right, task, trash, warning - all in IconName: true
0 problems
EXIT=0
```

```text
7) npx --yes bun run verify
$ bun run build && bun test && bun run typecheck && node scripts/design-check.mjs
$ vite build
vite v7.3.8 building client environment for production...
transforming...
✓ 43 modules transformed.
rendering chunks...
computing gzip size...
dist/gui-experimental.cjs  170.72 kB │ gzip: 49.01 kB
✓ built in 1.18s
bun test v1.4.5 (a7733435c)
 247 pass
 0 fail
 1642 expect() calls
Ran 247 tests across 18 files. [8.50s]
$ tsc --noEmit
checked 17 UI files and 87 shipped files
icons used (24): arrow-left, arrow-up, bubble-5, bullet-list, checklist, chevron-down, chevron-left, chevron-right, circle-exclamation, close, copy, folder, github, layout-left, link, magnifying-glass, plus, settings-gear, sliders, speech-bubble, square-arrow-top-right, task, trash, warning - all in IconName: true
0 problems
EXIT=0
```

## 8–9. Checkout state and bundle fingerprint

```text
8) git status --short -- plugins/kanban      (from <checkout>)
 M plugins/kanban/HANDOFF.md
 M plugins/kanban/MEMORY.md
 M plugins/kanban/README.md
 M plugins/kanban/dist/gui-experimental.cjs
 M plugins/kanban/docs/ARCHITECTURE.md
 M plugins/kanban/docs/TESTING.md
 M plugins/kanban/docs/memory/provenance.json
 M plugins/kanban/package.json
 M plugins/kanban/src/board.ts
 M plugins/kanban/src/gui.tsx
 M plugins/kanban/src/index.ts
 M plugins/kanban/src/model.ts
 M plugins/kanban/src/rpc.ts
 M plugins/kanban/src/store.ts
 M plugins/kanban/src/ui/board.tsx
 M plugins/kanban/src/ui/controller.ts
 M plugins/kanban/src/ui/create.tsx
 M plugins/kanban/src/ui/detail.tsx
 M plugins/kanban/src/ui/inbox.tsx
 M plugins/kanban/src/ui/list.tsx
 M plugins/kanban/src/ui/notify.ts
 M plugins/kanban/src/ui/panel.tsx
 M plugins/kanban/src/ui/session-link.tsx
 M plugins/kanban/src/ui/settings.tsx
 M plugins/kanban/src/ui/theme.tsx
 M plugins/kanban/tests/gui_smoke.test.mjs
?? plugins/kanban/artifacts/
?? plugins/kanban/docs/memory/board-on-server.md
?? plugins/kanban/docs/memory/github-sync.md
?? plugins/kanban/docs/planning/
?? plugins/kanban/src/board-client.ts
?? plugins/kanban/src/board-ops.ts
?? plugins/kanban/src/gui/
?? plugins/kanban/src/project-key.ts
?? plugins/kanban/src/server-board.ts
?? plugins/kanban/src/server-store.test.ts
?? plugins/kanban/src/server-store.ts
?? plugins/kanban/src/sync/
?? plugins/kanban/src/tools.test.ts
?? plugins/kanban/src/tools.ts
?? plugins/kanban/src/ui/github-settings.tsx
?? plugins/kanban/src/ui/github-sync.tsx
?? plugins/kanban/src/ui/layout.tsx
?? plugins/kanban/src/ui/responsive.test.ts
?? plugins/kanban/src/ui/responsive.ts
?? plugins/kanban/tests/sync_settings.test.ts
?? plugins/kanban/tests/sync_worker.test.ts
EXIT=0

8) git rev-parse HEAD      (from <checkout>)
dc46bfe8ab87b2a1a4fbf5b15bb98e17aa1b1472
EXIT=0
```

```text
9) dist/gui-experimental.cjs
sha256=6c71394b4423d2220863fba6c6860fd017e141bf3f0d8bee79b4596fe52551a8
bytes=170720
```

The status output is the same before and after this step: the new evidence file lands inside the
already-untracked `plugins/kanban/docs/planning/`, so no source or manifest entry appears here because
of G8.

## 10. Live GitHub state (read-only)

```text
gh api repos/jtmb/kanban-board-sync --jq '{id,private,visibility,default_branch}'
{"default_branch":"main","id":1474817066,"private":true,"visibility":"private"}
EXIT=0
```

`main` head and history:

```text
gh api repos/jtmb/kanban-board-sync/commits/main --jq '{sha,date,message}'
{"date":"2026-11-27T19:53:45Z","message":"Seed Kanban board","sha":"0eb9b91d1b86ff052379095f595f41ed4a1e17d5"}
EXIT=0
history: 0eb9b91d1b86 (Seed, 19:53:45Z), c63ef7583456 (Document private Kanban data store, 19:13:16Z),
         f94ed2569864 (Initial commit, 19:12:59Z) — 3 commits total.
```

`board.json` at that exact commit, decoded in memory with the plugin's own helpers
(`src/sync/projection.ts` `projectBoard`/`equal` and `src/sync/github.ts` `validateRemote`); no card or
comment body was printed:

| Item | Value |
| --- | --- |
| Document bytes | `122037` |
| `schema` / `boardId` | `2` / `veyracore20261127` |
| Top-level keys (exact) | `accepted, board, boardId, conflicts, schema, updatedAt` |
| Board keys (exact) | `activity, cards, columns, comments, customFieldDefs, links, version` |
| Board document `version` | `1` |
| Ordered counts (cards/comments per column) | `todo` 0/0, `in_progress` 0/0, `review` 0/0, `done` 14/73 |
| Totals | 4 columns, 14 cards, 73 comments, 0 links, 139 activity entries |
| `accepted` entries / `conflicts` | 0 / 0 |
| Canonical shared fingerprint | `dbab24ab5a4c88f89adcffa2bb7ad39b2a8ea58ccefe4584416d38eb716dae87` |
| Projection rewrites / quarantined | 0 / 0 |
| Projection canonically equal to the document | `true` |
| Plugin `validateRemote` | accepted (`schema 2`, boardId, 14 cards, 73 comments, 0 conflicts) |
| Sentinel scan | `ses_` 0, `/home`/`/Users`/`/root` 0, `%USERPROFILE%` 0, `notifications` 0 |

G6 backup comparison (`%LOCALAPPDATA%\opencode-kanban\backups`), projected with the same helper:

| Backup | Bytes | SHA-256 | Projection fingerprint | Cards/comments |
| --- | ---: | --- | --- | --- |
| `2026-11-27T19-52-17-673Z-v143-1b504ad5-…540577.json` | 128007 | `59c10472a9dce5ffc046060368f0525aec34f88d31df02284d85125000980dcc` | `dbab24ab…6dae87` | 14/73 |
| `2026-11-27T19-53-43-773Z-v143-6f087640-…4c08d7.json` | 128007 | `59c10472a9dce5ffc046060368f0525aec34f88d31df02284d85125000980dcc` | `dbab24ab…6dae87` | 14/73 |

**Mismatch: none.** The two backups are byte-identical to each other and their shared projection is
canonically equal to the live `main` document: same fingerprint, same ordered column order
(`todo, in_progress, review, done`), same 14 cards and 73 comments, same `board.version` `1`, zero
quarantine on both sides. Two earlier G6 statements are reconciled, not contradicted: the filename's
`v143` is the **server store record version** (local mutation counter, from `src/server-store.ts`),
while the encoded board's own `version` field is `1`; G6's “source version 143” refers to the store
record. No shared field moved between G6 and now, and the head is still the single G6 seed commit.

Listener check:

```text
port 48001 no listener
port 48002 no listener
port 48003 no listener
```

Read-only memory check for G7 (from `<checkout>`), exit `0`: `source_changed: 4`, `unrecorded: 0`,
`unresolved_claims: 0`, `incomplete: 0`, `forgotten: 0`, `positive_generation: null`
(`pending_generation: null`). The four warnings are `source-changed` for `github-sync` and
`owner-decisions` on `docs/ARCHITECTURE.md`, and `board-on-server` on `src/rpc.ts` and
`src/server-store.ts` — pre-existing note hashes from before the G7 docs edit; the curator re-apply
remains open and is not a G8 failure.

## 11. `delivery_check` (direct tool, no command executed)

Called with behaviour “Kanban board syncs through one private GitHub repository with durable local
queue, conflict safety, owner-only native settings, and two-server proof”, docs
`README.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `HANDOFF.md`, decisions `["github-sync"]`,
check `npx --yes bun run verify`, `checkStatus 0`. Result verbatim:

```json
{
  "ok": true,
  "root": "<component-root>",
  "behaviour": "Kanban board syncs through one private GitHub repository with durable local queue, conflict safety, owner-only native settings, and two-server proof",
  "changed": [],
  "conventions": {
    "source": null,
    "base": "<component-root>",
    "docs": [
      "README.md",
      "docs"
    ],
    "planning": "docs/planning",
    "artifacts": "artifacts",
    "memory": ".",
    "check": "bun run verify"
  },
  "command": {
    "text": "npx --yes bun run verify",
    "source": "argument",
    "status": 0,
    "observed": "declared"
  },
  "decisions": [
    {
      "id": "github-sync",
      "state": "active"
    }
  ],
  "failures": []
}
```

The returned value above is the tool's real JSON with the two absolute paths replaced by
`<component-root>`; every other field and value is unchanged. `failures: []` and
`decisions[0].state: "active"`.

## Criterion table

| Item | Check actually run | Result | Evidence |
| --- | --- | --- | --- |
| **G1** storage, durable queue, project binding | `npx --yes bun test` on the final files (covers `src/sync/storage.test.ts`, `src/server-store.test.ts`, `src/tools.test.ts`), plus `npx --yes bun run typecheck` | PASS — 247 pass / 0 fail / 1642 expectations, 18 files; typecheck 0. The focused G1 run earlier: 30 pass / 0 fail / 211 expectations. Crash-reopen, unconfigured-project silence, two-worktree binding and explicit-join isolation are covered there. | `docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md`; this file §1–7 |
| **G2** conflict-safe shared data | `npx --yes bun test` (covers `src/sync/changes.test.ts`, `projection.test.ts`, `storage.test.ts`) plus the live same-field race in G5 | PASS — merge/conflict suites green in the same 247; live race kept the first accepted title with the alternate recoverable. Recorded limit: the resolving replica cleared its conflict while the other replica still lists it `canReapply:false`. | `…-g1-g2-20261127.md`; `…-g5-20261127.md` step 5 |
| **G3** private GitHub transport | `src/sync/github.test.ts` inside `npx --yes bun test`, plus live exact-commit reads/writes in G5 and G6 | PASS — fault suite green (stale head, lost reply, replay, access loss, throttle, timeout, branch rewrite, wrong ID, corrupt/oversize); live reads at exact commits returned exit 0 and one commit per accepted operation. | `…-g1-g2-20261127.md` G3 section; `…-g5-20261127.md`; this file §10 |
| **G4** lifecycle and interface | `npx --yes bun test` (covers `tests/sync_worker.test.ts`) and `node --test tests/gui_smoke.test.mjs` | PASS for the built bundle — 20 GUI smoke tests, 0 fail; worker tests cover the 30 s clock, no double worker, pause/reload, no echo commit, 320/500/790 px toolbar. The “already-open second panel updates” requirement was not run as a live GUI observation (G5 ran without a panel); on 2026-11-27 the owner accepted the built-GUI event test as its equivalent, recorded under G5. | `…-g1-g2-20261127.md` G4 section; this file §1–7 |
| **G4S** native GitHub Sync settings | Automated: `npx --yes bun test` (covers `tests/sync_settings.test.ts` and the built GUI with a stand-in host), `node --check`, `node --test tests/gui_smoke.test.mjs`. Owner-observed 2026-11-27: the owner opened the real Desktop window, searched Settings for GitHub Sync, saw the Kanban page with this project and a Connected status, saw the Board's GitHub icon with the same status, and confirmed the existing gear still opens columns and custom fields. | PASS — the server timing/permission and built-bundle part is the automated suite (owner writer refusal, project scope, interval change on the same worker, pause/resume, invalid values, no secret in payload). The packaged Desktop discovery, project page, Connected status, Board icon and original gear are **owner-observed**. On 2026-11-27 the owner accepted the automated equivalents for the interval change on the same worker, pause/resume, invalid-value rejection and cross-project refusal, so those four are owner-accepted, not unverified claims. | `…-g1-g2-20261127.md` G4S section; `docs/TESTING.md`; this file, “Owner confirmation (G4S)” |
| **G5** provision and prove against real GitHub | Live two isolated servers against `jtmb/kanban-board-sync` on `proof/20261127`, then this read-only re-check of the repository and `main` | PASS with owner-accepted limits — seed, both-way sync, same-field conflict, restart with an unconfirmed edit, exactly-once convergence, 2,329–9,805 ms observed latencies, zero echo commit. “A's already-open panel updates” was not run live (no GUI panel); on 2026-11-27 the owner accepted the built-GUI event test as its equivalent, because a live peer writer would put proof data on the production board. | `…-g5-20261127.md`; this file §10 |
| **G6** first-computer cutover and join | Live seed at exact head `0eb9b91d…`, isolated join profile, pause/disconnect/restore, then this read-only fingerprint re-check | PASS — production `main` document and both owner backups share fingerprint `dbab24ab…6dae87`, 14 cards / 73 comments, ordered `todo,in_progress,review,done`; sentinel absent from the remote; head unchanged and still 3 commits; no duplicate or import write. | `…-g6-20261127.md`; this file §10 |
| **G7** docs, reviewed decisions, operability | `repo_memory.py check plugins/kanban` (read-only, re-run today) with docs review | PASS for docs and decision state — exit 0, all `github-sync*` claims active, `unresolved_claims: 0`, `unrecorded: 0`, `incomplete: 0`. Open: four pre-existing `source-changed` warnings need a curator re-apply; no hand edit was made. | `…-g7-20261127.md`; `docs/memory/github-sync.md`; this file §10 |
| **G8** final-build delivery | This run: build, `bun test`, typecheck, `node --check`, GUI smoke, design check, combined verify, git state, bundle fingerprint, live GitHub read, listener check, `delivery_check` | PASS — every command exit 0; bundle `6c71394b…551a8`, 170720 bytes; live document equals the G6 backup; `delivery_check` `ok: true`, `failures: []`. | this file |

## Owner confirmation (G4S), 2026-11-27

This line is **owner-observed, not an automated check**. The owner reported, verbatim:

> The owner opened the real Desktop window, searched Settings for GitHub Sync, saw the Kanban page with
> this project and a Connected status, saw the Board's GitHub icon with the same status, and confirmed
> the existing gear still opens columns and custom fields.

What this observation covers: native Settings search discovery of the Kanban GitHub Sync page, the page
showing the selected project and a Connected status, the Board shortcut icon showing the same status,
and the original Board gear still editing columns and custom fields. What remains assigned to the
automated suite rather than to this observation: the interval change on the same worker without a
restart, pause/resume, invalid-value rejection, refusal for another project, preservation of pending
work, no secret in the settings payload, persistence across close/reopen/restart, and the 320/500/790 px
toolbar geometry. Running the same worker on a changed interval still needs the live timing trace, which
the harness suite provides; the owner did not re-observe that timing here.

On 2026-11-27 the owner accepted the automated equivalents for the interval change on the same worker,
pause/resume, invalid-value rejection and cross-project refusal. The harness suite supplies that trace,
so those four are **owner-accepted**, not unverified claims. The remaining items in the list above stay
with the automated suite on the same basis.

## Owner-accepted limits (explicit)

On 2026-11-27 the owner accepted the automated equivalents for the four G4S cases and the G5 panel
clause. The limits below are therefore recorded as owner-accepted, not as unverified claims.

- **Native Desktop window — G4S closed by the owner observation above.** Settings search discovery, the
  Kanban page for this project with Connected, the Board GitHub icon with the same status, and the
  original gear editing columns/custom fields are confirmed on the packaged app (owner, 2026-11-27).
  Owner-accepted limit: packaged-window layout at 320/500/790 px, restart persistence, and the live
  interval-change timing rest on the automated suite; the owner accepted that equivalent on 2026-11-27.
- **G5 open-panel clause.** “A's already-open panel updates” was not run in G5, which drove RPC
  `read`/`mutate` with no GUI panel open. The cross-server propagation is proven. Owner-accepted
  equivalent: the built-GUI event test, accepted on 2026-11-27, because a live peer writer would put
  proof data on the production board.
- **The peer's physical computer.** The join procedure was written from G6 and run on an isolated
  local profile only. No invitation was sent, nothing was installed elsewhere, and that machine's
  GitHub sign-in and repository access remain outside the delivery. Owner-accepted limit: the peer
  computer is not installed.
- **Same GitHub account in both proofs.** G5 and G6 both authenticated as the owner's account
  (`jtmb`). That proves two independent servers with separate storage and replica IDs sharing one
  logical board; it does **not** prove two people's account access. Owner-accepted limit, stated in the
  plan.
- **Restore into a populated project.** Restore was proven on an isolated copy into an empty project,
  which is what the board's insert-if-absent import supports. Restore into a populated project is
  unsupported by the current write surface. Owner-accepted limit.
- **Framework manifest gap.** `<checkout>/.opencode/framework.json` records
  `lanes.plugins.test: null` and `verify: null`, with needs entries saying no lane-scoped test and no
  repository verification were detected. The plugins lane therefore has no declared lane test or
  repository check, and this file's manual commands are the only evidence. Build owns that manifest;
  it was not edited here. Owner-accepted limit.
- **Memory re-apply — open curator item, not a claim failure.** The reviewed `github-sync` note is
  `source-changed` for `docs/ARCHITECTURE.md` after the G7 edit. `check` still exits 0 and the decision
  is active, but the curator should re-apply the note; no hand edit was made.

## Plan close, 2026-11-27

The binding plan at `~/.opencode/plan/kanban-github-sync.md` is outside this component. The first edit
attempt from the G8 session was **denied by permissions**. The exact tool result was:

```json
{"error":{"type":"permission.rejected","message":"Permission denied: edit"},"content":[]}
```

Nothing was routed around it: no shell write, no copy into the component, no substitute file. Later on
2026-11-27 a session holding that path applied the close: the plan's `Status:` line now reads
`PASSED 2026-11-27` with the amendment wording unchanged, and a `## Closing check` table with one row
per item G1–G8 is appended at the end. Nothing else in the plan changed and no criterion was reworded.
The applied table carries this evidence plus the owner-accepted equivalents for G4S and the G5 panel
clause and the stated limits.

Applied Status line replacement, keeping the amendment note and every other character:

```text
Status: PASSED 2026-11-27. Amended with native GitHub Sync settings. Plan only; no repository was created
and no task data was sent in Plan mode.
```

Original `## Closing check` draft, kept so the fixed wording stays with the evidence; the table applied
to the plan carries the same rows plus the owner-accepted equivalents for G4S and the G5 panel clause
and the stated limits:

| Item | Check run | Result | Evidence (component-relative) |
| --- | --- | --- | --- |
| G1 storage, durable queue, project binding | `npx --yes bun test` + `npx --yes bun run typecheck` on the final files | PASS — 247 pass / 0 fail / 1642 expectations; typecheck 0 | `docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md` |
| G2 conflict-safe shared data | `npx --yes bun test` merge/projection/storage suites plus the live same-field race in G5 | PASS — first accepted value kept, alternate recoverable | `docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md`, `…-g5-20261127.md` |
| G3 private GitHub transport | Transport fault suite in `npx --yes bun test` plus live exact-commit reads and writes | PASS — no unsafe publish, one logical result per accepted operation | `docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md`, `…-g5-20261127.md` |
| G4 lifecycle and interface | `npx --yes bun test` worker suite and `node --test tests/gui_smoke.test.mjs` | PASS for the built bundle — 20 GUI smoke tests, 0 fail; already-open second panel not exercised | `docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md`, this file §1–7 |
| G4S native GitHub Sync settings | Automated settings suite and built bundle, plus the owner's packaged Desktop observation of 2026-11-27 | PASS — owner-observed discovery, project page with Connected, Board icon status and original gear; timing/permission trace is the automated part | `docs/planning/operations/ws-kanban-github-sync-g1-g2-20261127.md`, this file “Owner confirmation (G4S)” |
| G5 provision and proof against real GitHub | Two isolated servers against `jtmb/kanban-board-sync` on `proof/20261127`, then the read-only repository re-check | PASS — both-way sync, conflict retained, restart convergence, zero echo commit; open-panel clause not exercised | `docs/planning/operations/ws-kanban-github-sync-g5-20261127.md` |
| G6 first-computer cutover and join | Live seed, isolated join, pause/disconnect/restore, fingerprint re-check | PASS — `dbab24ab…6dae87`, 14 cards / 73 comments, head unchanged, sentinel absent | `docs/planning/operations/ws-kanban-github-sync-g6-20261127.md` |
| G7 docs, reviewed decisions, operability | `repo_memory.py check plugins/kanban` plus docs review | PASS — decisions active, unresolved/unrecorded/incomplete 0 | `docs/planning/operations/ws-kanban-github-sync-g7-20261127.md` |
| G8 final-build delivery | The command table in this file: build, `bun test`, typecheck, `node --check`, GUI smoke, design check, combined verify, live GitHub read, `delivery_check` | PASS — every command exit 0, `delivery_check` `ok: true`, `failures: []` | this file |

## Files changed by G8

- Added `docs/planning/operations/ws-kanban-github-sync-g8-20261127.md` (this file). Nothing else.
- `dist/gui-experimental.cjs` was rebuilt by the build step; no source change produced it, and the
  resulting fingerprint is recorded above.

## Post-write re-check

`node scripts/design-check.mjs` was re-run after this file was written, from the component root, exit
code `0`: `checked 17 UI files and 89 shipped files` (this evidence file is counted) and
`0 problems`. The same command was run once more after the final wording edit and again exited `0`.
