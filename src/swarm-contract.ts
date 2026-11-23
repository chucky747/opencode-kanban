import { Contract } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"

// This token is deliberately local: Kanban has no Swarm package dependency.
export const SWARM_ID = "opencode-swarm.nodes"
export type SessionState = "running" | "idle" | "needs-input" | "error" | "offline" | "unknown"
export interface SwarmProject {
  node: string
  nodeName: string
  id: string
  name: string
  worktree: string
}
interface Swarm {
  version: 1
  nodes(): readonly { id: string; name: string; connected: boolean; compatible: boolean }[]
  node(id: string): ReturnType<Swarm["nodes"]>[number] | undefined
  projects(id?: string): readonly SwarmProject[]
  refreshProjects(id?: string): Promise<void>
  match(id: string, source: { server: string; directory: string }): Promise<{ best?: SwarmProject }>
  sessionState(server: string, id: string): SessionState
  track(server: string, id: string, label?: string): void
  NodePicker(props: { value: string; label?: string; onChange(id: string): void }): JSX.Element
  ProjectPicker(props: { node: string; value: string; label?: string; onChange(directory: string): void }): JSX.Element
}
const token = Contract.define<Swarm, typeof SWARM_ID>(SWARM_ID)
export function useSwarm(ctx: any): () => Swarm | undefined {
  const read = ctx.use?.(token)
  return () => {
    const live = read?.()
    return live?.status === "active" && live.value?.version === 1 ? live.value : undefined
  }
}
