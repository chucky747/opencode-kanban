import type { Plugin } from "@opencode/plugin/gui"
import type { IpcImpl } from "@opencode/plugin/gui/main"
import { boardProjectKey } from "../project-key"
import { configFile, syncHome } from "../sync/paths"
import { backupBoard, MAX_BACKUP_BYTES, readConfigFile, removeProject, writeProject } from "../sync/settings-store"
import { validateConfig } from "../sync/config"
import { accessReason, denied, type AccessRecord } from "./access"
import { KanbanSettings } from "./settings-ipc"

type Scope = { server: string; sessionID: string; projectID: string }
export type Endpoint = {
  id: string
  url: string
  headers: Readonly<Record<string, string>>
  sameMachine: boolean
}
export type Endpoints = { get(id: string): Endpoint | undefined }
/** Resolves ownership to a record; it never throws for a non-owner so the caller can explain the refusal. */
export type AccessCheck = (scope: Scope, signal: AbortSignal) => Promise<AccessRecord>

const sessionPattern = /^ses[a-zA-Z0-9_-]{1,160}$/
const NOT_A_SESSION = "the session id is not a Desktop session id"

/** A bounded display value: identifiers and paths only, never headers or endpoint credentials. */
function text(value: unknown, max = 160) {
  const string = (typeof value === "string" ? value : JSON.stringify(value) ?? String(value))
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, "$1[redacted]@")
  return string.length > max ? `${string.slice(0, max)}…` : string
}

/** The host and port of an endpoint; never its path, query, user info or headers. */
function hostOf(url: string) {
  try {
    return new URL(url).host || "an empty host"
  } catch {
    return "an unreadable address"
  }
}

function errorName(error: unknown) {
  const name = (error as { name?: unknown } | undefined)?.name
  return typeof name === "string" && name ? name : "an error"
}

type SessionAnswer = { id?: unknown; projectID?: unknown; location?: { directory?: unknown } }

/**
 * The host's session route answers with the envelope `{ data: <session> }`: the app's own client calls
 * `GET /api/session/:id` and reads `value.data` (`@opencode/client` `session.get`). Reading the envelope's
 * `data` is the contract; a bare session object is accepted too, with the same identity comparisons, for a
 * host that answers without the envelope.
 */
function sessionAnswer(value: unknown): SessionAnswer | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  if (!("data" in value)) return value as SessionAnswer
  const data = (value as { data?: unknown }).data
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined
  return data as SessionAnswer
}

/**
 * The one ownership check for writes. Each failure names the check and the values compared, so the page can say
 * whether this profile is not the owner or the host refused the call. Headers, passwords and tokens are never read
 * into the record; the endpoint is identified by host and port only.
 */
export async function inspectAccess(scope: Scope, signal: AbortSignal, endpoints: Endpoints): Promise<AccessRecord> {
  if (scope.server !== "sidecar") return denied("not-sidecar", "server", `expected "sidecar"; got ${text(scope.server)}`)
  if (!sessionPattern.test(scope.sessionID)) return denied("invalid-session", "sessionID", NOT_A_SESSION)
  if (typeof scope.projectID !== "string" || !scope.projectID) return denied("invalid-project", "projectID", "the project id is empty")
  if (signal.aborted) return denied("aborted", "signal", "the page closed before the check")
  const endpoint = endpoints.get("sidecar")
  if (!endpoint) return denied("no-endpoint", "endpoint", 'serverEndpoints.get("sidecar") returned nothing')
  if (endpoint.id !== "sidecar") return denied("endpoint-id", "endpoint.id", `expected "sidecar"; got ${text(endpoint.id)}`)
  if (!endpoint.sameMachine) return denied("not-same-machine", "sameMachine", `expected true; got false for ${hostOf(endpoint.url)}`)
  let response: Response
  try {
    response = await fetch(new URL(`/api/session/${encodeURIComponent(scope.sessionID)}`, endpoint.url), {
      headers: endpoint.headers, signal, redirect: "error",
    })
  } catch (error) {
    if (signal.aborted) return denied("aborted", "signal", "the page closed before the check")
    return denied("session-unreachable", "fetch", `${errorName(error)} from ${hostOf(endpoint.url)}`)
  }
  if (!response.ok) return denied("session-refused", "response", `HTTP ${response.status} from ${hostOf(endpoint.url)}`)
  let body: unknown
  try {
    body = await response.json() as unknown
  } catch {
    return denied("session-unreachable", "response", `an unreadable body from ${hostOf(endpoint.url)}`)
  }
  const session = sessionAnswer(body)
  if (!session) return denied("session-unidentified", "session", "the host's answer was not a session")
  // Absence of an id is not evidence of the same chat: a proxy or stub answers any path, so writes stay
  // disabled. A different id is a genuine mismatch; both are refused, for different stated reasons.
  if (typeof session.id !== "string" || !session.id) {
    return denied("session-unidentified", "session.id", "the host returned no session id")
  }
  if (session.id !== scope.sessionID) return denied("session-mismatch", "session.id", `expected ${text(scope.sessionID)}; got ${text(session.id)}`)
  if (typeof session.projectID !== "string" || !session.projectID) {
    return denied("project-mismatch", "session.projectID", "the session reported no project id")
  }
  const directory = session.location?.directory
  if (typeof directory !== "string" || !directory) {
    return denied("project-mismatch", "session.location.directory", "the session reported no directory")
  }
  const actual = boardProjectKey(session.projectID, directory)
  if (actual !== scope.projectID) {
    return denied("project-mismatch", "projectMatch",
      `expected ${text(scope.projectID)}; got ${text(actual)} for session project ${text(session.projectID)} in ${text(directory)}`)
  }
  return {
    owner: true, code: "owner", reason: accessReason("owner"),
    failed: "none", detail: `the local sidecar at ${hostOf(endpoint.url)} confirmed this chat and project`,
  }
}

export function settingsHandlers(check: AccessCheck, paths = { file: configFile(), home: syncHome() }): IpcImpl<typeof KanbanSettings.spec> {
  const requireOwner = async (scope: Scope, signal: AbortSignal) => {
    if (signal.aborted) throw new Error(accessReason("aborted"))
    const access = await check(scope, signal)
    if (!access.owner) throw new Error(access.reason)
  }
  return {
    async access(scope, caller) {
      return check(scope, caller.signal)
    },
    async read(scope, caller) {
      await requireOwner(scope, caller.signal)
      const projects = await readConfigFile(paths.file)
      // Only the selected project; no configuration or server-local replica ID.
      return Object.hasOwn(projects, scope.projectID)
        ? [{ projectID: scope.projectID, name: projects[scope.projectID]!.replica.name }] : []
    },
    async writeProject(input, caller) {
      const { config, ...scope } = input
      await requireOwner(scope, caller.signal)
      if (!config || typeof config !== "object" || !("mode" in config) ||
          ("replica" in config && config.replica && Object.hasOwn(config.replica, "id"))) {
        throw new Error("Choose Seed or Join without supplying a replica ID.")
      }
      const checked = validateConfig(config)
      if (!/^[1-9]\d*$/.test(checked.repo.id)) throw new Error("Test the repository connection to verify its ID.")
      await writeProject(paths.file, scope.projectID, checked)
      return true
    },
    async removeProject(scope, caller) {
      await requireOwner(scope, caller.signal)
      await removeProject(paths.file, scope.projectID)
      return true
    },
    async backup(input, caller) {
      const { doc, version, ...scope } = input
      await requireOwner(scope, caller.signal)
      if (typeof doc !== "string" || Buffer.byteLength(doc) > MAX_BACKUP_BYTES) throw new Error("Kanban backup is invalid or too large.")
      try {
        const board = JSON.parse(doc)
        if (!board || !(Array.isArray(board.cards) || Array.isArray(board.tasks))) throw new Error()
      } catch { throw new Error("The backup must contain a Kanban board document.") }
      return backupBoard(paths.home, doc, version)
    },
  }
}

export const main: Plugin.MainSetup = (ctx) => {
  ctx.provide(KanbanSettings, settingsHandlers(async (scope, signal) => {
    const access = await inspectAccess(scope, signal, ctx.serverEndpoints)
    // A debug-level desktop log record: the failing check and values, never headers or credentials.
    if (!access.owner) ctx.log.write("debug", "kanban settings access denied", {
      code: access.code, failed: access.failed ?? "none", detail: access.detail ?? "none",
    })
    return access
  }))
}
