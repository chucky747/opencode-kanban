// Start an OpenCode session from a card (replaces Ingenium "Dispatch as Job").
import { createEffect, createSignal, Show } from "solid-js"
import { sessionPrompt } from "../board"
import type { Card } from "../model"
import { locationKey, type ProjectLocation } from "../store"
import { useSwarm } from "../swarm-contract"
import type { Controller } from "./controller"
import { errorText } from "./controller"
import { fieldStyle, font, muted, faint } from "./theme"

export interface StartResult {
  sessionID?: string
  draft?: boolean
}

/** Creates a session in the board's project directory, sends the prompt, links it to the card and opens it. */
export async function startSession(c: Controller, card: Card, prompt: string, target?: ProjectLocation): Promise<StartResult> {
  const source = c.location()
  const owningSession = c.sessionID()
  const location = target ?? source
  if (!location || !source || !owningSession || !c.ready() || c.error()) throw new Error("This board is not ready.")
  const server = c.ctx.servers.get(location.server)
  if (!server || server.connected === false || server.compatible === false) throw new Error("That OpenCode server is not connected or compatible.")
  const create = server.client?.session?.create
  if (typeof create !== "function") {
    // No way to create and link a session: open a draft for the user to send. It cannot be linked.
    c.ctx.layout.draft({ server: location.server, directory: location.directory, prompt })
    return { draft: true }
  }
  const session = await server.client.session.create({ title: card.title, location: { directory: location.directory } })
  const sessionID = (session?.id ?? session?.data?.id) as string | undefined
  if (!sessionID) throw new Error("The server did not return a session.")
  await server.client.session.prompt({ sessionID, text: prompt })
  const now = new Date().toISOString()
  const link = { sessionID, server: location.server, title: card.title, createdAt: now }
  // Never write a link to another board if the user switched projects during dispatch.
  const linked = c.sessionID() === owningSession && locationKey(c.location() ?? location) === locationKey(source) &&
    await c.commit({ kind: "linkSession", id: card.id, link }, { quiet: true })
  c.ctx.tabs.open({ server: location.server, id: sessionID }, { focus: true })
  if (!linked) throw new Error("The chat opened, but the original card could no longer be linked.")
  return { sessionID }
}

export function openLinkedChat(c: Controller, server: string, id: string) {
  c.ctx.tabs.open({ server, id }, { focus: true })
}

/** Confirm dialog with an editable prompt, so nothing is sent without review. */
export function openStartSessionDialog(c: Controller, card: Card) {
  const source = c.location()
  c.ctx.dialogs.open((dialog: { close(): void }) => {
    const swarm = useSwarm(c.ctx)
    const [node, setNode] = createSignal(source?.server ?? "sidecar")
    const [directory, setDirectory] = createSignal(source?.directory ?? "")
    const [prompt, setPrompt] = createSignal(sessionPrompt(card))
    const [busy, setBusy] = createSignal(false)
    const [error, setError] = createSignal<string>()
    createEffect(() => {
      const active = swarm()
      const id = node()
      if (!source) return
      setDirectory(id === source.server ? source.directory : "")
      if (active && id !== source.server) {
        void active.match(id, source).then(({ best }) => {
          if (node() === id && swarm() === active && !directory() && best?.node === id) setDirectory(best.worktree)
        }).catch(() => { /* the user can still pick a project */ })
      }
    })
    const start = async () => {
      if (!prompt().trim()) {
        setError("Write a prompt first.")
        return
      }
      setBusy(true)
      setError(undefined)
      try {
        const current = c.location()
        if (!source || !current || locationKey(current) !== locationKey(source)) throw new Error("The board changed. Open the card and try again.")
        const active = swarm()
        const target = active ? { server: node(), directory: directory() } : undefined
        if (target && (!target.directory || (target.server !== source.server && !active?.projects(target.server).some((p) => p.worktree === target.directory)))) {
          throw new Error("Choose a project on the selected node first.")
        }
        const result = await startSession(c, card, prompt().trim(), target)
        if (target && result.sessionID) active?.track(target.server, result.sessionID, card.title)
        dialog.close()
        c.ctx.toast.show(
          result.draft
            ? { title: "Opened a draft", description: "Send it yourself; a draft cannot be linked to the card." }
            : { variant: "success", title: "Session started", description: card.title },
        )
      } catch (err) {
        setError(errorText(err))
        c.ctx.toast.show({ variant: "error", title: "Could not start the session", description: errorText(err) })
      } finally {
        setBusy(false)
      }
    }
    return (
      <c.ctx.ui.Dialog
        title="Start a session from this card"
        description={swarm() ? "Choose where to start the chat. It receives the prompt below and is linked to this card." : "A new chat opens in this project and receives the prompt below. It is linked to the card."}
        size="large"
        footer={
          <div style={{ display: "flex", "justify-content": "flex-end", gap: "8px", width: "100%" }}>
            <c.ctx.ui.Button variant="ghost" onClick={dialog.close}>
              Cancel
            </c.ctx.ui.Button>
            <c.ctx.ui.Button variant="contrast" busy={busy()} onClick={() => void start()}>
              Start session
            </c.ctx.ui.Button>
          </div>
        }
      >
        <div style={{ display: "flex", "flex-direction": "column", gap: "8px" }}>
          <Show when={swarm()}>{(active) => {
            const NodePicker = active().NodePicker
            const ProjectPicker = active().ProjectPicker
            return <>
              <NodePicker label="Run on" value={node()} onChange={setNode} />
              <Show when={node() !== source?.server}>
                <ProjectPicker label="Project on node" node={node()} value={directory()} onChange={setDirectory} />
              </Show>
            </>
          }}</Show>
          <label for="kb-session-prompt" style={{ color: muted, ...font.meta }}>
            Prompt
          </label>
          <textarea
            id="kb-session-prompt"
            class="kb-input"
            style={{ ...fieldStyle, "min-height": "200px", resize: "vertical" }}
            value={prompt()}
            onInput={(event) => setPrompt(event.currentTarget.value)}
          />
          {error() ? (
            <div role="alert" style={{ color: "var(--v2-state-fg-danger, #eb5757)", ...font.meta }}>
              {error()}
            </div>
          ) : (
            <div style={{ color: faint, ...font.meta }}>The chat's title is the card's title.</div>
          )}
        </div>
      </c.ctx.ui.Dialog>
    )
  })
}

const agentCache = new Map<string, Promise<string[]>>()

/** Agent names for @mentions; an empty list when the server cannot list them (mentions stay free text). */
export function loadAgents(c: Controller): Promise<string[]> {
  const location = c.location()
  if (!location) return Promise.resolve([])
  const key = `${location.server}\n${location.directory}`
  let pending = agentCache.get(key)
  if (!pending) {
    const server = c.ctx.servers.get(location.server)
    pending = Promise.resolve(server?.client?.agent?.list?.({ location: { directory: location.directory } }))
      .then((result: any) => {
        const list: any[] = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : []
        return [...new Set(list.map((a) => String(a?.name ?? a?.id ?? "")).filter(Boolean))].sort()
      })
      .catch(() => [])
    agentCache.set(key, pending)
  }
  return pending
}
