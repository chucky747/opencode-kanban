# Kanban K1 — owner evidence

Status: OPEN — host capability gap; item not delivered. No tool registered, no shadow store. The parity
assertion cannot be met without a tool; the foreign-project assertion has nothing to refuse. The only
observation that holds is plugin inventory (Kanban active while Orchestration failed), which is not a
panel check.

- Work item: `PCOD-20261123/K1` (binding plan row 8), requester `ses_df689131bffeFdT8Ve84iPI1s3` (Build),
  bootstrap receipt `msg_20a858bbd001nB4rATqAhNr75D`.
- Binding contract: `~/.opencode/plan/project-coordinator-owner-dispatch.md`, row `8 · K1 · Kanban`.
- Owner chat: `ses_df5f0368affeuS0dz0hQhstDhZ` (kanban), now rooted at `plugins/kanban`.
- Date: 2026-11-23. Host: OpenCode Desktop 2.4.1 (`opencode v2.4.1`), plugin `opencode-kanban`
  `{server, rpc, gui}` = active.
- Scope: read-only board/card lookup from the same canonical per-project board; no mutation, no
  second store, no Orchestration dependency. No restart, reload, goal or plan change was made.

## Result

The canonical board exists only in the Desktop window store. On 2.4.1 the renderer persists it in the
Electron user-data database `drafts.sqlite`, table `state`, while the server plugin API's
`ctx.storage` reads a separate server KV backend. No supported server→Desktop read was found, so the
component registered no `kanban_*` tools rather than mirror the board. The limitation, the dated
handoff and the repro are recorded in the component (`HANDOFF.md`, `README.md`,
`docs/ARCHITECTURE.md#agent-lookup-storage-parity`). This is a storage boundary, not a restart defect.

## Evidence

Items 1, 3 (probe), 4 and 5 were re-checked by the orchestrator; item 2's isolated probe was run by the
implementer; item 6 is the component diff.

1. **Canonical board location (orchestrator, read-only).** `%APPDATA%\ai.opencode.desktop\drafts.sqlite`,
   `state` table, row key `workspace:plugin.opencode-kanban.board`, namespaces
   `opencode.workspace.QzpcVXNlcnNc.cbgl85.dat` (8385 bytes) and
   `opencode.workspace.QzpcVXNlcnNc.f3cm5v.dat` (1043 bytes). Opened `?mode=ro`; the implementer
   decoded both through the panel's own `boardHandle().read()` (4 columns / 5 cards and 4 / 1) and
   recorded equal document hashes before and after; no card content was captured.
2. **Server plugin storage is separate (implementer probe, isolated 2.4.1).** On an isolated instance the
   implementer's real `ctx.storage.get` missed `board`, the GUI key variants and each observed
   `name:key` pair, `ctx.storage.scan({prefix:""})` returned `[]`, and a disposable non-board control
   round-tripped in that instance's `kv`.
3. **Shared server `kv` (orchestrator, read-only, corrected).** `~/.local/share/opencode/opencode.db`
   table `kv` holds 78 rows; none has the plugin prefix
   `plugin:006f00700065006e0063006f00640065002d006b0061006e00620061006e:` (the plugin id stored as
   UTF-16 hex, `opencode-kanban`), so the shared server has no Kanban rows. An earlier query for
   `%kanban%` returned 0 but proved nothing: the stored key never contains the plain name. The isolated
   probe in item 2 carries the separation claim; this query only confirms the shared server side.
4. **API boundary (orchestrator).** `dist/promise/storage.d.ts` exposes `get(key)` / `scan({prefix})`
   with no `{server, directory}` scope (`dist/gui/host-apis.d.ts` has the scope, window-only). Probes of
   `/api/tool`, `/api/storage` and `/api/plugin/storage` returned HTTP 404.
5. **Standalone observation (inventory only).** `GET /api/plugin` at this snapshot: `opencode-kanban`
   active with `server=true`; `plugins/orchestration-plugin` failed. This shows the plugin loads while
   Orchestration fails; it is not a live panel render, so K1's third assertion is not claimed as passed.
6. **Checks, from `plugins/kanban`.** `npx --yes bun test` → 139 pass, 0 fail, 290 `expect()` calls,
   9 files, 1.83 s (orchestrator re-run). `npx --yes bun run typecheck` → exit 0.
   `node scripts/design-check.mjs` → `checked 14 UI files and 50 shipped files`, `0 problems`.
   Implementer's `npx --yes bun run build` in a disposable copy: 27 modules, 137.40 kB (38.40 kB gzip),
   bundle byte-identical to the checked-in file.
7. **Diff scope.** Three files, documentation only: `HANDOFF.md` (+9), `README.md` (+4),
   `docs/ARCHITECTURE.md` (+48). No source or test files added. Nothing outside `plugins/kanban` was
   changed by this work; the checkout is otherwise dirty from other owners and was left untouched.

## Dispatch and model

Implementation ran on `general` child `ses_df577b489ffepVuD8l7BmZK7cY`; host records show
`agent=general`, `model=openai/gpt-6.2-sol`. The K1-VERIFY probe ran on `general` child
`ses_df56c408bffeBFEzXd0CHHdBbs`, `model=openai/gpt-6.2-sol`. The independent review ran as `reviewer`
child `ses_df1ac8debffez0jGtPjOL27EkE` on `claude-agent/opus` (Opus 5.5). The agent-framework manifest
matched at review time (`check.mjs` → `status: ok`); the earlier drift that blocked generated roles had
been resolved by the host's own regeneration before the review.

## Remaining options (decision for Build/owner)

- **A. Accept the limitation** for K1; the row stays OPEN and its parity assertion unmet.
- **B. Unsupported direct read of `drafts.sqlite`** (derive `opencode.workspace.<base64>.<fnv1a>.dat`):
  rejected here. The layout is private, the algorithm is observed on 2.4.1 and not verified against the
  host source, a wrong mapping could expose another project's board (breaking the foreign-project
  assertion), and it would add a Bun-only SQLite dependency to a host-agnostic plugin.
- **C. Window-mediated RPC bridge** (server tool emits an RPC event, the window handler reads the
  canonical handle and calls back a server method): no shadow store and uses supported APIs, but the
  host cannot attribute the reply (see K1-VERIFY). It also needs an open Desktop window and cannot be
  exercised live while the shared service reload is unauthorized.
- **D. Host-provided read-only bridge** to the scoped store: not present in 2.4.1.

No restart was performed and no goal was set or changed. Recommended next action: Build records the
blocker in the rollout ledger and decides A, or obtains owner approval for a scoped reload window so B or
C can be validated on the real host.

## K1-VERIFY: RPC bridge design check (2026-11-23)

Question from Build: can the documented GUI listener plus server RPC give an authenticated,
project-matched, one-shot read of the canonical board with no persistent snapshot, no database access,
no widened credentials, no second plugin, and no ambient board data in events?

**Verdict: REJECT.** The window direction is expressible and the host authenticates clients to the
server, but the server cannot attribute a reply to a Desktop window or to the requesting project. The RPC
`location` is a routing selector, not a caller identity.

### Method (isolated, no shared reload)

Isolated `opencode-cli.exe serve` (2.4.1, private `HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`,
`TEMP`/`TMP`, `XDG_*`; generated credential) with a dependency-free ESM fixture registering one method
`answer` and one event `ask`, under `%LOCALAPPDATA%\Temp\opencode\k1-rpc-4e6f` (removed afterwards;
only TIME_WAIT sockets on port 43826 remained). An authenticated SSE listener received the event; two
callbacks then arrived on separate connections with distinct `X-K1-Caller` headers, both reusing the
event nonce and targeting its directory.

### Measurements

- Handler context was identical for the self-call and both external callbacks: `keys = ["signal","error"]`.
  No caller, client, identity, principal, session, project, location, directory, window, headers,
  request or auth field was present.
- Both external callbacks returned HTTP `200` `{"output":{"ok":true,"nonce":"n1"}}`. The host does not
  bind the answer to the client that received the event, so any credentialed client at the destination
  can answer.
- A callback with no server credential → `401 Authentication required`; a callback targeted at a second
  fixture directory → `400 rpc.unavailable`. Server authentication and destination routing work;
  responder attribution does not.
- SSE event payload contained only the declared `data` fields plus the host envelope and the emitting
  instance's `location`; no board data and no reply identity.
- The handler closure could read the destination plugin instance's `ctx.location` (same project id for
  both replies); it describes the destination, not the responder.

### SDK boundary

Installed declarations are `@opencode/plugin`, `@opencode/client`, `@opencode/schema` **2.3.2** (verified
from their `package.json`). During the probe the 2.4.1 archives were fetched from npm into the fixture and
compared: the RPC, schema RPC, client RPC and client API declaration files were byte-identical; the GUI
declaration files differed, but the `ctx.client` → `RpcApi` route was present in both. The 2.4.1 archives
were not retained, so no 2.4.1 hashes are recorded. `storage.d.ts` and `gui/host-apis.d.ts` were compared
only in 2.3.2.

| Boundary | Declaration (installed 2.3.2; runtime behaviour matched on 2.4.1) |
|---|---|
| Handler context has only `signal` and `error`; `emit` takes name and data only; server-side client forbids `location`/`headers` | `@opencode/plugin/dist/promise/rpc.d.ts:5-21` |
| Event data is object-shaped; the payload carries a `location: Location.Ref` and no reply identity or recipient | `@opencode/schema/dist/rpc.d.ts:23-35,98-111` (envelope at 104-108) |
| Client `RpcCallOptions` allows a destination `location` and inherits outgoing `headers`; neither reaches the handler | `@opencode/client/dist/promise/rpc.d.ts:7-9`; `.../generated/client.d.ts:7-11` |
| Window direction expressible: window `SetupContext` inherits `ctx.client` from `BaseContext`; `ctx.client.rpc(Contract)` yields methods plus `events.on`/`events.subscribe` | `@opencode/plugin/dist/gui/context.d.ts:11`; `.../gui/core.d.ts:302-312`; `@opencode/client/dist/promise/rpc.d.ts:11-31` |

The live Desktop renderer was not exercised (that needs the unauthorized reload); the decisive gap is
server-side and was measured.

### Shared instance and hygiene

No repository file, shared config, credential or service was changed or reloaded. Shared
`GET /api/plugin` after the probe: `opencode-kanban` active; `plugins/orchestration-plugin` failed. Its
error ref changed over the session (`err_fb9fc6a9` → `err_1b5b97f9` → `err_60bb65af`) with no
established cause; it had already changed before the probe, so it is not attributed to this check.

### What a supported bridge would need

A host-mediated one-shot request/reply channel bound to an authenticated Desktop window and the
host-resolved canonical project, or an authorized project-scoped read of the canonical plugin store for
server tools that creates no second store.

## Evidence handoff: exact probe mechanics (2026-11-23)

Requested by Build (`K1-VERIFY-ACK`). Recovered from the completed probe's own captured output, not rerun.

- **CLI (verified present, `--version` → `opencode v2.4.1`):**
  `$env:APPDATA\ai.opencode.desktop\cli\2.4.1-x64\opencode-cli.exe`
- **Launch:** `& $cli serve --hostname 127.0.0.1 --port 43826`, working directory `<root>\project`,
  with the environment below. Readiness was detected from the server's own output, then `GET /openapi.json`.
  `<root>` was `%LOCALAPPDATA%\Temp\opencode\k1-rpc-4e6f` (removed after the probe).
- **Environment variable names only (no values):**
  allowlisted from the parent process — `PATH`, `PATHEXT`, `WINDIR`, `SYSTEMROOT`, `COMSPEC`,
  `PROGRAMDATA`, `ALLUSERSPROFILE`, `SYSTEMDRIVE`, `OS`, `PROCESSOR_*`, `NUMBER_OF_PROCESSORS`;
  overridden — `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA` → `<root>\home`; `TEMP`, `TMP` →
  `<root>\tmp`; `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME` →
  `<root>\{config,data,state,cache}`; `OPENCODE_DB` = `<root>\data\fixture.db`; `OPENCODE_CONFIG` =
  `<root>\probe.json`; `OPENCODE_DISABLE_EMBEDDED_WEB_UI` = `1`. `debug paths` reported config, data and
  `data\fixture.db` under that root.
- **Config shape:** `probe.json` = `{"update":"disable","plugins":["./fixture"]}`. `./fixture` is a plain
  ESM `index.js` default export `{ id, setup }`; no packages installed and no workspace plugins listed.
- **Inventory exclusion:** the primary proof is the isolated config, which lists only `./fixture`, and the
  fact that `opencode-kanban` appears nowhere in the isolated capture. The captured
  `GET /api/plugin?location[directory]=<fixture project>` samples returned an empty `data` array (before
  the fixture registered), so they are reported as observed and are not relied on as the proof.
- **Credential:** the isolated server's own generated credential was read from its startup output and used
  only inside that instance; captured logs replaced `server password <value>` with a redaction marker.
- **Related host note:** the OpenAPI description of `/api/event` says it subscribes to events
  "across all server locations", consistent with the measured absence of per-location request/response
  binding.

## Independent review (Opus 5.5) and applied corrections

Review child `ses_df1ac8debffez0jGtPjOL27EkE`, `claude-agent/opus`, read-only, with no shell: it verified
the plan mapping, the component diff by reading, the SDK citations and the rejection logic, and returned
PASS WITH FINDINGS. Corrections applied here:

- Corrected the shared-`kv` check to the UTF-16 hex plugin prefix (the `%kanban%` query was vacuous).
- Corrected the SDK heading to installed 2.3.2 with an explicit 2.4.1 comparison scope and no retained
  2.4.1 hashes.
- Downgraded the third assertion from "passes" to an inventory-only observation.
- Described the `drafts.sqlite` namespace algorithm as observed, not verified against host source.
- Corrected two citation line numbers (`schema/dist/rpc.d.ts` envelope; `gui/context.d.ts`).
- Named the probe session/model, the reviewer, and the three measured handler observations.
- Relabelled the status from BLOCKED to OPEN, per `RULES.md`.

Open decisions this review leaves to Build:

1. **Authorization record.** The implementer read `drafts.sqlite` read-only and decoded two existing
   boards (one likely another project's; no card contents captured). Build should record whether that
   read was within K1's authority.
2. **Rejection basis.** State the basis as "the host cannot attribute or correlate the reply to the
   canonical project" rather than "no responder authentication"; the review judged attribution the
   accurate framing.
3. **Third assertion.** Decide whether inventory evidence is sufficient for "Kanban still serves its
   board with Orchestration absent", or whether it stays open pending a live panel check.
4. **Version scope.** Decide whether the storage and GUI boundary claims need 2.4.1 declarations hashed
   and cited, not just the 2.3.2 installed files.
