import { For, Show, createEffect } from "solid-js"
import { decodeIndex } from "../board-index"
import type { Card } from "../model"
import { locationKey, type ProjectLocation } from "../store"
import { useSwarm, type SessionState, type SwarmProject } from "../swarm-contract"
import { Dot, EmptyState, border, danger, faint, font, info, muted, text, warning } from "./theme"

const status: Record<SessionState, [string, string]> = {
  running: ["Running", info], idle: ["Idle", faint], "needs-input": ["Needs input", warning],
  offline: ["Offline", faint], unknown: ["Unknown", faint], error: ["Error", danger],
}

export function LinkedStatuses(props: { ctx: any; links: Card["sessions"] }) {
  const swarm = useSwarm(props.ctx)
  createEffect(() => {
    const value = swarm()
    if (!value) return
    for (const link of props.links) if (link.server !== "sidecar") value.track(link.server, link.sessionID, link.title)
  })
  return (
    <Show when={swarm()}>{(active) => (
      <For each={props.links.filter((link) => link.server !== "sidecar")}>{(link) => {
        const state = () => active().sessionState(link.server, link.sessionID)
        return <span data-kb-session-state={state()} title={link.title} style={{ display: "inline-flex", gap: "4px", "align-items": "center", color: muted, ...font.meta }}>
          <Dot color={status[state()][1]} />{status[state()][0]}
        </span>
      }}</For>
    )}</Show>
  )
}

export function AllBoards(props: {
  ctx: any
  projects: readonly SwarmProject[]
  open(project: ProjectLocation): void
}) {
  const index = () => decodeIndex(props.ctx.stores.index?.value?.json)
  const nodes = () => [...new Set(props.projects.map((project) => project.node))]
  return (
    <div data-kb-all-boards style={{ overflow: "auto", padding: "12px", flex: 1 }}>
      <Show when={nodes().length} fallback={<EmptyState title="No projects found" body="Check that the servers are connected, then refresh the project list." />}>
        <For each={nodes()}>{(id) => {
          const projects = () => props.projects.filter((project) => project.node === id)
          return <section style={{ "margin-bottom": "16px" }}>
            <h3 style={{ margin: "0 0 8px", ...font.title }}>{projects()[0]?.nodeName}</h3>
            <For each={projects()}>{(project) => {
              const location = { server: project.node, directory: project.worktree }
              const summary = () => index()[locationKey(location)]
              return <button type="button" class="kb-row" onClick={() => props.open(location)}
                style={{ display: "block", width: "100%", padding: "8px", color: text, background: "none", border: 0, "border-bottom": `0.5px solid ${border}`, "text-align": "left", "overflow-wrap": "anywhere" }}>
                <div style={font.title}>{project.name}</div>
                <div style={{ ...font.meta, color: muted }}>{project.worktree}</div>
                <div style={{ ...font.meta, color: faint }}>
                  {summary() ? `${summary()!.open} open · ${summary()!.inProgress} in progress · ${summary()!.done} done · ${new Date(summary()!.updatedAt).toLocaleString()}` : "No board yet"}
                </div>
              </button>
            }}</For>
          </section>
        }}</For>
      </Show>
    </div>
  )
}
