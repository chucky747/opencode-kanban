// Per-project board state for the window: storage handles, commits with feedback and undo, and view state.
import { createMemo, createSignal, runWithOwner, untrack, type Accessor, type Owner } from "solid-js"
import { BoardError, defaultEnv, type Env, type Filters } from "../board"
import { type Board, emptyBoard, encodeBoard } from "../model"
import { decodeIndex, indexBoard, summarizeBoard, type BoardSummary } from "../board-index"
import type { Sync } from "../sync"
import {
  BOARD_STORE_INITIAL,
  BOARD_STORE_KEY,
  BoardStoreSchema,
  boardHandle,
  type BoardHandle,
  locationKey,
  type ProjectLocation,
  type View,
} from "../store"

const handles = new Map<string, BoardHandle>()
let rootOwner: Owner | null = null

/**
 * Stores opened inside a slot or panel would end with that scope (the host disposes a registration whose scope
 * ended), leaving a cached handle that never loads. Open them under the plugin's setup owner instead.
 */
let sync: Sync | undefined

/** The window's cross-window sync, set once by setup. */
export function setSync(value: Sync | undefined) {
  sync = value
}

export function getSync() {
  return sync
}

export function setRootOwner(owner: Owner | null) {
  rootOwner = owner
  // Read-only diagnostics for live checks: which project stores are open and loaded.
  ;(globalThis as any).__opencodeKanbanStores = () =>
    [...handles].map(([key, handle]) => ({ key, ready: handle.ready(), error: handle.ready() ? handle.read().error : undefined }))
}

/** One storage handle per project, opened once per window, owned by the plugin's setup scope. */
export function openBoard(ctx: any, location: ProjectLocation): BoardHandle {
  const key = locationKey(location)
  let handle = handles.get(key)
  if (!handle) {
    const open = () =>
      ctx.storage.store(BOARD_STORE_KEY, {
        schema: BoardStoreSchema,
        initial: BOARD_STORE_INITIAL,
        scope: { server: location.server, directory: location.directory },
      })
    const persisted = rootOwner ? runWithOwner(rootOwner, open) : untrack(open)
    const base = boardHandle(persisted)
    const syncKey = `board\n${key}`
    // Apply other windows' writes; the host persists them but does not refresh a loaded value.
    sync?.subscribe(syncKey, (doc) => {
      if (persisted.value !== undefined && persisted.value.doc !== doc) {
        persisted.update((draft: { doc: string }) => {
          draft.doc = doc
        })
      }
    })
    handle = {
      ...base,
      write(board) {
        const ok = base.write(board)
        if (ok) {
          sync?.publish(syncKey, encodeBoard(board))
          recordSummary(ctx, location, board)
        }
        return ok
      },
      reset(board) {
        base.reset(board)
        sync?.publish(syncKey, encodeBoard(board))
        recordSummary(ctx, location, board)
      },
    }
    handles.set(key, handle)
  }
  return handle
}

export function applySummary(ctx: any, summary: BoardSummary) {
  const store = ctx.stores.index
  if (!store?.value) return
  store.update((draft: { json: string }) => {
    draft.json = JSON.stringify(indexBoard(decodeIndex(draft.json), summary))
  })
}

function recordSummary(ctx: any, location: ProjectLocation, board: Board) {
  const summary = summarizeBoard(location, board, new Date().toISOString())
  applySummary(ctx, summary)
  sync?.publish("board-index", JSON.stringify(summary))
}

export type Screen =
  | { kind: "main" }
  | { kind: "detail"; cardId: string }
  | { kind: "settings" }
  | { kind: "inbox" }

export interface Controller {
  ctx: any
  location: Accessor<ProjectLocation | undefined>
  handle: Accessor<BoardHandle | undefined>
  ready: Accessor<boolean>
  board: Accessor<Board>
  error: Accessor<string | undefined>
  raw: Accessor<string>
  env: () => Env
  user: string
  /** Applies a change and reports the outcome. Returns the new board, or undefined on failure. */
  commit(fn: (board: Board) => Board, options?: { success?: string; undo?: string; quiet?: boolean }): Board | undefined
  screen: Accessor<Screen>
  setScreen(screen: Screen): void
  view: Accessor<View>
  setView(view: View): void
  filters: Accessor<Filters>
  setFilters(update: (current: Filters) => Filters): void
}

export function errorText(error: unknown) {
  if (error instanceof BoardError) return error.message
  if (error instanceof Error) return error.message
  return String(error)
}

export function createController(ctx: any, location: Accessor<ProjectLocation | undefined>, user: string): Controller {
  const handle = createMemo(() => {
    const loc = location()
    return loc ? openBoard(ctx, loc) : undefined
  })
  const decoded = createMemo(() => {
    const h = handle()
    if (!h || !h.ready()) return { board: emptyBoard(), error: undefined as string | undefined, raw: "" }
    return h.read()
  })
  const [screen, setScreen] = createSignal<Screen>({ kind: "main" })
  const [view, setView] = createSignal<View>("board")
  const [filters, setFiltersSignal] = createSignal<Filters>({})
  const env = () => defaultEnv(user)

  const commit: Controller["commit"] = (fn, options) => {
    const h = handle()
    if (!h || !h.ready()) {
      ctx.toast.show({ variant: "error", title: "The board is still loading" })
      return undefined
    }
    const current = h.read()
    if (current.error) {
      ctx.toast.show({ variant: "error", title: "The saved board cannot be read", description: "Export it or reset it first." })
      return undefined
    }
    let next: Board
    try {
      next = fn(current.board)
    } catch (error) {
      ctx.toast.show({ variant: "error", title: errorText(error) })
      return undefined
    }
    if (next === current.board) return next
    if (!h.write(next)) {
      ctx.toast.show({ variant: "error", title: "Could not save the board" })
      return undefined
    }
    if (options?.undo) {
      const previous = current.board
      const after = encodeBoard(next)
      ctx.toast.show({
        title: options.undo,
        actions: [
          {
            label: "Undo",
            run: () => {
              // Undo only while the board is exactly as this change left it; a later change would be lost.
              if (encodeBoard(h.read().board) !== after) {
                ctx.toast.show({ variant: "error", title: "Cannot undo", description: "The board changed since. Undo the latest change first." })
                return
              }
              if (h.write(previous)) ctx.toast.show({ variant: "success", title: "Undone" })
            },
          },
        ],
      })
    } else if (options?.success && !options.quiet) {
      ctx.toast.show({ variant: "success", title: options.success })
    }
    return next
  }

  return {
    ctx,
    location,
    handle,
    ready: () => !!handle()?.ready(),
    board: () => decoded().board,
    error: () => decoded().error,
    raw: () => decoded().raw,
    env,
    user,
    commit,
    screen,
    setScreen,
    view,
    setView,
    filters,
    setFilters: (update) => setFiltersSignal((current) => update(current)),
  }
}
