import { Ipc } from "@opencode/plugin/gui"
import { Schema as S } from "effect"
import { ACCESS_CODES } from "./access"
const scope = { server: S.Literal("sidecar"), sessionID: S.String, projectID: S.String }
const access = S.Struct({
  owner: S.Boolean,
  code: S.Literals(ACCESS_CODES),
  reason: S.String,
  failed: S.optionalKey(S.String),
  detail: S.optionalKey(S.String),
})
export const KanbanSettings = Ipc.define({
  id: "opencode-kanban.settings",
  methods: {
    /** Read-only: explains an ownership denial instead of throwing one across the bridge. */
    access: { input: S.Struct(scope), output: access },
    read: { input: S.Struct(scope), output: S.Array(S.Struct({ projectID: S.String, name: S.String })) },
    writeProject: { input: S.Struct({ ...scope, config: S.Unknown }), output: S.Boolean },
    removeProject: { input: S.Struct(scope), output: S.Boolean },
    backup: { input: S.Struct({ ...scope, doc: S.String, version: S.Int }), output: S.String },
  },
})
