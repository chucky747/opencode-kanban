import { Rpc } from "@opencode/plugin/rpc"

const pathObject = {
  type: "object",
  properties: { path: { type: "string" } },
  required: ["path"],
  additionalProperties: false,
} as const

const pingOutput = {
  type: "object",
  properties: { ok: { type: "boolean" }, version: { type: "string" } },
  required: ["ok", "version"],
  additionalProperties: false,
} as const

/**
 * The optional server half of the board. The window half works without it: it only uses the server
 * for path expansion (the renderer has no `os.homedir()`) and a liveness ping.
 */
export const KanbanRpc = Rpc.define({
  id: "opencode-kanban.server",
  methods: {
    expandPath: { input: pathObject, output: pathObject },
    ping: { input: { type: "object", properties: {}, additionalProperties: false } as const, output: pingOutput },
  },
  events: {},
})
