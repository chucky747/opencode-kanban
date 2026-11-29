# Kanban isolated G4S pane + ownership check + native Seed (2026-11-29)

Two private packaged-Desktop profiles were used (`run-kanban-g4s-b` for the pre-fix observation and
the server-RPC round trip, `run-kanban-g4s-d` for the post-fix native Seed). The owner service PID
`11376` on `127.0.0.1:28894` was unchanged before, during and after; `/api/info` still reports
`pid 11376`. No tracked file was committed and no file outside `plugins/kanban` was edited.

## Summary

The isolated pane's ownership check falsely refused a chat that was the same chat: the host answered
`GET /api/session/:id` with its `{ data: <session> }` envelope and the check read `id` from the
envelope instead of `data`, so `session.id` was `undefined` and the page said "returned a different
chat". The check now reads the host's envelope, passes for the same chat, still refuses a different
id, and refuses an answer that cannot name the chat with its own code (`session-unidentified`) rather
than calling it a mismatch. With the fix, the pane is writable in a private profile and **Seed was
driven through the pane** (button, confirmation dialog) against a fresh throwaway repository; the
remote commit moved from `ff8410bd` (Initial commit) to `63155dd7` (Seed Kanban board).

The throwaway repository could **not** be deleted: the browser deletion flow reported
`sudoRequired` ("Confirm access"), so it remains private with the README and the seeded `board.json`.
See "Deletion" below.

## 1. Defect: the check read the envelope itself

The write path behind `session-mismatch` is `inspectAccess` in `plugins/kanban/src/gui/main.ts`:

```ts
response = await fetch(new URL(`/api/session/${encodeURIComponent(scope.sessionID)}`, endpoint.url), {
  headers: endpoint.headers, signal, redirect: "error",
})
...
session = await response.json()
if (session?.id !== scope.sessionID) return denied("session-mismatch", "session.id",
  `expected ${text(scope.sessionID)}; got ${text(session?.id)}`)
```

The host's contract is the envelope: its own generated client calls the same route and reads
`value.data` — `@opencode/client` `dist/chunks/service-timing-*.js`, `session.get`:
`path: \`/api/session/${...}\`, ... }.then((value) => value.data)`; and `SessionGetOutput =
Session.Info` in `dist/effect/api/api.d.ts`. The wire body observed from the private service for
`POST /api/session` was `{"data":{"id":"…","projectID":"…","location":{…}}}`.

Observed consequence in the pre-fix profile (`run-kanban-g4s-b`, session
`ses_ddaef0890ffeUv1KdEgN4svuD5`, project `641a36…c530`):

```text
ControlType.Text 'The desktop host refused the ownership check: Desktop's server returned a different chat for this session. The board, sync status and conflict review still work here.'
Access details: ControlType.Text 'session-mismatch · session.id: expected ses_ddaef0890ffeUv1KdEgN4svuD5; got undefined'
```

The pane rendered read-only (no repository input, no `Test connection`, no `Seed`/`Join`, no interval
select, no Pause switch) for a chat whose id, project and directory were correct. A real user whose
host answers with the documented envelope hits exactly this false refusal.

## 2. Fix: unwrap the contract, and keep "cannot say" closed

`src/gui/main.ts` now passes the JSON body through `sessionAnswer()`: the host's `{ data: <session> }`
envelope is unwrapped (a bare session object is still accepted, with the same comparisons), then the
three cases are handled separately:

| Case | Behaviour | Code |
| --- | --- | --- |
| Same chat (id equals the requested chat) | writes allowed | `owner` |
| Different chat (id present and different) | refused, unchanged message | `session-mismatch` |
| Host cannot name the chat (no id, no session object, unreadable shape) | refused for its own reason | `session-unidentified` |

`src/gui/access.ts` adds the code and its sentence: *"The desktop host refused the ownership check:
Desktop's server answered for this chat but did not say which chat it is, so writes are disabled
rather than failing later. The board, sync status and conflict review still work here."*

Why "cannot say" stays refused: an id-less 200 is not evidence of the same chat. The route is
addressed by id, so any proxy or stub that answers every path produces the same success; project and
directory are shared by every chat in the project and cannot distinguish a foreign chat there.
Allowing writes on the absence of an id would therefore permit a foreign chat, which the brief
explicitly forbids. The fix makes the host's real answer pass, not the absence of one.

## 3. Tests that pin all three cases

`tests/settings_access.test.ts` gains three tests (the existing suite is unchanged):

1. **same chat** — the `{ data: session }` envelope for `ses_fixture` returns `owner: true`.
2. **different chat** — an envelope (and a bare session) with `id: "ses_other"` is refused with
   `session-mismatch`, and the detail names both ids.
3. **cannot say** — an envelope whose session has no id is refused with `session-unidentified`
   (`failed: "session.id"`, detail `the host returned no session id`); `{data:null}` and plain text
   are refused with `session-unidentified` (`failed: "session"`). No case returns `owner: true`.

Mutation check (guard weakened on purpose): changing the comparison to
`if (session.id !== scope.sessionID && false)` made the mismatch test and the original combined
test fail (`2 fail`) with the refusal missing; restored, the suite is green. The refusal test is
therefore sensitive to the guard being removed.

```text
npx --yes bun test          → 289 pass, 0 fail, 1948 expect() calls, 23 files, exit 0
npx --yes bun run typecheck → exit 0
npx --yes bun run build     → 46 modules, dist/gui-experimental.cjs 181.63 kB, exit 0
node --test tests/gui_smoke.test.mjs → 28 pass, 0 fail, exit 0
node scripts/design-check.mjs        → 0 problems, exit 0
```

## 4. Native Seed through the pane (post-fix, run-kanban-g4s-d)

Start receipt (exit 0): Desktop `pid 31920`, port `62877`, sidecar `36312`, fixture `20584/62879`,
`"verified":true`, owner `11376`. Session `ses_ddacddd28ffe5kaGgLwVGSZjJq`, project
`caef6d4b568502ba8304892563c7761fcc939a64`, directory `<checkout>\artifacts\temp\kanban-g4s-d\project`.

The pane, reached from the session's Board (`GitHub Sync settings - Off`), is **no longer read-only**:

```text
ControlType.Button 'OpenCode project project - DESKTOP-MLO1JLU - <checkout>\artifacts\temp\kanban-g4s-d\project'
ControlType.Text 'DESKTOP-MLO1JLU'
ControlType.Edit 'GitHub repository'
ControlType.Edit 'Git branch'
ControlType.Button 'Test connection'
ControlType.Text 'Board connection'
ControlType.Text 'Check interval' / 'Not configured'
```

No refusal sentence and no `Check again` are present. `Test connection` reported
`jtmb · Private repository · Write access verified`. A `Seed` button then appeared; invoking it
opened the app's confirmation dialog:

```text
ControlType.Window 'Seed from this board?'
ControlType.Text 'jtmb/kanban-roundtrip-g4s-20261129-024604 · main · board.json. Local: 0 cards, 0 comments. No remote document. 0 quarantined; excluded 0 session links, 0 comment sessions and 0 notifications; 0 text entries had local paths rewritten. Publish the shared fields from this board. Task text stays in GitHub history. Local backup: 2026-11-29T02-49-00-658Z-v0-95a5aa21-bfad-4532-99ed-ce48207a03a0.json.'
ControlType.Button 'Cancel'
ControlType.Button 'Seed'
```

Invoking the dialog's `Seed` (the UI action, not an RPC) completed; the page reports
`Status: connected` and the board connection line
`jtmb/kanban-roundtrip-g4s-20261129-024604 · main · board.json.` The remote then held:

```text
gh api repos/jtmb/kanban-roundtrip-g4s-20261129-024604/contents/board.json
  sha 155190869ea88bc65c42b338729ede2dfdcdc928 · size 473 · encoding base64
  boardId 1b27ee1d-f6ca-42df-968e-5ba6b2b19baa · schema 2 · 4 columns (Todo/In Progress/Review/Done), 0 cards
gh api repos/jtmb/kanban-roundtrip-g4s-20261129-024604/commits
  ff8410bd8a25 Initial commit
  63155dd77896 Seed Kanban board
```

The commit moved from the README commit to the Seed commit produced by the pane.

Input note: `ValuePattern.SetValue` did not update the component's signal (the `Test connection`
button stayed disabled and the read-back was empty), so the repository name was typed with trusted
keystrokes into the **private** window (`keys -Name 'GitHub repository'`, after `Ctrl+A`/Delete). No
input was sent to the owner's window.

## 5. The guard still refuses a different chat — where it can be observed

A live refusal of the id-mismatch branch is not reachable from the product UI: the settings page
names exactly one chat (the Board's routed session) and the host echoes the id in the path, so only
a host that answers with another id can produce it. Opening a second chat in another project
(`ses_ddac9005bffepEShWhr3F3f6iV`, project `bb1936e4…`, directory `…\kanban-g4s-d\other`) gives that
chat its **own** owner pane and target:

```text
ControlType.Button 'OpenCode project other - DESKTOP-MLO1JLU - <checkout>\artifacts\temp\kanban-g4s-d\other'
ControlType.Edit 'GitHub repository'
ControlType.Button 'Test connection'
```

So the product cannot be made to name a foreign chat, and no live mismatch text exists to quote.
The foreign-id refusal is therefore pinned where it can be exercised with certainty: the unit test
above refuses `ses_other` through both response shapes, and the mutation check shows the test fails
if the comparison is weakened. A host that cannot identify the chat is refused as
`session-unidentified` rather than allowed.

## 6. Deletion of the throwaway repository: blocked by sudo, not attempted further

The provided `artifacts/temp/cdp-github-delete-repo.mjs` has a bug: `page.url` is absolute
(`https://github.com/…`) but the guard compares it with a path
(`page.url.startsWith(\`/${OWNER}/${REPO}/settings\`)`), so it returned:

```text
{"deleted": false, "reason": "wrong page", "page": {"url": "https://github.com/jtmb/kanban-roundtrip-g4s-20261129-024604/settings", "title": "General", "signedIn": "jtmb"}}
```

A scratch copy with only that comparison corrected
(`artifacts/temp/cdp-github-delete-repo-fixed.mjs`; absolute URL reduced to its path) drove the same
four-step Danger Zone flow and reported:

```text
{"deleted": false, "sudoRequired": true, "spec": "jtmb/kanban-roundtrip-g4s-20261129-024604",
 "after": {"url": "https://github.com/jtmb/kanban-roundtrip-g4s-20261129-024604/settings/delete",
           "title": "Confirm access"}}
```

Both runs then hit a Node assertion on socket close (`Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)`,
`src\win\async.c:94`), after the JSON was printed.

Per the brief, a `sudoRequired` result ends the attempt: no `gh` scope was widened and no second
repository was created. `jtmb/kanban-roundtrip-g4s-20261129-024604` remains **private** with its
README and the seeded `board.json` (`15519086…`, boardId `1b27ee1d…`) and must be deleted after a
fresh sudo re-authentication.

The earlier repository `jtmb/kanban-roundtrip-20261129-020932` was deleted by the owner
(`gh api repos/jtmb/…` → `404 Not Found`); its commits and digests are recorded here as the pre-fix
round-trip evidence (seed `1a5a74d1…`, update `015c1936…`, join pulled the same card, commits still
3).

## 7. Cleanup and owner state

```text
node plugins/gmail/scripts/isolated-instance.mjs stop run-kanban-g4s-d
{"remaining":[],"privatePortListener":0,"ownerUnchanged":true,"profileRemoved":"…run-kanban-g4s-d"}
EXIT=0
opencode-cli service status → http://127.0.0.1:28894
owner listener PID → 11376 ; GET /api/info → pid 11376
```

No tracked file was edited; the only new tracked-directory file is this evidence file. Scratch
fixtures stay under `artifacts/temp/kanban-g4s-{b,c,d}/` (git-ignored).

## Limits

- The id-mismatch refusal has no live UI path (see 5); it is proven by the unit tests and the
  mutation check, not by a native refusal.
- The deletion of `…g4s-20261129-024604` is outstanding because GitHub asked for sudo; the flow was
  stopped rather than retried with widened credentials.
- The repository name field needed trusted keystrokes into the private window because the
  accessibility `ValuePattern` set did not reach the component's state.
