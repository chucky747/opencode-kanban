# B1 — Kanban server storage and agent tools (2026-11-25)

Binding plan: `~/.opencode/plan/build-framework.md`, B1. **Implemented and checked with fakes; Desktop acceptance remains open.**

## Implementation

- Store: `src/server-store.ts` uses `board.<projectID>` with `{ doc, version, legacyImported? }`, project-scoped reads and optimistic writes. Initial upload and import into an existing board both set the durable migration marker while holding the same write lock. Import adds only absent card IDs, resolves columns by ID/name or appends a needed legacy column, and falls back to the first non-done column for orphaned cards. A racing first agent write falls through from upload to import on the same open. The old window store is never written or removed.
- RPC: `src/index.ts` and `src/rpc.ts` register `read`, `mutate`, `upload`, `importLegacy` and `changed { projectID, version }` on `opencode-kanban.server`; `ping` and `expandPath` remain. Board methods bind the selected host session to the host-resolved `ctx.location` project before touching storage. The `global` sentinel compares normalized directory keys. The panel passes its board directory in SDK call options; the input session ID selects a session and never authenticates the caller.
- Tools: `kanban.list`, `kanban.get`, `kanban.create`, `kanban.update`, `kanban.comment`, `kanban.move`. Direct OpenCode tool IDs use underscores per the SDK documentation. Each call resolves its own project and asserts `kanban.<tool>` on `project:<id>`. The title prefix is for display only. Agent moves into Review or Done require a marked path- or URL-bearing comment from the exact session in the tool execution context. Legacy comments without `sessionID` remain readable but cannot satisfy the gate.
- Tests: `src/server-store.test.ts`, `src/tools.test.ts`, `tests/gui_smoke.test.mjs`. Component docs: `README.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md` and `HANDOFF.md`.

## Local verification — corrections on `4f6e172` plus the working B1 candidate

Windows, commands from `plugins/kanban` unless scoped to the repository root:

| Command | Exit | Output |
|---|---:|---|
| `npx --yes bun test` | 0 | `bun test v1.4.5 (a7733435c)`; `159 pass`, `0 fail`, `390 expect() calls`; `Ran 159 tests across 11 files. [2.41s]` |
| `npx --yes bun run typecheck` | 0 | `$ tsc --noEmit`; no diagnostics |
| `npx --yes bun run build` | 0 | Vite `v7.3.8`; `30 modules transformed`; `dist/gui-experimental.cjs  134.74 kB │ gzip: 37.47 kB`; `built in 884ms` |
| `node scripts/design-check.mjs` | 0 | `checked 14 UI files and 57 shipped files`; 23 icons, `all in IconName: true`; `0 problems` |
| `node --test tests/gui_smoke.test.mjs` | 0 | `tests 11`, `pass 11`, `fail 0`, no skipped tests |
| `git status --short -- plugins/kanban` | 0 | Scoped tracked modifications and untracked new source/evidence; no staged changes made by this lane |
| `git -c core.safecrlf=false diff --stat -- plugins/kanban` | 0 | `22 files changed, 734 insertions(+), 408 deletions(-)` (tracked candidate, including prior B1 work). Seven untracked B1 source/test files add 855 lines; this evidence file is separate. |
| `git -c core.safecrlf=false diff --check -- plugins/kanban` | 0 | No whitespace errors |

The first Bun run preceded the rebuild and saw nine failures in the stale bundle's GUI harness;
the table records the clean run against the rebuilt bundle.

Regression coverage: two distinct same-slug sessions and an unattributed old comment; cross-project
denials on all four board RPCs before KV access, same-project access and normalized `global` matching;
agent-first merge, column mapping, duplicate IDs, marker preservation/refusal, and the upload race.
The compiled GUI smoke test checks first open and reopen, including the untouched original window copy.

Built bundle SHA-256: `3ec3466d885ce967fee8685a364844ca22563493355435ff06beb499e6f3b3c4`.
No files outside `plugins/kanban` were edited by this lane. That local run included no commit, push or
reload; the memory write, the desktop reload attempt and the owner-authorized service restart are recorded
below.

## Live acceptance, 2026-11-25 17:15-17:35 UTC

Owner-authorized: the owner approved one shared service restart through the question tool after the reload
attempt below failed.

- **Module-cache limit (host).** After the corrected `src/server-store.ts` was on disk, `POST /api/location/reload`
  twice left `opencode-kanban` failed with `SyntaxError: Export named 'importLegacyIntoExisting' not found`
  (`err_1c8a278b`, `err_d6e2dcd5`, `err_e801d509`), although the export exists at `src/server-store.ts:65` and
  `npx --yes bun -e "import('./src/server-store.ts')"` lists it. `location.reload` reuses the cached module instance; only a
  fresh process clears it. This is an observed host limitation, not a source defect.
- **After the restart.** `/api/plugin?location[directory]=<project-root>` returned
  `opencode-kanban` `active` with `server:true, rpc:true, gui:true`. The six tools are present as direct tools:
  `kanban_list`, `kanban_get`, `kanban_create`, `kanban_update`, `kanban_comment`, `kanban_move`. They are not
  Code Mode tools (`codemode: false`), so a Code Mode `search` correctly does not list them.
- **Empty board is correct.** RPC `read` (both root and component location, owner session) returned project
  `100c05211bfe2ceef0724159a1a5b1ea4073e680` with `doc:null`, and `kanban.list` returned the four standard columns
  with `cards:[]`. A read-only query of `%APPDATA%\ai.opencode.desktop\drafts.sqlite` found exactly two legacy
  `workspace:plugin.opencode-kanban.board` rows: `opencode.workspace.QzpcVXNlcnNc.cbgl85.dat` (5 cards: Alpha card,
  Beta card edited, Delta full form, Sync check card, Live sync card; four columns, no Review) and
  `opencode.workspace.QzpcVXNlcnNc.f3cm5v.dat` (1 card, B only card). Both are smoke/manual-test fixtures; neither
  maps to this project's panel scope, and root Build's independent host-history sweep (634 rows / 32 project pairs)
  also found no mapping. So this project had no legacy board to upload, and nothing was lost or duplicated.
  Upload-once, agent-first merge and replay refusal stay covered by `src/server-store.test.ts` and
  `tests/gui_smoke.test.mjs`.
- **Tools round trip.** `kanban.create` returned `mwwegy4e-0-s6kj4u` in `in_progress`; `kanban.get` and
  `kanban.list` returned the same card; RPC `read` then returned the same document.
- **Live panel, agent card.** The owner's already-open Board panel showed “B1 — Board on server and agent tools”
  without reload or reopen (owner confirmation). The server `changed` event reached the panel.
- **Live panel edit.** The owner added panel comment `panel-edit-1733`; `kanban.get` returned comment
  `mwweiyeg-0-6yyxmd` (author `me`, 2026-11-25T17:32:41.512Z) and RPC `read` at `version: 2` contains it.
- **Move gate, refusal.** `kanban.move` to `review` before any delivery comment failed with
  “Add a delivery comment with a file path or URL before moving this card to Review or Done.” No column change.
- **Move gate, acceptance.** Delivery comment `mwwem3nj-3-qtxvle` (kind `delivery`, 17:35:08Z) then
  `kanban.move` to `review` succeeded at 17:35:12Z; `kanban.get` shows `columnId: "review"` with both comments and
  the `moved` activity entry.
- **Delivery report.** Sent to root Build `ses_df689131bffeFdT8Ve84iPI1s3` under `REPLY-TO: bf-b1`
  (dispatch `bf-b1-delivery-1735`, host receipt `msg_213c71096001dKSxDNSnlLHmdW`, state `accepted`).
- **Root Build read-back (17:40 UTC, `bf-b1-delivery-root-readback`).** Independent read-back confirmed the exact
  owner-authored delivery comment on `mwwegy4e-0-s6kj4u`, the paired Review refusal/acceptance, and 159/159 on
  their post-delivery suite. They traced both legacy rows to the 2026-11-22 `proj-a`/`proj-b` scratch fixtures
  (scoped projections 5 and 1); both original locations and the archived fixture session now return 404, so
  veyra-core never owned those cards. B1 stays open for (a) live migration parity on a populated board and
  (b) an independently observed already-open-panel create plus field edit. Neither is available without a
  populated legacy board for this project; no board change was requested.
- **Cross-project live refusal: not exercised.** The plugin is loaded per location and the earlier foreign
  disposable location exposed no Kanban RPC (`rpc.unavailable` does not prove handler refusal). This is a
  host/environment limit for the live check; it stays covered by `tools.test.ts` (“all board RPC methods reject
  sessions outside the host destination before storage access”) and the per-project `server-store.test.ts` cases.
- **Final suite on the current files.** `npx --yes bun run build` exit 0 (`dist/gui-experimental.cjs 134.74 kB`,
  gzip 37.47 kB); `npx --yes bun test` exit 0, `159 pass`, `0 fail`, `390 expect() calls`, 11 files, 11.28s;
  `npx --yes bun run typecheck` exit 0; `node --check dist/gui-experimental.cjs` exit 0;
  `node scripts/design-check.mjs` exit 0, `checked 14 UI files and 58 shipped files`, `0 problems`.
  SHA-256 of the built bundle is unchanged: `3ec3466d885ce967fee8685a364844ca22563493355435ff06beb499e6f3b3c4`.
- **Memory note.** `docs/memory/board-on-server.md` (saved through `repo_memory.py`, origin `user-instruction`,
  review reference “2026-11-25 operator question-tool answer: move board to server”), SHA-256
  `7e075b8916f95dc368853414b60d0c75acf0ba09abfcf2a59ee252cdc9b2ce67`.

## Desktop acceptance — Kanban owner

1. Record existing card counts and titles before cutover. Compare after upload, then reopen and confirm no duplicate. In a disposable project, create an agent card before first panel open and confirm legacy cards merge once without modifying the agent card.
2. Confirm actual OpenCode RPC destination routing (including worktree/`global` cases), project isolation, and that the six tools are available as direct calls with the correct permission behavior. Create a card while the panel is open and see it appear without reloading. Edit it in the panel, then read the same card with `kanban.get`.
3. Attempt Review/Done with a marked path-bearing comment from another same-prefix session; confirm refusal. Add the same comment from the moving session and confirm success and author/activity. Check optional remote Swarm switching if used.
4. The SDK uses flat KV with no atomic compare-and-swap across processes, has live-only RPC events, and does not expose a handler's caller session ID. Panel RPC uses the supplied session ID on the authenticated OpenCode connection; agent tools use the host call context and explicit permission assertions. A Swarm project without an existing session cannot open its board through this session-scoped RPC.
