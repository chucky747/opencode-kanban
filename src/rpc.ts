import { Rpc } from "@opencode/plugin/rpc"
import { Schema as S } from "effect"
import { PanelOpSchema } from "./board-ops"
import { SYNC_STATES } from "./sync/status"
import { PreviewSchema, SyncConfigSchema } from "./sync/schemas"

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

const session = { sessionID: S.String }
const project = { projectID: S.String }
const document = { doc: S.String, version: S.Int }
const stored = { ...document, legacyImported: S.optionalKey(S.Boolean) }
const standard = S.toStandardSchemaV1
const errors = { board_error: standard(S.Struct({})) }
const syncStatus = S.Struct({
  state: S.Literals(SYNC_STATES),
  lastCheckAt: S.NullOr(S.Number), nextRetryAt: S.NullOr(S.Number),
  pending: S.Int, conflicts: S.Int, message: S.optionalKey(S.String),
})
const statusResult = { input: standard(S.Struct(session)), output: standard(S.Struct({ ...project, status: syncStatus })), errors }
const layoutProjects = S.Array(S.Struct({
  id: S.String, name: S.String, file: S.String, present: S.Boolean, updatedAt: S.NullOr(S.String),
}))
const layoutView = S.Struct({
  branch: S.String, head: S.NullOr(S.String),
  index: S.Struct({ present: S.Boolean, projects: S.Int, archived: S.Int, retired: S.Int }),
  registered: S.Boolean, file: S.NullOr(S.String),
  projects: layoutProjects,
  archived: S.Array(S.Struct({ id: S.String, name: S.String, file: S.String, archive: S.String, present: S.Boolean,
    updatedAt: S.NullOr(S.String) })),
  unregistered: S.NullOr(S.Array(S.String)), legacy: S.Boolean, problems: S.Array(S.String),
})
const diagnoseOutput = standard(S.Struct({
  chat: S.Struct({ projectID: S.String, directory: S.String }),
  plugin: S.Struct({ projectID: S.String, directory: S.String }),
  chatProjectKey: S.String,
  pluginProjectKey: S.String,
  match: S.Boolean,
  matched: S.Literals(["project id", "directory", "none"]),
  failed: S.Array(S.String),
  registration: S.Struct({ status: S.Literals(["present", "missing", "unknown"]), found: S.Array(S.String) }),
  entries: S.Array(S.Struct({ package: S.String })),
  report: S.String,
}))

export const KanbanRpc = Rpc.define({
  id: "opencode-kanban.server",
  methods: {
    expandPath: { input: pathObject, output: pathObject },
    ping: { input: { type: "object", properties: {}, additionalProperties: false } as const, output: pingOutput },
    read: {
      input: standard(S.Struct(session)),
      output: standard(S.Union([S.Struct({ ...project, ...stored }), S.Struct({ ...project, doc: S.Null })])),
      errors,
    },
    mutate: {
      input: standard(S.Struct({ ...session, op: S.Struct({ version: S.Int, actor: S.String, change: PanelOpSchema }) })),
      output: standard(S.Struct(stored)),
      errors,
    },
    diagnose: {
      input: standard(S.Struct(session)),
      output: diagnoseOutput,
      errors,
    },
    upload: {
      input: standard(S.Struct({ ...session, doc: S.String })),
      output: standard(S.Struct({ uploaded: S.Boolean, ...stored })),
      errors,
    },
    importLegacy: {
      input: standard(S.Struct({ ...session, doc: S.String })),
      output: standard(S.Struct({ imported: S.Int, ...document })),
      errors,
    },
    syncStatus: statusResult,
    syncLayout: {
      input: standard(S.Struct(session)),
      output: standard(S.Struct({ ...project, layout: layoutView })),
      errors,
    },
    syncNow: statusResult,
    syncReload: statusResult,
    syncInfo: {
      input: standard(S.Struct(session)),
      output: standard(S.Struct({ ...project, config: S.optionalKey(SyncConfigSchema), bound: S.Boolean, retained: S.Boolean })),
      errors,
    },
    syncPreview: {
      input: standard(S.Struct({ ...session, draft: S.optionalKey(S.Struct({
        repository: S.String, branch: S.String, boardId: S.optionalKey(S.String),
      })) })),
      output: standard(S.Struct({ ...project, preview: PreviewSchema })),
      errors,
    },
    syncBind: statusResult,
    syncDisconnect: statusResult,
    syncConflicts: {
      input: standard(S.Struct(session)),
      output: standard(S.Struct({ ...project, version: S.Int, conflicts: S.Array(S.Struct({
        id: S.String, entity: S.Struct({ kind: S.String, id: S.String }),
        field: S.String, kept: S.Unknown, attempted: S.Unknown, reason: S.String,
        actor: S.String, createdAt: S.String, canReapply: S.Boolean,
      })) })),
      errors,
    },
  },
  events: {
    changed: { schema: standard(S.Struct({ ...project, version: S.Int })) },
    syncChanged: { schema: standard(S.Struct({ ...project, status: syncStatus })) },
  },
})
