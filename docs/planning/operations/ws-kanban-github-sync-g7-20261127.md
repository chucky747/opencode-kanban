# 2026-11-27 — Kanban GitHub sync: G7 documentation and operability

Status: **docs delivered and checked**; source was not changed. The join, seed, disconnect and restore behaviour
described here was exercised in G5/G6, and the limits that remain open are listed at the end.

## Docs changed

| File | Change |
| --- | --- |
| `README.md` | Under **GitHub Sync**: interval presets; new **Joining from another computer** procedure (install the same build, own GitHub account and granted repository access, open project and Board, Settings → Kanban → GitHub Sync + Test connection, backup then Join not Seed, expect shared counts and Connected, resume if paused); shared vs local lists; safety (no relay server, private repository only, deletion keeps commit history, never copy `identity-*.json` between active servers, schema 2); restore a local backup; disconnect. |
| `docs/ARCHITECTURE.md` | Lifecycle: per-platform settings folder (`%LOCALAPPDATA%`, `~/Library/Application Support`, `$XDG_DATA_HOME`, default `~/.local/share`) and the `OPENCODE_KANBAN_HOME` override; the `opencode-kanban.settings` IPC writer in Desktop main (`src/gui/settings-ipc.ts`) with server-only reads; Seed/Join backup and exact-head flow; new restore bullet (local import into an empty project, remote never rewritten); interval presets 15/30/60/120/300 s validated on the service; cooldown persistence already stated; receipt window 2,000 exact IDs, no compaction, stops with `receipt_window_full`; schema 2; the clone/restore identity rule (never copy an identity file between active servers). New **Headless setup without the Settings page** subsection: documented settings file with `mode` `seed`/`join`, `approval { head, version }` for a non-empty Join, then RPC `syncPreview`, `syncBind`, `syncStatus`/`syncNow`/`syncConflicts`/`syncDisconnect`/`syncReload`; RPC never writes `sync.json`. |
| `docs/TESTING.md` | New **Live two-server GitHub proof** section with the isolated-server environment, preview/bind RPC calls, exact-commit `gh api` read, listener cleanup, and the recorded-evidence links. New **Honest limits of the live proof**: no GUI panel in G5, same GitHub account, no packaged Desktop window observed, isolation needs more than XDG. Also promoted the stray `# GitHub sync worker coverage` heading to `##`. |
| `HANDOFF.md` | New 2026-11-27 G7 entry: current state, open items, next action. |

No source file, manifest, generated agent or memory file was edited. `npx --yes bun run verify` rebuilt the
tracked `dist/gui-experimental.cjs` from unchanged source.

## G7 check mapping

- README, architecture, testing and handoff cover scope, identity, credential selection, history exposure, user
  join, no relay service, timing, pause/unlink/recovery and limitations — see the table above.
- The runbook commands and join steps match what was exercised in G5/G6:
  - join on an isolated profile with `mode join`, a backup written first, `connected`, the owner's counts
    (`14` cards, `73` comments), sentinel absent from the remote, production head unchanged
    ([G6](ws-kanban-github-sync-g6-20261127.md));
  - exact-head seed, comments/moves both ways, same-field conflict retained, restart with an unconfirmed edit,
    zero echo commit ([G5](ws-kanban-github-sync-g5-20261127.md));
  - disconnect keeps the local copy; restore from the pre-join backup imported byte-identically into an empty
    project on the isolated server (G6, section C).
- Active decision IDs: `github-sync-private-repo`, `github-sync-seed-once`,
  `github-sync-conflict-keeps-both`, `github-sync-replica-identity`, `github-sync-settings-native`,
  `github-sync-credentials-and-sharing` in the reviewed note `docs/memory/github-sync.md` (origin
  `user-instruction`, 2026-11-27 question-tool answers and the “Move sync only” amendment).

## Checks

`npx --yes bun run verify` from `plugins/kanban`, exit code `0`. Unedited tail:

```text
$ vite build
dist/gui-experimental.cjs  170.72 kB │ gzip: 49.01 kB
✓ built in 1.15s
bun test v1.4.5 (a7733435c)

 247 pass
 0 fail
 1642 expect() calls
Ran 247 tests across 18 files. [8.38s]
$ tsc --noEmit
checked 17 UI files and 87 shipped files
icons used (24): arrow-left, arrow-up, bubble-5, bullet-list, checklist, chevron-down, chevron-left, chevron-right, circle-exclamation, close, copy, folder, github, layout-left, link, magnifying-glass, plus, settings-gear, sliders, speech-bubble, square-arrow-top-right, task, trash, warning - all in IconName: true
0 problems
```

`node scripts/design-check.mjs` is the last step of that run: `0 problems` over 17 UI files and 87 shipped files,
which includes the four edited Markdown files and this evidence file. Only the quoted block above was edited
afterwards; `node scripts/design-check.mjs` was then re-run on the exact final files and again printed
`0 problems` (exit code `0`).

`python plugins/project-memory/scripts/repo_memory.py check plugins/kanban` from the monorepo root, exit code `0`:

- `count: 3`, `review_required: 0`, `unresolved_claims: 0`, `incomplete: 0`, `unrecorded: 0`.
- All six `github-sync-*` claims report `status: active`, `supersededBy: null`, `disputedBy: null`.
- Five `source-changed` warnings, one of them `docs/ARCHITECTURE.md changed after this note was reviewed` for
  `github-sync` (the other four are pre-existing). The note's stored hash therefore predates this G7 edit; a
  reviewed re-apply by the memory curator is the open step, not a hand edit.

## Honest limits and missing facts

- **No packaged Desktop observation.** The native Settings page, the Board shortcut, discovery and persistence
  were not inspected on the installed Desktop for this documentation pass; G5/G6 read the same state through the
  service RPC. The owner's confirmation on the candidate remains open.
- **The join procedure was written from G6, not run on the other developer's computer.** Access, invitation and
  sign-in for that machine stay outside the delivery, as the plan states.
- **Same GitHub account in both proofs.** The two servers were separate replicas under the owner's account, so
  two people's account access is not proven.
- **Restore has no in-app button.** The documented restore is the import into an empty project that G6 exercised;
  onboarding a whole board back into a populated project is not supported and is not claimed.
- **Memory source hash.** As above, the reviewed note needs a curator re-apply after the architecture edit;
  `check` still exits 0 and all claims stay active.
