# 2026-11-27 — Kanban GitHub sync: G5 live proof

Status: **PASSED for the steps below**, with the limits listed at the end. This is a live proof against the
private repository, not an in-memory test.

- Target: `jtmb/kanban-board-sync` (repository ID `1474817066`, private, verified by `gh api`).
- Proof branch: `proof/20261127`; base head `c63ef758345612def22188ea19a4ae5e5daaeed8`.
- Shared board ID: `proof20261127board01`; document `board.json`; interval 15,000 ms.
- Local project key: `100c05211bfe2ceef0724159a1a5b1ea4073e680`; project directory
  `<checkout>/plugins/kanban`.
- Replicas: `proof-a` (port 48001, settings mode `seed`) and `proof-b` (port 48002, settings mode `join`).
- Commit history was appended only to `proof/20261127`; no command targeted `main`, no source code was pushed,
  no collaborator was invited, and no token was printed.

## Isolation

Two private `opencode-cli serve` processes on loopback only (`127.0.0.1:48001`, `127.0.0.1:48002`), no
`--service` flag. Each instance had its own settings file at `<instance>/settings/sync.json`, its own
OpenCode data/config/cache state, and a random per-instance `OPENCODE_SERVER_PASSWORD`. Scratch root:
`artifacts/temp/kanban-github-live/` (instances `a/` and `b/`).

The probe-verified XDG recipe alone did **not** isolate this Windows build: `opencode-cli debug paths` still
resolved config to `<home>/.config/opencode` and the project's own `opencode.jsonc` loaded every
monorepo plugin, producing a duplicate `opencode-kanban`. The working recipe used, in addition to the XDG
variables, `HOME`, `USERPROFILE`, `OPENCODE_CONFIG_DIR`, `GH_CONFIG_DIR` (pointing only at the existing
GitHub CLI auth), and `OPENCODE_DISABLE_PROJECT_CONFIG=1`. This was verified with `opencode-cli debug paths`
and the plugin list: only `opencode-kanban` remained active. The project config was not edited.

One earlier private start was stopped before any board action when that probe showed the project config was
still loading: it reported `opencode-kanban` as failed with `Duplicate plugin ID` and had loaded the other
monorepo plugins into its own isolated process. It used only the isolated data directory, made no GitHub
call and touched no owner service; all timings and results below are from the correctly isolated restart.

## Step results

All timestamps are UTC. GitHub commit times are second-precision `committer.date`; local timings are from
`DateTimeOffset.UtcNow`.

| Step | Command / interaction | Result |
| --- | --- | --- |
| 1. Start A and bind Seed | `POST /api/session` at the project directory; RPC `syncPreview`, then `syncBind` | Session `ses_de1844721ffesMcAkNY2ZDloM7`, project `100c05211bfe2…`; preview `connected:true`, `private:true`, account `jtmb`, `writeAccess:"verified"`, remote absent, empty local board. Seed commit `17cd536e60ef4fbae4c827ac020df839652ef86d` at 19:29:42Z; backup written at 19:29:40.997Z; status `connected` at 19:29:49.510Z. Remote document: schema 2, boardId `proof20261127board01`, 0 cards, 4 columns (Todo/In Progress/Review/Done), 457 bytes. |
| 2. A creates a card | RPC `mutate`, `op.version=1`, `kind:"create"`, title `G5 proof card A`, column `todo` | Reply at 19:30:08.801Z in 32 ms; local version 2; card `mwzdlpgb-0-xfrx1m`. First new head observed 19:30:13.274Z (4,472 ms after reply); commit `636669f2b6c4e26057c06ca46c313f22cdeedd89` dated 19:30:12Z. GitHub document contains the title exactly once, column `todo`. |
| 3. Start B and pull without a panel | New isolated server; session `ses_de1830175ffe5o6I8rqgHbts1Q`; RPC `syncPreview`, `syncBind` (Join) | Bind at 19:30:56.184Z; first RPC `read` returning the card at 19:30:58.508Z — **2,329 ms** after bind, well inside one 15 s interval. No panel was opened. |
| 4. B comments and moves | RPC `mutate`: comment (version 1→2) then move to `in_progress` (2→3) | Comment reply 19:31:11.099Z, move reply 19:31:11.112Z. B published `8df22a55050bf2eeb69edd4712e20812cf96f11e` (dated 19:31:14Z); A's next RPC `read` showed comment `mwzdn1iv-0-5s455r` by `proof-b` and column `in_progress` at 19:31:21.056Z, **7,058 ms** after the commit date. |
| 5. Same-field race | Both settings set `paused:true` (statuses both `paused`), then each `mutate` set a different title from local version 3 (A reply 19:31:36.003Z, B 19:31:36.013Z); both settings set `paused:false` together | Remote title `Race title from A`; commit `26a78121ab85b9aed54b59dcdd19b863f064be54` (dated 19:31:43Z). B's `syncConflicts` returned kept `Race title from A`, attempted `Race title from B`, reason `Changed since this edit was made.`, `canReapply:true`; a conflict-receipt commit `e411db659d6d601b0a915c0d4f5e6ce7ca137bd7` (19:31:46Z) followed. No silent loss. Reapply at 19:32:04.497Z produced B local version **6** and commit `fe9e7694cbee5e645a401a553a857271604d9d0c` (19:32:08Z); remote title became `Race title from B` and B's conflict list emptied. |
| 6. Kill B with an unconfirmed edit | RPC `mutate` create `G5 restart card B` (version 6→7), then `Stop-Process` immediately | Reply 19:32:19.702Z (7 ms), process killed 19:32:19.725Z — **26 ms after reply**, before publication; branch head stayed `fe9e7694…`. Restarted B at 19:32:28.235Z; publication observed 19:32:38.037Z (9,805 ms after restart) at `4480f7d00efc031a64bb702ce2c8a613d0774da0` (dated 19:32:37Z). `compare/fe9e7694…4480f7d0` contains exactly **1** commit; the document contains the new card exactly once; B status `connected`, pending 0, conflicts 0. Head unchanged after a further 20 s (no echo commit). |
| 7. Verify remote documents | Every `board.json` revision on the branch fetched raw at its commit | All revisions: schema 2, boardId `proof20261127board01`, exact top-level keys `accepted,board,boardId,conflicts,schema,updatedAt`, exact board keys `activity,cards,columns,comments,customFieldDefs,links,version`. No `sessionID`, `notifications`, local path, `C:\`, `/Users/`, `/home/`, `%USERPROFILE%`, `file:///`, WSL or UNC marker anywhere. Card and comment keys are the shared allowlist only. The retained conflict record contains only `actor,attempted,createdAt,entity,field,id,kept,opId,reason`. |
| 8. Stop and clean up | `Stop-Process` for both saved PIDs; listener check | A PID 32144 and B PID 16660 stopped; `Get-NetTCPConnection -State Listen -LocalPort 48001,48002` returned no listeners (exit 0). Scratch evidence left under `artifacts/temp/kanban-github-live/`. |

## Proof-branch commits

| Commit | Time (UTC) | Purpose |
| --- | --- | --- |
| `f94ed25698646f779d954e2860f9c0794143d396` | 19:12:59 | Initial commit |
| `c63ef758345612def22188ea19a4ae5e5daaeed8` | 19:13:16 | Document private Kanban data store (base head) |
| `17cd536e60ef4fbae4c827ac020df839652ef86d` | 19:29:42 | Seed Kanban board |
| `636669f2b6c4e26057c06ca46c313f22cdeedd89` | 19:30:12 | Card A |
| `8df22a55050bf2eeb69edd4712e20812cf96f11e` | 19:31:14 | B comment and move |
| `26a78121ab85b9aed54b59dcdd19b863f064be54` | 19:31:42 | Same-field race, A accepted |
| `e411db659d6d601b0a915c0d4f5e6ce7ca137bd7` | 19:31:46 | Conflict receipt |
| `fe9e7694cbee5e645a401a553a857271604d9d0c` | 19:32:08 | Reapply retained alternate |
| `4480f7d00efc031a64bb702ce2c8a613d0774da0` | 19:32:37 | Restart card B (final head) |

The accepted receipt map showed distinct replica IDs: A `61ec6a6c-231a-4a25-a733-dc3cca92fe4b`, B
`57373929-38e9-4605-944b-c6ea9e605a37`. Both instances authenticated as the same GitHub account (`jtmb`),
so this proves separate replicas and storage, **not** two people's account access.

## Representative commands

```powershell
# Start one isolated server (values shown without the random password)
$env:HOME="$root/a/home"; $env:USERPROFILE="$root/a/home"
$env:OPENCODE_CONFIG_DIR="$root/a/config/opencode"; $env:OPENCODE_DISABLE_PROJECT_CONFIG='1'
$env:OPENCODE_KANBAN_HOME="$root/a/settings"; $env:OPENCODE_SERVER_PASSWORD='<random>'
$env:GH_CONFIG_DIR="$env:APPDATA\GitHub CLI"
opencode-cli.exe serve --hostname 127.0.0.1 --port 48001

# RPC shape
POST http://127.0.0.1:48001/api/rpc/opencode-kanban.server/mutate?location[directory]=<checkout>/plugins/kanban
{"input":{"sessionID":"ses_…","op":{"version":1,"actor":"proof-a","change":{"kind":"create","input":{"title":"G5 proof card A","columnId":"todo"}}}}}

# Remote read at an exact commit
gh api --hostname github.com -H 'Accept: application/vnd.github.raw+json' \
  'repos/jtmb/kanban-board-sync/contents/board.json?ref=<sha>'
```

All RPC calls above returned HTTP 200 with `output`; `gh api` checks returned exit 0; the final listener
check returned exit 0.

## Honest limits

- **No GUI panel was open.** The proof used RPC `read` and `mutate` only. The G5 clause "A's already-open
  panel updates" is therefore **not** exercised here; packaged Desktop panel behavior remains the owner's
  check. Both servers ran as private local processes, not as two owner Desktop profiles.
- **Same GitHub account.** Both replicas used `jtmb`; this is separate storage and replica IDs, not two
  accounts or two computers. The peer's real machine was not touched.
- **Explicit bind, not automatic seed.** On this build the worker starts in `needs-attention` until the
  configured board is explicitly confirmed. The proof called `syncPreview` then `syncBind`; the seed commit
  happened during that bind, not by merely starting the server. This matches the G4S design but differs from
  a "startup seeds by itself" reading.
- **Isolation deviation.** The XDG variables alone did not redirect config on Windows 2.4.2; the extra
  variables listed above were required, and the server was kept off the project config so the monorepo's
  other plugins did not load. No owner config or source file was edited.
- **Conflict resolution visibility.** The resolving replica (B) cleared its conflict; the other replica (A)
  still lists the same record with `canReapply:false`, and the remote document retains it as an audit
  record. That is a recoverable, non-actionable record, not a second winning value. It is recorded here as
  observed behavior, not claimed as a clean UI state.
- **Transient RPC availability.** Immediately after a fresh server or session load, an RPC call could return
  `rpc.unavailable`; the same call succeeded seconds later. Timings above start after a successful bind.
- **Proof data is synthetic.** The branch contains only proof cards, a proof comment, and conflict audit
  records. Nothing from the owner's board was published.
