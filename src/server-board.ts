import { BoardError, defaultEnv } from "./board"
import { applyPanelOp, type PanelOp } from "./board-ops"
import { decodeBoard, emptyBoard, type Board } from "./model"
import { BoardConflict, importLegacyIntoExisting, read, requireReplica, resolveConflict, write, uploadIfAbsent, type ServerStore } from "./server-store"
import { bindingKey } from "./sync/config"
import { safeConflict } from "./sync/changes"
import { boardProjectKey } from "./project-key"
export { boardProjectKey } from "./project-key"

export type BoardIdentity = { projectID: string; actor: string }
export type BoardChanged = { projectID: string; version: number }

export function authorSlug(title: string) {
  return title.split(" | ", 1)[0]!.trim()
}

export function boardIdentity(session: { projectID: string; title?: string; location: { directory: string } }, sessionID: string): BoardIdentity {
  return { projectID: boardProjectKey(session.projectID, session.location.directory), actor: authorSlug(session.title ?? "") || sessionID }
}

export function serverBoard(store: ServerStore, changed: (event: BoardChanged) => Promise<void>, wake: (projectID: string) => void = () => {}) {
  async function emit(projectID: string, version: number) {
    wake(projectID)
    try {
      await changed({ projectID, version })
    } catch (error) {
      // A notification failure must not look like a failed durable write.
      console.warn("[kanban] board change notification unavailable", error)
    }
  }
  return {
    async syncConflicts(projectID: string) {
      const current = await read(store, projectID)
      const sync = current?.sync
      const recoverable = new Set(sync?.recovery.map((op) => op.id))
      return { projectID, version: current?.version ?? 0, conflicts: (sync?.conflicts ?? []).slice(-50).reverse().map((input) => {
        const { id, entity, field, kept, attempted, reason, actor, createdAt } = safeConflict(input, sync?.checkout)
        return { id, entity, field, kept, attempted, reason, actor, createdAt, canReapply: recoverable.has(input.opId) }
      }) }
    },
    async read(projectID: string) {
      const current = await read(store, projectID)
      return current ? { projectID, doc: current.doc, version: current.version, legacyImported: current.legacyImported } : { projectID, doc: null }
    },
    async get(projectID: string) {
      const current = await read(store, projectID)
      if (current?.error) throw new BoardError(current.error)
      return current?.board ?? emptyBoard()
    },
    async upload(projectID: string, doc: string) {
      const result = await uploadIfAbsent(store, projectID, doc)
      if (result.uploaded) await emit(projectID, result.version)
      return result
    },
    async importLegacy(projectID: string, doc: string) {
      const result = await importLegacyIntoExisting(store, projectID, doc)
      await emit(projectID, result.version)
      return result
    },
    async mutate({ projectID, actor }: BoardIdentity, op: PanelOp, expectedVersion: number) {
      const current = await read(store, projectID)
      if ((current?.version ?? 0) !== expectedVersion) throw new BoardConflict()
      if (op.kind === "resolveSyncConflict") {
        const config = current?.sync?.config
        if (!config) throw new BoardError("This board has no saved sync connection.")
        const result = await resolveConflict(store, projectID, { binding: bindingKey(requireReplica(config)), id: op.id, action: op.action, expectedVersion })
        if (!result) throw new BoardConflict()
        if (result.changed) await emit(projectID, result.version)
        else wake(projectID)
        return { doc: result.doc, version: result.version, ...(result.legacyImported && { legacyImported: true }) }
      }
      let next: Board
      if (op.kind === "reset") {
        if (!current?.error) throw new BoardError("Only an unreadable board can be reset.")
        next = emptyBoard()
      } else {
        if (current?.error) throw new BoardError(current.error)
        if (op.kind === "undo") {
          const decoded = decodeBoard(op.doc)
          if (decoded.error) throw new BoardError(decoded.error)
          next = decoded.board
          // An RPC document is not a source of session identity. Keep attribution
          // only for comments whose authored content still matches the server copy.
          const comments = new Map(current?.board.comments.map((comment) => [comment.id, comment]))
          for (const comment of next.comments) {
            const saved = comments.get(comment.id)
            delete comment.sessionID
            if (saved?.sessionID && saved.cardId === comment.cardId && saved.kind === comment.kind && saved.body === comment.body &&
                saved.author === comment.author && saved.createdAt === comment.createdAt && saved.editedAt === comment.editedAt &&
                saved.parentId === comment.parentId) {
              comment.sessionID = saved.sessionID
            }
          }
        } else {
          next = applyPanelOp(current?.board ?? emptyBoard(), op, defaultEnv(actor))
        }
      }
      const result = await write(store, projectID, next, expectedVersion, undefined, {
        actor, ...(op.kind === "undo" && { restore: op.doc }),
      })
      if (result.version !== expectedVersion) await emit(projectID, result.version)
      return { doc: result.doc, version: result.version, ...(result.legacyImported && { legacyImported: true }) }
    },
    async edit<T>({ projectID }: BoardIdentity, apply: (board: Board) => { board: Board; result: T }) {
      for (let attempt = 0; ; attempt++) {
        const current = await read(store, projectID)
        if (current?.error) throw new BoardError(current.error)
        const next = apply(current?.board ?? emptyBoard())
        try {
          const expectedVersion = current?.version ?? 0
          const saved = await write(store, projectID, next.board, expectedVersion)
          if (saved.version !== expectedVersion) await emit(projectID, saved.version)
          return next.result
        } catch (error) {
          if (!(error instanceof BoardConflict) || attempt >= 3) throw error
        }
      }
    },
  }
}

export type ServerBoard = ReturnType<typeof serverBoard>
