---
{"version":1,"owner":"opencode-memory","scope":"repo","id":"owner-decisions","title":"Owner decisions for the kanban port","tags":["kanban","storage","scope","sessions","parity","repository"],"kind":"decision","updated":"2026-11-28","verified":"2026-11-28","sources":["docs/ARCHITECTURE.md","docs/PORTING.md"],"origin":"user-instruction","review":{"basis":"user-instruction","reference":"planning conversation 2026-11-22; storage claim marked superseded 2026-11-25 by board-on-server; consolidated 2026-11-28","reviewedAt":"2026-11-28"},"claims":[{"id":"owner-decisions","type":"decision","evidence":["docs/ARCHITECTURE.md","docs/PORTING.md"],"review":{"basis":"user-instruction","reference":"planning conversation 2026-11-22","reviewedAt":"2026-11-22"}},{"id":"storage-window-owned","type":"decision","status":"superseded","supersededBy":"docs/memory/board-on-server.md","evidence":["docs/memory/board-on-server.md"],"review":{"basis":"user-instruction","reference":"planning conversation 2026-11-22","reviewedAt":"2026-11-22"}}]}
---

# Owner decisions for the kanban port

## Decision

The owner made these decisions in the planning conversation of 2026-11-22. The storage decision is superseded;
the others still hold.

- **Scope.** There is one board per project. The storage scope is `{ server, directory }`, keyed by the
  session's project root, so every worktree of a project shares one board.
- **Ordering.** Cards keep their order within a column through a persisted fractional `rank`; Ingenium never
  persisted card order.
- **Sessions.** A card can start an OpenCode session. The new chat is created in the project directory with
  the card's title and description as the prompt, linked on the card (`sessions[]`), and opened. This replaces
  Ingenium's "Dispatch as Job". The owner did not select auto-moving cards on session status or agent tools.
- **Parity.** Every Ingenium board feature is carried over ("All of them"). The React/@dnd-kit view layer is
  rewritten in SolidJS. Only features that need other Veyra parts are excluded, and each has a row in
  `docs/PARITY.md`.
- **Repository.** The plugin is `plugins/kanban` (`opencode-kanban`). Its canonical upstream is the private
  repository `jtmb/opencode-kanban`.

## Superseded

- **Storage (decided 2026-11-22, superseded 2026-11-25).** The original decision read: "Cards stay local to
  OpenCode, in host plugin storage." On 2026-11-25 the owner moved the board into server-side plugin storage
  so agents can use it; see [Board lives in server-side plugin storage](board-on-server.md). The rest of that
  decision still holds: there is no live connection to or sync with the Ingenium (Veyra) API, and no Ingenium
  import.

## Sources

- `docs/ARCHITECTURE.md`
- `docs/PORTING.md`
