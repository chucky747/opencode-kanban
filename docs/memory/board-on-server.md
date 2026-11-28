---
{"version":1,"owner":"opencode-memory","scope":"repo","id":"board-on-server","title":"Board lives in server-side plugin storage","tags":["kanban","storage","server","rpc","sessions"],"kind":"decision","updated":"2026-11-25","verified":"2026-11-28","sources":["docs/ARCHITECTURE.md","src/server-store.ts","src/rpc.ts","src/tools.ts"],"origin":"user-instruction","review":{"basis":"user-instruction","reference":"2026-11-25 operator question-tool answer: move board to server; sources re-verified 2026-11-28","reviewedAt":"2026-11-28"},"claims":[{"id":"board-on-server","type":"decision","evidence":["docs/ARCHITECTURE.md","src/server-store.ts","src/rpc.ts"],"review":{"basis":"user-instruction","reference":"2026-11-25 operator question-tool answer: move board to server","reviewedAt":"2026-11-25"}},{"id":"one-board-per-project","type":"decision","evidence":["src/server-board.ts","src/tools.ts"],"review":{"basis":"user-instruction","reference":"2026-11-25 operator decision; one board per project retained from 2026-11-22","reviewedAt":"2026-11-25"}}]}
---

# Board lives in server-side plugin storage

The 2026-11-25 operator decision moves the kanban board out of the Desktop window store and into server-side plugin storage so agents can use it. It supersedes the 2026-11-22 "cards stay in host plugin storage, window-owned" storage decision; "one board per project" and "no second store" still hold.

## Decision

- The server half of `opencode-kanban` owns the board document in server plugin storage, keyed by the host-resolved project identity from the calling session. A non-repository directory key uses the normalized path instead of the shared `global` sentinel.
- The panel reads and changes the board through the plugin's own RPC methods (`read`, `mutate`, `upload`, `importLegacy`) and stays live through the `changed` event. RPC board calls bind the selected session's project to the host-resolved RPC destination and refuse a mismatch.
- Agents use the `kanban` tool namespace: `kanban.list`, `kanban.get`, `kanban.create`, `kanban.update`, `kanban.comment`, `kanban.move`. Each resolves its project from the calling session and asserts its permission.
- A move into Review or Done requires a delivery comment (`kind: "delivery"`) from the exact moving session that contains a file path or URL.
- The first panel open migrates the existing local board once: upload when no server board exists, or a one-time merge of missing cards when an agent wrote first. A durable marker prevents repeat imports. The legacy local copy is left in place and never written again.

## Sources

- `docs/ARCHITECTURE.md`
- `src/server-store.ts`
- `src/rpc.ts`
- `src/tools.ts`
