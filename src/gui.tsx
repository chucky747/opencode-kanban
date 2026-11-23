// Window half: registers the board panel and its entry points, mirroring plugins/scheduled.
import { Show, createMemo, createSignal, getOwner, onCleanup } from "solid-js"
import { createSync, windowChannel } from "./sync"
import { Command, MenuItem, Panel, Plugin, Slot, Store } from "@opencode/plugin/gui"
import { decodeBoard } from "./model"
import { decodePrefs, PrefsSchema, projectLocation, type Prefs } from "./store"
import { applySummary, openBoard, setRootOwner, setSync } from "./ui/controller"
import { BoardPanel, controllers, type Request } from "./ui/panel"

export const OPEN_KEYBIND = "mod+shift+k"
export const FIND_KEYBIND = "mod+shift+j"

const definition = Plugin.define({
  stores: {
    prefs: Store.global(PrefsSchema, { json: "{}" }),
    index: Store.global(PrefsSchema, { json: "{}" }),
  },
})

const setup: Plugin.Setup<typeof definition> = (ctx) => {
  setRootOwner(getOwner())
  const sync = createSync(windowChannel())
  setSync(sync)
  sync.subscribe("board-index", (json) => {
    try { applySummary(ctx, JSON.parse(json)) } catch { /* ignore malformed messages */ }
  })
  onCleanup(() => {
    sync.close()
    setSync(undefined)
  })
  const user = typeof (ctx.options as any)?.user === "string" && (ctx.options as any).user.trim() ? (ctx.options as any).user.trim() : "me"
  const panelKey = `${ctx.id}:main`
  const prefs = createMemo<Prefs>(() => decodePrefs((ctx.stores.prefs.value as { json?: string } | undefined)?.json))
  const setPrefs = (update: (prefs: Prefs) => Prefs) => {
    const json = JSON.stringify(update(prefs()))
    ctx.stores.prefs.update((draft: any) => {
      draft.json = json
    })
    sync.publish("prefs", json)
  }
  sync.subscribe("prefs", (json) => {
    if ((ctx.stores.prefs.value as { json?: string } | undefined)?.json === json) return
    ctx.stores.prefs.update((draft: any) => {
      draft.json = json
    })
  })
  const [request, setRequest] = createSignal<Request>({ nonce: 0, kind: "create", consumed: true })
  const ask = (kind: Request["kind"], value?: string) => setRequest((r) => ({ nonce: r.nonce + 1, kind, value, consumed: false }))
  const consume = () => setRequest((r) => ({ ...r, consumed: true }))

  /** Opens the panel in the current session; with no session, explains that a project is needed. */
  const open = (then?: () => void, session?: any) => {
    const target = session ?? ctx.sessions.current()
    if (!target) {
      consume()
      void ctx.dialogs.alert({
        title: "Open a project first",
        description: "The board belongs to a project. Open a session in the project, then open the board from the + menu.",
      })
      return
    }
    ctx.layout.open(panelKey, target, { background: true })
    then?.()
  }

  const panelTab: any = { id: "main", title: "Board", closable: "compact" }

  ctx.add(Panel, {
    id: "main",
    region: "side",
    width: 640,
    mobile: { title: "Board", order: 46, kind: "menu", icon: "task" },
    list: (input: any) => (input.open.includes("main") ? [panelTab] : []),
    render: (panelProps: any) => (
      <BoardPanel
        ctx={ctx}
        session={() => panelProps.session}
        user={user}
        prefs={prefs}
        setPrefs={setPrefs}
        request={request}
        consume={consume}
      />
    ),
  } as any)

  ctx.add(MenuItem, (): any => {
    const session = ctx.sessions.current()
    const opened = !!session && ctx.layout.state(panelKey, session) !== "closed"
    return {
      menu: "session.panel",
      id: "open",
      title: "Board",
      description: "This project's kanban board",
      order: 31,
      icon: "task",
      keybind: `${ctx.id}.open`,
      opened,
      run: () => open(),
    }
  })

  ctx.add(Command, (): any => ({
    id: "open",
    title: "Open board",
    description: "Open this project's kanban board",
    keywords: "kanban board cards tasks todo",
    group: "Board",
    section: "session",
    bind: OPEN_KEYBIND,
    run: () => open(),
  }))

  ctx.add(Command, (): any => ({
    id: "find",
    title: "Find card",
    description: "Search this project's board",
    keywords: "kanban board card search find",
    group: "Board",
    section: "session",
    bind: FIND_KEYBIND,
    run: () => open(() => ask("find")),
  }))

  ctx.add(Command, (): any => ({
    id: "card",
    title: "Add card…",
    description: "Add a card to this project's board",
    keywords: "kanban board card new task",
    group: "Board",
    section: "session",
    slash: { name: "card", arguments: true },
    run: (input?: string) => {
      const composer = ctx.screen.current()?.composer?.text?.()
      open(() => ask("create", (input || composer || "").trim()))
    },
  }))

  ctx.add(Command, (): any => ({
    id: "open-card",
    title: "Open card…",
    description: "Open a card by id or title",
    keywords: "kanban board card open id",
    group: "Board",
    section: "session",
    slash: { name: "card-open", arguments: true },
    run: async (input?: string) => {
      let value = (input ?? "").trim()
      if (!value) {
        const session = ctx.sessions.current()
        const location = session ? projectLocation(session as any) : undefined
        const handle = location ? openBoard(ctx, location) : undefined
        const board = handle?.ready() ? handle.read().board : decodeBoard("").board
        if (!board.cards.length) {
          open()
          return
        }
        const picked = await ctx.dialogs.select({
          title: "Open card",
          placeholder: "Card title",
          options: board.cards.map((card) => ({
            value: card.id,
            title: card.title,
            description: board.columns.find((col) => col.id === card.columnId)?.name,
          })),
        })
        if (!picked) return
        value = String(picked)
      }
      open(() => ask("open", value))
    },
  }))

  ctx.add(Slot, {
    at: "session.header",
    order: 21,
    render: (input: any) => {
      const count = createMemo(() => {
        const session = input.session
        const location = session ? projectLocation(session) : undefined
        if (!location) return 0
        const handle = openBoard(ctx, location)
        if (!handle.ready()) return 0
        const board = handle.read().board
        return board.cards.filter((card) => !board.columns.find((col) => col.id === card.columnId)?.done).length
      })
      return (
        <ctx.ui.Button size="small" variant="ghost-muted" icon="task" onClick={() => open(undefined, input.session)}>
          <Show when={count()} fallback="Board">
            {`Board (${count()} open)`}
          </Show>
        </ctx.ui.Button>
      )
    },
  } as any)

  ctx.add(Slot, {
    at: "session.location.menu",
    render: (input: any) => (
      <ctx.ui.MenuItem
        label="Add card…"
        icon="task"
        onSelect={() => {
          const composer = ctx.screen.current()?.composer?.text?.()
          open(() => ask("create", (composer || "").trim()), input.session)
        }}
      />
    ),
  } as any)

  void controllers
}

export default Plugin.define({ ...definition, setup })
