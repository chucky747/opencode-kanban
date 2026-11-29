# 2026-11-29 — Kanban sync: one repository, one board file per project

Card `mx24zkbg`. Replaces the per-branch shared-board design (one `board.json` per branch in
`jtmb/kanban-board-sync`) with one repository, one file per project, all on the default branch. Everything here was
implemented and tested locally. **Nothing was pushed or published**: no network call, no `gh` invocation and no
credential was used.

## What exists after this change

| File | Role |
|---|---|
| `src/sync/layout.ts` | Pure rules: slug derivation, collision suffixes, the index document, rename, archive, explicit slug migration. No clock, network or filesystem. |
| `src/sync/library.ts` | The repository layer: schema-2 board file codec, `create`, `read`, `publish`, `rename`, `migrateSlug`, `archive`, `migrateLegacy`, `verify`. |
| `src/sync/github.ts` | `CommitRequest` accepts `files` (1–64) and `commit` writes every addition in one `createCommitOnBranch` mutation. The single-file request keeps its full document validation. |
| `tests/multi_project_layout.test.ts` | 12 tests against an in-memory repository with the real head/read/commit contract. |
| `src/sync/github.test.ts` | One new transport test for the atomic multi-file mutation and its refusals. |

`plugins/kanban/README.md`, `setup.md`, `assets/` and any other plugin are untouched. No credential path was added:
the library takes the existing `GitHubTransport`, so the `gh` sign-in and `OPENCODE_KANBAN_GITHUB_TOKEN` behaviour are
exactly as before.

## File layout

```
boards/index.json                        the only directory a reader consults
boards/<slug>.json                       one schema-2 board per project
boards/archive/<slug>-<stamp>.json       archived copy, written by delete
```

Sample `boards/index.json`, produced by `encodeIndex` (canonical key order, one line on disk):

```json
{
  "schema": 2,
  "updatedAt": "2026-11-29T12:00:00.000Z",
  "projects": [
    { "id": "project-veyra", "name": "Veyra Core", "file": "boards/veyra-core.json" },
    { "id": "project-agent", "name": "Agent Office", "file": "boards/agent-office.json" }
  ],
  "archived": [
    {
      "id": "project-collision",
      "name": "Veyra-Core",
      "file": "boards/veyra-core-2.json",
      "archive": "boards/archive/veyra-core-2-2026-11-29T12-00-00.000Z.json",
      "archivedAt": "2026-11-29T12:00:00.000Z"
    }
  ],
  "retired": []
}
```

- `projects` maps project ID and name to its file, so a reader never guesses. `entriesByName` is exact first, then a
  single case-insensitive match; an ambiguous name is not resolved.
- `archived` keeps the original `file` and the `archive` copy.
- `retired` lists files an explicit slug migration left behind; their slugs stay taken.

Each `boards/<slug>.json` is:

```json
{
  "schema": 2,
  "projectId": "project-veyra",
  "projectName": "Veyra Core",
  "version": 2,
  "updatedAt": "2026-11-29T10:00:00.000Z",
  "boardId": "3f9c…-uuid",
  "board": { "version": 1, "columns": [], "customFieldDefs": [], "cards": [], "comments": [], "links": [], "activity": [] },
  "accepted": {},
  "conflicts": []
}
```

`version` is the publish revision (1 on create, +1 per publish/rename). The shareable subset (`schema 2`, `boardId`,
`board`, `accepted`, `conflicts`, `updatedAt`) is exactly the old wire document, so `validateRemote` still enforces every
existing receipt, conflict, size and hygiene rule on the bytes.

## Rules chosen

- **Slug.** NFKD, accents folded, lowercase, non-alphanumerics collapsed to `-`, trimmed, capped at 48 characters;
  empty or symbol-only names become `project`. `index` and `archive` are reserved, so a project named “Index” gets
  `index-2`.
- **Collision.** First project keeps the plain slug; later ones get `-2`, `-3`, … An existing file is never
  overwritten. Archived and retired slugs stay taken, so an old link cannot resolve to a different project.
- **Rename.** Updates the index name and the board document's `projectName`, bumps the file version, and keeps the
  slug and path. A rename to another active project's name is refused. Moving the file needs an explicit
  `migrateSlug`; the old file is left in place and recorded in `retired`.
- **Deletion = archive.** `archive` copies the board to `boards/archive/<slug>-<stamp>.json`, moves the index entry to
  `archived` and leaves the original file and Git history. Reason: the repository exists to hold shared task history,
  and a delete would make recovery depend on Git history that no reader consults. An archived ID cannot be
  registered again; a new project with the same name gets the next slug.
- **Conflict rule: refusal, not last-writer-wins.** Every write carries the branch head it read (`expectedHead`,
  enforced by GitHub's `createCommitOnBranch`) and the document `version`. A stale version or a head that moved during
  the write throws `version_conflict`; nothing is overwritten and the caller must re-read. Index plus board are one
  atomic commit, so no reader sees an index entry whose file is missing. Both halves are tested, and removing the
  version check makes the stale-writer test fail.
- **Migration is explicit.** A branch that still holds the old `board.json` is reported as `legacy_layout` on read and
  is never imported or overwritten. `migrateLegacy` copies the old document to the new layout on the target branch,
  leaves the old branch untouched, and returns `migrated: false` when it is already registered.
- **Unconnected boards.** No existing path calls the library; the local board, panel and tools are unchanged. The
  pre-existing 289 tests pass unchanged.

## Checks

All commands ran from `plugins/kanban` on the final files. No app, browser, model, service or GitHub call was made.

| When | Command | Exit | Result |
|---|---|---:|---|
| before any edit | `bun test` | 0 | 289 pass, 0 fail, 1,948 `expect()` calls, 23 files |
| after the change | `bun test tests/multi_project_layout.test.ts` | 0 | 12 pass, 0 fail, 99 `expect()` calls |
| after the change | `bun test` | 0 | 302 pass, 0 fail, 2,078 `expect()` calls, 24 files |
| after the change | `bun run typecheck` | 0 | `tsc --noEmit` clean |
| after the change | `bun run build` | 0 | 46 modules, 181.63 kB bundle |
| after the change | `node scripts/design-check.mjs` | 1 | 2 problems, both in `setup.md` (lines 10 and 55) — an untracked file owned by the concurrent plugin README/setup work, not by this card |
| after the change | `bun run verify` | 1 | build, 301 tests and typecheck pass; `verify` stops at the same `setup.md` design-check failure |

Mutation check: with `saved.file.version !== expectedVersion` disabled, the stale-writer test fails; restored, the
suite is green again.

## What would be pushed (not pushed)

A first registration of one project would create, in one commit on the default branch:

- `boards/index.json` — the sample above with that project's entry;
- `boards/<slug>.json` — the schema-2 document with `version: 1`.

A publish would change only `boards/<slug>.json` (`version` + 1). A rename changes `boards/index.json` and that file.
An archive adds `boards/archive/<slug>-<stamp>.json` and changes the index. A migration adds the index and one board
file and never touches the source branch. The commit message is `Create Kanban board for <name>`,
`Update shared Kanban board for <name>`, `Rename Kanban board to <name>`, `Archive Kanban board for <name>`,
`Move Kanban board to boards/<slug>.json` or `Import Kanban board for <name>`.

## Deliberately left out

- **Live GitHub call and push.** The card forbids publishing. The transport changes are exercised by scripted
  `gh` replies and the in-memory repository only; no private-repository API was contacted.
- **Worker/binding wiring.** `setupProjectSync`, `bind.ts` and `worker.ts` still publish the single-file
  `RemoteDocument`; switching them to `BoardFile` plus index registration changes the document schema the existing
  289-test safety suite pins and was not part of this card's test list. The library is the new layout's
  implementation; the next card calls it from bind/worker.
- **Memory and README.** The card forbids memory edits and README/setup edits. The durable decision is proposed to the
  curator through the parent report instead of being written here.
- **Restore of an archived project.** Archiving is one-way today; a restore would be an explicit index operation, not
  a new writable path.

## Design check (resolved)

`node scripts/design-check.mjs` reported two runtime-assumption findings in `setup.md` (lines 10 and 55). That file is
untracked, appeared during this card, and belongs to the concurrent README/setup workstream. This lane did not edit it.
The workstream fixed the guide to probe the runtime with `npx --yes bun` and keep Bun optional; the check exits 0.
No finding named a file changed here.
