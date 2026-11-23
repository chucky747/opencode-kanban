import { Plugin } from "@opencode/plugin"
import { expandPath } from "./paths"
import { KanbanRpc } from "./rpc"

export const VERSION = "0.1.0"

function readPath(input: unknown): string {
  const value = (input as { path?: unknown } | undefined)?.path
  return typeof value === "string" ? value : ""
}

export default Plugin.define({
  id: "opencode-kanban",
  async setup(ctx) {
    let dispose: (() => void) | undefined
    try {
      const registration = await ctx.rpc.register(KanbanRpc, {
        expandPath: async (input) => ({ path: expandPath(readPath(input)) }),
        ping: async () => ({ ok: true, version: VERSION }),
      })
      dispose = () => {
        void registration.dispose()
      }
    } catch (error) {
      // The board does not need the server half; it only loses path expansion.
      console.warn("[kanban] server helpers unavailable", error)
    }
    return () => {
      dispose?.()
    }
  },
})
