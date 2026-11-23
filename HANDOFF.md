# Handoff

## 2026-11-22: initial port

The Veyra (Ingenium) task board (`jtmb/veyra-monorepo@77dc53c`) has been ported to an OpenCode Desktop side-panel
plugin. It is built under the binding plan `~/.opencode/plan/kanban-sidebar-plugin.md`, whose evidence is copied to
veyra-core `docs/planning/`.

- **State:** all views are written. 135 tests pass, typecheck and build pass, and every live check in OpenCode
  Desktop passes. The results are in veyra-core `docs/planning/operations/ws-kanban-20261122.md`.
- **Defects found and fixed during the live checks:**
  - stores disposed with their slot scope (they now open under the setup owner);
  - a stale Undo overwriting later changes;
  - command dialogs closing at once;
  - Ctrl+Alt chords never reaching keybinds (Find card is now `mod+shift+j`);
  - no live cross-window sync (`src/sync.ts`).
- **Canonical upstream:** `https://github.com/jtmb/opencode-kanban` (private). veyra-core `plugins/kanban` is
  changed first, then pushed with `git subtree split --prefix plugins/kanban`.
- **Owner decisions** (planning conversation, 2026-11-22):
  - local per-project storage, with no Ingenium API sync;
  - one board per project;
  - start a session from a card;
  - full feature parity;
  - plugin name `kanban`, with a new private repository.

These decisions are recorded in this component's memory (`MEMORY.md`).

## Next

- Watch whether the host ever reserves Alt+Arrow ahead of the focused card. The card menu is the documented
  fallback.
- A top-level sidebar entry needs a host API that 2.3.2 does not have.
