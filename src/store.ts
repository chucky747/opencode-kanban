// Per-project board storage on top of host plugin storage. Host-free so it can be tested with a fake store.
import { Schema } from "effect"
import { type Board, decodeBoard, encodeBoard, type Decoded } from "./model"
import type { SortKey, Swimlane } from "./board"

/** One stored value per `{ server, directory }`: the board document as JSON text. */
export const BoardStoreSchema = Schema.Struct({ doc: Schema.String })
export const BOARD_STORE_INITIAL = { doc: "" }
export const BOARD_STORE_KEY = "board"

/** Minimal view of the host's `Persisted<T>`. */
export interface PersistedLike<T> {
  readonly value: T | undefined
  update(mutate: (draft: T) => void): void
}

export interface ProjectLocation {
  server: string
  directory: string
}

/**
 * The project a session belongs to: the project root when the app knows it (so worktrees of one project share a
 * board), else the session's own directory. Undefined until the session reports a directory.
 */
export function projectLocation(session: {
  server: { id: string }
  directory?: string
  project?: { worktree?: string } | undefined
  listedProject?: { worktree?: string } | undefined
}): ProjectLocation | undefined {
  const directory = session.project?.worktree || session.listedProject?.worktree || session.directory
  if (!directory) return undefined
  // Keep the directory as the host reported it: it is the storage scope. Keys compare normalized forms.
  return { server: session.server.id, directory }
}

export function normalizeDirectory(value: string) {
  return value.replace(/\\/g, "/").replace(/\/+$/, "")
}

export function locationKey(location: ProjectLocation) {
  const path = normalizeDirectory(location.directory)
  return `${location.server}\n${/^(?:[a-z]:|\/\/)/i.test(path) ? path.toLowerCase() : path || "/"}`
}

/** The last path segment, for display. */
export function projectName(directory: string) {
  return normalizeDirectory(directory).split("/").filter(Boolean).at(-1) ?? directory
}

export interface BoardHandle {
  /** False until the host has loaded the stored value. */
  ready(): boolean
  /** The decoded board, an error when the stored text cannot be read, and the raw text. */
  read(): Decoded & { raw: string }
  /** Writes a board. Refuses (returns false) while the stored value is unreadable, so it is never overwritten. */
  write(board: Board): boolean
  /** Replaces an unreadable stored value with a fresh board, after the user exported it. */
  reset(board: Board): void
}

export function boardHandle(store: PersistedLike<{ doc: string }>): BoardHandle {
  let cacheRaw: string | undefined
  let cache: Decoded | undefined
  const read = () => {
    const raw = store.value?.doc ?? ""
    if (raw !== cacheRaw || !cache) {
      cacheRaw = raw
      cache = decodeBoard(raw)
    }
    return { ...cache, raw }
  }
  return {
    ready: () => store.value !== undefined,
    read,
    write(board) {
      if (store.value === undefined) return false
      if (read().error) return false
      const doc = encodeBoard(board)
      store.update((draft) => {
        draft.doc = doc
      })
      return true
    },
    reset(board) {
      const doc = encodeBoard(board)
      store.update((draft) => {
        draft.doc = doc
      })
    },
  }
}

// ── Preferences (global) ───────────────────────────────────────────────────────────────────────────

export type View = "board" | "list" | "timeline"
export interface Prefs {
  density: "rich" | "compact"
  swimlane: Swimlane
  sortKey: SortKey
  sortDir: "asc" | "desc"
}
export const DEFAULT_PREFS: Prefs = { density: "rich", swimlane: "none", sortKey: "updated", sortDir: "desc" }
export const PrefsSchema = Schema.Struct({ json: Schema.String })

export function decodePrefs(json: string | undefined): Prefs {
  try {
    const value = JSON.parse(json || "{}") as Partial<Prefs>
    return {
      density: value.density === "compact" ? "compact" : "rich",
      swimlane: (["none", "assignee", "priority", "type", "epic"] as const).includes(value.swimlane as Swimlane)
        ? (value.swimlane as Swimlane)
        : "none",
      sortKey: (["title", "column", "priority", "type", "assignee", "due", "updated"] as const).includes(
        value.sortKey as SortKey,
      )
        ? (value.sortKey as SortKey)
        : DEFAULT_PREFS.sortKey,
      sortDir: value.sortDir === "asc" ? "asc" : "desc",
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}
