// Start an OpenCode session from a card (replaces Ingenium "Dispatch as Job").
import { createSignal } from "solid-js"
import { linkSession, sessionPrompt } from "../board"
import type { Card } from "../model"
import type { Controller } from "./controller"
import { errorText } from "./controller"
import { fieldStyle, font, muted, faint } from "./theme"

export interface StartResult {
  sessionID?: string
  draft?: boolean
}

/** Creates a session in the board's project directory, sends the prompt, links it to the card and opens it. */
export async function startSession(c: Controller, card: Card, prompt: string): Promise<StartResult> {
  const location = c.location()
  if (!location) throw new Error("This board has no project directory yet.")
  const server = c.ctx.servers.get(location.server)
  if (!server) throw new Error("That OpenCode server is no longer connected.")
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
  c.commit((board) => linkSession(board, card.id, { sessionID, server: location.server, title: card.title, createdAt: now }, c.env()), {
    quiet: true,
  })
  c.ctx.tabs.open({ server: location.server, id: sessionID }, { focus: true })
  return { sessionID }
}

export function openLinkedChat(c: Controller, server: string, id: string) {
  c.ctx.tabs.open({ server, id }, { focus: true })
}

/** Confirm dialog with an editable prompt, so nothing is sent without review. */
export function openStartSessionDialog(c: Controller, card: Card) {
  c.ctx.dialogs.open((dialog: { close(): void }) => {
    const [prompt, setPrompt] = createSignal(sessionPrompt(card))
    const [busy, setBusy] = createSignal(false)
    const [error, setError] = createSignal<string>()
    const start = async () => {
      if (!prompt().trim()) {
        setError("Write a prompt first.")
        return
      }
      setBusy(true)
      setError(undefined)
      try {
        const result = await startSession(c, card, prompt().trim())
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
        description="A new chat opens in this project and receives the prompt below. It is linked to the card."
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
