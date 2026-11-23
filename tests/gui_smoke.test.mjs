// Headless smoke test of the real dist/gui-experimental.cjs against a stub host (happy-dom).
// It proves the bundle's setup registers its entry points and that the panel renders and
// round-trips cards through storage. It does not replace the live Desktop checks.
// Run: node --test tests/gui_smoke.test.mjs   (after `npx --yes bun run build`)
import { afterEach, test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const solid = require("solid-js/dist/solid.cjs")
const main = require.resolve("solid-js")
if (!require.cache[main]) require.cache[main] = { id: main, filename: main, loaded: true, exports: solid, children: [], paths: [] }
const web = require("solid-js/web/dist/web.cjs")
const { Window } = require("happy-dom")

const window = new Window({ url: "http://localhost/" })
for (const name of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "HTMLInputElement", "Event", "KeyboardEvent", "MouseEvent", "PointerEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver"]) {
  const value = name === "window" ? window : window[name]
  if (value !== undefined) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}
const document = window.document

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false && v !== null) node.setAttribute(k, v === true ? "" : String(v))
  const add = (c) => {
    if (c === null || c === undefined || c === false || c === true) return
    if (Array.isArray(c)) return c.forEach(add)
    if (typeof c === "function") return add(c())
    node.append(c?.nodeType ? c : document.createTextNode(String(c)))
  }
  children.forEach(add)
  return node
}
const ui = {
  Icon: (p) => el("span", { "data-icon": p.name }),
  Button: (p) => {
    const b = el("button", { "data-variant": p.variant ?? "neutral" }, p.children)
    solid.createEffect(() => (b.disabled = !!(p.disabled || p.busy)))
    b.addEventListener("click", (e) => !b.disabled && p.onClick?.(e))
    return b
  },
  IconButton: (p) => {
    const b = el("button", { "aria-label": p.label, "data-icon": p.icon })
    b.addEventListener("click", (e) => !p.disabled && p.onClick?.(e))
    return b
  },
  Tooltip: (p) => el("span", {}, p.children),
  Menu: (p) => {
    const root = el("span", { "data-menu": p.label })
    const rows = (items) => items.flatMap((i) => (i.type === "group" ? rows(i.items) : i.type === "separator" ? [] : [i]))
    for (const item of rows(p.items ?? [])) {
      const b = el("button", { role: "menuitem", "data-menu-item": item.label })
      b.textContent = item.label
      b.addEventListener("click", () => !item.disabled && item.onSelect())
      root.append(b)
    }
    return root
  },
  MenuItem: (p) => {
    const b = el("button", { role: "menuitem" }, p.label)
    b.addEventListener("click", () => p.onSelect())
    return b
  },
  Loader: () => el("span", { role: "progressbar" }),
  Dialog: (p) => el("div", { role: "dialog", "aria-label": p.title }, p.title, p.children, p.footer),
  Switch: (p) => {
    const b = el("button", { role: "switch", "aria-label": p.label })
    b.addEventListener("click", () => p.onChange(!p.checked))
    return b
  },
  TextInput: (p) => {
    const i = el("input", { "aria-label": p.label, placeholder: p.placeholder })
    solid.createEffect(() => (i.value = p.value ?? ""))
    i.addEventListener("input", () => p.onInput(i.value))
    i.addEventListener("keydown", (e) => e.key === "Enter" && p.onSubmit?.(i.value))
    return i
  },
  Select: (p) => {
    const s = el("select", { "aria-label": p.label }, ...p.options.map((o) => el("option", { value: o.value }, o.label)))
    solid.createEffect(() => (s.value = p.value ?? ""))
    s.addEventListener("change", () => p.onChange(s.value))
    return s
  },
  Markdown: (p) => el("div", { "data-markdown": "" }, () => p.text),
  Code: (p) => el("pre", {}, p.content),
}

const disposers = []
afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) dispose()
})

function harness(swarm) {
  document.body.innerHTML = ""
  const toasts = []
  const tabsOpened = []
  const prompts = []
  const stores = new Map()
  const reg = { panels: [], commands: [], slots: [], menus: [] }
  const mkStore = (initial) => {
    const [v, setV] = solid.createSignal(initial)
    return { get value() { return v() }, ready: () => true, update(fn) { const d = structuredClone(v()); fn(d); setV(d) }, set: setV }
  }
  const dialogs = []
  const server = {
    id: "sidecar",
    client: {
      session: {
        async create(input) { prompts.push({ create: input }); return { id: "ses_test1" } },
        async prompt(input) { prompts.push({ prompt: input }) },
      },
      agent: { async list() { return { data: [{ name: "build" }, { name: "plan" }] } } },
    },
    data: { session: { get: () => undefined } },
  }
  const ctx = {
    id: "opencode-kanban",
    options: { user: "me" },
    stores: { prefs: mkStore({ json: "{}" }), index: mkStore({ json: "{}" }) },
    use: (token) => {
      assert.equal(token.id, "opencode-swarm.nodes")
      return () => swarm ? { status: "active", value: swarm } : { status: "inactive" }
    },
    storage: {
      store(key, opts) {
        const k = `${key}|${opts.scope.server}|${opts.scope.directory}`
        if (!stores.has(k)) stores.set(k, mkStore(structuredClone(opts.initial)))
        return stores.get(k)
      },
    },
    servers: { get: (id) => (id === "sidecar" ? server : undefined), list: () => [server] },
    sessions: { current: () => session },
    screen: { current: () => undefined },
    layout: { open() {}, state: () => "open", draft() {} },
    tabs: { open: (s, o) => tabsOpened.push({ s, o }) },
    toast: { show: (t) => (toasts.push(t), { dismiss() {} }) },
    dialogs: {
      open(render) {
        const box = el("div", { "data-dialog-root": "" })
        document.body.append(box)
        const handle = { close: () => { dispose(); box.remove() } }
        const dispose = web.render(() => render(handle), box)
        dialogs.push(box)
        return handle
      },
      confirm: async () => true,
      alert: async () => {},
      select: async (o) => o.options[0]?.value,
    },
    system: { copy: async () => {}, save: async () => true, openExternal() {} },
    attention: { notify: async () => ({}) },
    keybinds: { keybind: () => [] },
    ui,
    add(kind, value) {
      if (kind.kind === "panel") reg.panels.push(value)
      if (kind.kind === "command") reg.commands.push(value)
      if (kind.kind === "slot") reg.slots.push(value)
      if (kind.kind === "menu-item") reg.menus.push(value)
    },
  }
  const session = { key: "sidecar\nses_a", id: "ses_a", server, directory: "C:/work/proj-a", project: { worktree: "C:/work/proj-a" } }
  const hostGui = {
    Plugin: { define: (v) => v },
    Store: { global: (_s, initial) => ({ initial }) },
    Panel: { kind: "panel" },
    Command: { kind: "command" },
    Slot: { kind: "slot" },
    Contract: { define: (id) => ({ id }) },
    MenuItem: { kind: "menu-item" },
  }
  const source = readFileSync(resolve(here, "../dist/gui-experimental.cjs"), "utf8")
  const mod = { exports: {} }
  const req = (id) =>
    id === "@opencode/plugin/gui" ? hostGui : id === "solid-js" ? solid : id === "solid-js/web" ? web : id === "effect" ? { Schema: new Proxy({}, { get: () => (...a) => a[0] }) } : require(id)
  new Function("exports", "require", "module", source)(mod.exports, req, mod)
  let root
  solid.createRoot((dispose) => {
    root = dispose
    disposers.push(dispose)
    mod.exports.default.setup(ctx)
  })
  const mount = el("div")
  document.body.append(mount)
  disposers.push(web.render(() => reg.panels[0].render({ session, tab: { id: "main" }, screen: {} }), mount))
  const boardDoc = () => JSON.parse([...stores.values()][0]?.value.doc || "{}")
  return { ctx, reg, mount, toasts, tabsOpened, prompts, boardDoc, dialogs, root }
}

const flush = () => new Promise((r) => setTimeout(r, 30))
const byText = (root, tag, text) => [...root.querySelectorAll(tag)].find((n) => n.textContent.trim() === text)

test("setup registers the panel, menu item, four commands and two slots", () => {
  const h = harness()
  assert.equal(h.reg.panels.length, 1)
  assert.equal(h.reg.panels[0].region, "side")
  assert.equal(h.reg.menus.length, 1)
  const commands = h.reg.commands.map((g) => g())
  assert.deepEqual(commands.map((c) => c.id).sort(), ["card", "find", "open", "open-card"])
  assert.equal(commands.find((c) => c.id === "open").bind, "mod+shift+k")
  assert.equal(commands.find((c) => c.id === "find").bind, "mod+shift+j")
  assert.deepEqual(commands.filter((c) => c.slash).map((c) => c.slash.name).sort(), ["card", "card-open"])
  assert.deepEqual(h.reg.slots.map((s) => s.at).sort(), ["session.header", "session.location.menu"])
})

test("the panel renders the four default columns and adds a card inline", async () => {
  const h = harness()
  await flush()
  const region = h.mount.querySelector('[aria-label="Kanban board"]')
  assert.ok(region, "board region")
  assert.equal(h.mount.querySelector('[data-menu="Project"]'), null)
  assert.equal(byText(h.mount, "[role=tab]", "All boards"), undefined)
  const columns = [...h.mount.querySelectorAll("[data-kb-column]")].map((n) => n.dataset.kbColumn)
  assert.deepEqual(columns, ["todo", "in_progress", "review", "done"])
  h.mount.querySelector('[aria-label="Add card to Todo"]').click()
  await flush()
  const input = h.mount.querySelector('input[aria-label="New card in Todo"]')
  input.value = "Smoke card"
  input.dispatchEvent(new window.Event("input"))
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter" }))
  await flush()
  assert.equal(h.boardDoc().cards.length, 1)
  assert.equal(h.boardDoc().cards[0].title, "Smoke card")
  assert.ok(h.mount.querySelector('[data-kb-card]'), "card rendered")
})

test("Swarm project switching uses a separate board and indexes changes in All boards", async () => {
  const projects = [
    { node: "sidecar", nodeName: "This machine", id: "a", name: "proj-a", worktree: "C:/work/proj-a" },
    { node: "pi", nodeName: "Pi", id: "b", name: "remote-project", worktree: "/work/remote-project" },
  ]
  const h = harness({ version: 1, projects: () => projects, refreshProjects: async () => {}, node: (id) => ({ name: id === "pi" ? "Pi" : "This machine" }) })
  await flush()
  h.mount.querySelector('[data-menu-item="remote-project — /work/remote-project"]').click()
  await flush()
  h.mount.querySelector('[aria-label="Add card to Todo"]').click()
  await flush()
  const input = h.mount.querySelector('[aria-label="New card in Todo"]')
  input.value = "Remote fixture card"
  input.dispatchEvent(new window.Event("input"))
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter" }))
  await flush()
  assert.match(h.mount.textContent, /Remote fixture card/)
  byText(h.mount, '[role=tab]', "All boards").click()
  await flush()
  const overview = h.mount.querySelector('[data-kb-all-boards]')
  assert.match(overview.textContent, /This machine.*No board yet.*Pi.*1 open · 0 in progress · 0 done/)
  h.mount.querySelector(`[data-menu-item="Back to this chat's project"]`).click()
  await flush()
  assert.doesNotMatch(h.mount.textContent, /Remote fixture card/)
})

test("Alt+ArrowRight moves the focused card and offers Undo", async () => {
  const h = harness()
  await flush()
  h.mount.querySelector('[aria-label="Add card to Todo"]').click()
  await flush()
  const input = h.mount.querySelector('input[aria-label="New card in Todo"]')
  input.value = "Mover"
  input.dispatchEvent(new window.Event("input"))
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter" }))
  await flush()
  const card = h.mount.querySelector("[data-kb-card]")
  card.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }))
  await flush()
  assert.equal(h.boardDoc().cards[0].columnId, "in_progress")
  const undo = h.toasts.find((t) => t.title === "Moved to In Progress")
  assert.ok(undo?.actions?.[0]?.label === "Undo")
  undo.actions[0].run()
  await flush()
  assert.equal(h.boardDoc().cards[0].columnId, "todo")
})

test("Undo of an older change is refused once the board changed since", async () => {
  const h = harness()
  await flush()
  h.mount.querySelector('[aria-label="Add card to Todo"]').click()
  await flush()
  const input = h.mount.querySelector('input[aria-label="New card in Todo"]')
  input.value = "Twice"
  input.dispatchEvent(new window.Event("input"))
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter" }))
  await flush()
  const press = () => h.mount.querySelector("[data-kb-card]").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }))
  press()
  await flush()
  press()
  await flush()
  assert.equal(h.boardDoc().cards[0].columnId, "review")
  const first = h.toasts.find((t) => t.title === "Moved to In Progress")
  first.actions[0].run()
  await flush()
  assert.equal(h.boardDoc().cards[0].columnId, "review", "stale undo must not clobber the later move")
  assert.ok(h.toasts.some((t) => t.title === "Cannot undo"))
  h.toasts.find((t) => t.title === "Moved to Review").actions[0].run()
  await flush()
  assert.equal(h.boardDoc().cards[0].columnId, "in_progress")
})

test("detail view saves edits, and Start session creates, prompts, links and opens a chat", async () => {
  const h = harness()
  await flush()
  h.mount.querySelector('[aria-label="Add card to Todo"]').click()
  await flush()
  const input = h.mount.querySelector('input[aria-label="New card in Todo"]')
  input.value = "Detail me"
  input.dispatchEvent(new window.Event("input"))
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter" }))
  await flush()
  h.mount.querySelector("[data-kb-card]").click()
  await flush()
  const assignee = h.mount.querySelector('input[aria-label="Assignee"]')
  assignee.value = "ana"
  assignee.dispatchEvent(new window.Event("input"))
  await flush()
  byText(h.mount, "button", "Save").click()
  await flush()
  assert.equal(h.boardDoc().cards[0].assignee, "ana")
  assert.equal(h.boardDoc().notifications.length, 1)
  byText(h.mount, "button", "Start session").click()
  await flush()
  byText(document.body, "button", "Start session") // the dialog's own button
  const dialogButtons = [...document.querySelectorAll("[data-dialog-root] button")].filter((b) => b.textContent.trim() === "Start session")
  dialogButtons.at(-1).click()
  await flush()
  await flush()
  assert.deepEqual(h.prompts[0].create, { title: "Detail me", location: { directory: "C:/work/proj-a" } })
  assert.equal(h.prompts[1].prompt.text, "Detail me")
  assert.equal(h.boardDoc().cards[0].sessions[0].sessionID, "ses_test1")
  assert.equal(h.tabsOpened[0].s.id, "ses_test1")
})

test("settings adds a column and the list and timeline tabs render", async () => {
  const h = harness()
  await flush()
  h.mount.querySelector('[aria-label="Board settings"]').click()
  await flush()
  const name = h.mount.querySelector('input[aria-label="New column name"]')
  name.value = "Blocked"
  name.dispatchEvent(new window.Event("input"))
  await flush()
  byText(h.mount, "button", "Add column").click()
  await flush()
  assert.deepEqual(h.boardDoc().columns.map((c) => c.id), ["todo", "in_progress", "review", "done", "blocked"])
  h.mount.querySelector('[aria-label="Back"]').click()
  await flush()
  byText(h.mount, "button", "List").click()
  await flush()
  assert.ok(h.mount.querySelector('[aria-label="Card list"]'))
  byText(h.mount, "button", "Timeline").click()
  await flush()
  assert.ok(byText(h.mount, "div", "No tasks to display."))
})
