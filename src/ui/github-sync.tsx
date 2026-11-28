import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type Accessor } from "solid-js"
import type { ProjectLocation } from "../store"
import type { SyncStatus } from "../sync/status"
import { boardRpc, type Controller } from "./controller"
import { font, muted, warning } from "./theme"

const label: Record<SyncStatus["state"], string> = {
  off: "Off", connected: "Connected", syncing: "Syncing", paused: "Paused",
  "needs-attention": "Needs attention", error: "Error",
}
type Rpc = ReturnType<typeof boardRpc>
type Review = Awaited<ReturnType<Rpc["syncConflicts"]>>

export function useGitHubSync(
  c: Pick<Controller, "ctx" | "sessionID" | "user">, location: Accessor<ProjectLocation | undefined>,
  destination?: Accessor<string | undefined>,
) {
  const ctx = c.ctx
  const own = () => destination?.() ?? location()?.directory
  const [status, setStatus] = createSignal<SyncStatus>()
  const [unavailable, setUnavailable] = createSignal(false)
  const [reviewing, setReviewing] = createSignal(false)
  const [review, setReview] = createSignal<Review>()
  const [reviewError, setReviewError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [resolving, setResolving] = createSignal(false)
  const client = createMemo(() => {
    const here = location()
    return here?.server === "sidecar" ? ctx.client : here && ctx.servers.get(here.server)?.client
  })
  let target: { rpc: Rpc; id: string; destination: { location: { directory: string }; signal: AbortSignal }; projectID?: string } | undefined
  let request = 0
  const loadReview = async () => {
    const selected = target
    if (!selected) return
    const ticket = ++request
    setReviewError(undefined)
    try {
      const value = await selected.rpc.syncConflicts({ sessionID: selected.id }, selected.destination)
      if (selected === target && ticket === request && value.projectID === selected.projectID) setReview(value)
    } catch {
      if (selected === target && ticket === request) setReviewError("Could not read sync conflicts.")
    }
  }
  createEffect(on([location, c.sessionID, client, destination ?? (() => undefined)], ([here, id, active]) => {
    setStatus(undefined)
    setUnavailable(false)
    setReviewing(false)
    setReview(undefined)
    setBusy(false)
    setResolving(false)
    if (!here || !id || !active) return
    const abort = new AbortController()
    onCleanup(() => { abort.abort(); target = undefined })
    const { signal } = abort
    void (async () => {
      try {
        const rpc = boardRpc(ctx, here.server)
        const destination = { location: { directory: own() ?? here.directory }, signal }
        const selected = target = { rpc, destination, id, projectID: undefined as string | undefined }
        const early = new Map<string, SyncStatus>()
        const offStatus = rpc.events.on("syncChanged", ({ data }) => {
          if (!selected.projectID) early.set(data.projectID, data.status)
          else if (data.projectID === selected.projectID) setStatus(data.status)
        }, { signal })
        const offBoard = rpc.events.on("changed", ({ data }) => {
          if (data.projectID === selected.projectID && reviewing()) void loadReview()
        }, { signal })
        onCleanup(() => { offStatus(); offBoard() })
        const initial = await rpc.syncStatus({ sessionID: id }, destination)
        if (signal.aborted) return
        selected.projectID = initial.projectID
        setStatus(early.get(initial.projectID) ?? initial.status)
        early.clear()
      } catch {
        if (!signal.aborted) setUnavailable(true)
      }
    })()
  }))
  createEffect(on([reviewing, () => status()?.conflicts], ([open]) => { if (open) void loadReview() }))

  const syncNow = async () => {
    const selected = target
    if (!selected || busy()) return
    setBusy(true)
    try {
      const { status: current } = await selected.rpc.syncNow({ sessionID: selected.id }, selected.destination)
      if (selected === target) ctx.toast.show({ title: current.state === "paused" || current.nextRetryAt !== null
        ? "Sync is waiting" : "Sync requested" })
    } catch {
      if (selected === target) ctx.toast.show({ variant: "error", title: "Could not request sync" })
    } finally { if (selected === target) setBusy(false) }
  }
  const resolve = async (id: string, action: "keep" | "reapply", version: number) => {
    const selected = target
    if (!selected || resolving()) return
    setResolving(true)
    setReviewError(undefined)
    try {
      await selected.rpc.mutate({ sessionID: selected.id, op: {
        version, actor: c.user, change: { kind: "resolveSyncConflict", id, action },
      } }, selected.destination)
      if (selected === target) void loadReview()
    } catch {
      if (selected === target) setReviewError("Could not resolve this conflict. Refresh the list and try again.")
    } finally { if (selected === target) setResolving(false) }
  }
  return { ctx, status, unavailable, reviewing, setReviewing, review, reviewError, loadReview, busy, syncNow, resolving, resolve }
}

type Controls = ReturnType<typeof useGitHubSync>
/**
 * One compact, text-free status: a muted GitHub mark when idle, a spinner only
 * while a real request is in flight, and a warning mark (plus a positive
 * conflict count) when a person is needed. Clicking always opens the native
 * GitHub Sync settings, where Sync now and conflict review live.
 */
export function GitHubSyncControl(props: { sync: Controls; placement: "header" | "toolbar"; onOpen: () => void }) {
  const s = props.sync, ctx = s.ctx
  const conflicts = () => s.status()?.conflicts ?? 0
  const syncing = () => s.status()?.state === "syncing"
  const icon = () => {
    const current = s.status()
    if (!current) return s.unavailable() ? "warning" : "github"
    if (current.state === "needs-attention" || current.state === "error" || current.conflicts > 0) return "warning"
    return "github"
  }
  const description = () => {
    const current = s.status()
    const state = current ? label[current.state] : s.unavailable() ? "Unavailable" : "Checking"
    const count = conflicts()
    return `GitHub Sync settings — ${state}${count > 0 ? ` — ${count} ${count === 1 ? "conflict" : "conflicts"}` : ""}`
  }
  return (
    <button
      type="button"
      class="kb-sync-button"
      data-kb-sync-placement={props.placement}
      data-kb-sync-state={s.status()?.state ?? (s.unavailable() ? "unavailable" : "loading")}
      data-kb-sync-icon={icon()}
      aria-label={description()}
      title={description()}
      onClick={props.onOpen}
      style={{
        display: "inline-flex", "align-items": "center", "justify-content": "center", gap: "2px",
        "min-width": "24px", "min-height": "24px", padding: "0 2px", background: "none", border: "0",
        color: icon() === "warning" ? warning : muted, "border-radius": "4px", "flex-shrink": 0,
      }}
    >
      <Show when={syncing()} fallback={
        <Show when={icon() === "warning"} fallback={<ctx.ui.Icon name="github" size="small" />}>
          <ctx.ui.Icon name="warning" size="small" />
        </Show>
      }>
        <ctx.ui.Loader />
      </Show>
      <Show when={conflicts() > 0}>
        <span aria-hidden="true" style={{ ...font.meta, color: warning }}>{conflicts()}</span>
      </Show>
    </button>
  )
}

const showValue = (value: unknown) => {
  const text = value === null ? "None" : typeof value === "string" ? value : JSON.stringify(value) ?? "None"
  return text.length > 500 ? `${text.slice(0, 500)}…` : text
}

export function GitHubConflictReview(props: { sync: Controls; readOnly?: boolean }) {
  const s = props.sync, ctx = s.ctx
  return (
    <Show when={s.reviewing()}>
      <section aria-label="Sync conflicts" style={{ padding: "12px", "max-height": "40%", overflow: "auto", "overflow-wrap": "anywhere", ...font.body }}>
        <h3 style={font.title}>Sync conflicts</h3>
        <Show when={s.reviewError()}>{(error) => <div role="alert">
          {error()} <ctx.ui.Button size="small" variant="ghost-muted" onClick={() => void s.loadReview()}>Refresh conflicts</ctx.ui.Button>
        </div>}</Show>
        <Show when={s.review()} fallback={<Show when={!s.reviewError()}><span role="status">Loading conflicts…</span></Show>}>
          {(review) => <For each={review().conflicts} fallback={<p>No conflicts to review.</p>}>
            {(conflict) => <div class="kb-row" style={{ padding: "8px 0" }}>
              <div style={font.title}>{`${conflict.entity.kind} · ${conflict.field} · ${conflict.actor}`}</div>
              <div style={{ color: muted, ...font.meta }}>{conflict.reason}</div>
              <div>Kept: {showValue(conflict.kept)}</div>
              <div>Attempted: {showValue(conflict.attempted)}</div>
              <Show when={!props.readOnly}>
                <ctx.ui.Button size="small" variant="ghost-muted" disabled={s.resolving()} onClick={() => void s.resolve(conflict.id, "keep", review().version)}>Keep</ctx.ui.Button>
                <ctx.ui.Button size="small" variant="ghost-muted" disabled={s.resolving() || !conflict.canReapply}
                  onClick={() => void s.resolve(conflict.id, "reapply", review().version)}>Reapply</ctx.ui.Button>
              </Show>
            </div>}
          </For>}
        </Show>
      </section>
    </Show>
  )
}
