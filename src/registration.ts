// Project-config registration guidance and the identity diagnostic.
//
// The server binds one plugin instance to one project: `ctx.location` is fixed when the host creates the instance
// (see @opencode/plugin/dist/effect/plugin.d.ts). A chat in another project is refused by the identity guard, and the
// only non-weakening fix is to register this plugin in that project's own `opencode.jsonc`, so the host creates a
// second instance bound to it. This module owns the exact text of that refusal and the diagnostic report; it is
// host-free so both are tested without a Desktop window.
import { existsSync, realpathSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

export const KANBAN_ID = "opencode-kanban"
export const ORCHESTRATION_ID = "orchestration-plugin"

export type PluginEntry = { package: string }
export type PluginSource = { type?: unknown; path?: unknown; target?: unknown }
export type PluginInfo = { id?: unknown; source?: PluginSource }

/** A config-safe display path: forward slashes, no trailing separator. Windows paths are accepted by the host. */
export function displayPath(value: string) {
  const path = value.replace(/\\/g, "/")
  return path.length > 1 ? path.replace(/\/+$/, "") : path
}

/** The package directory of a server module (`src/file.ts` -> package root). */
export function packageRoot(moduleURL: string) {
  return join(dirname(fileURLToPath(moduleURL)), "..")
}

/**
 * A sibling package directory when it exists, else the package name. The fallback keeps the guidance usable when
 * this plugin is installed on its own; it never makes the sibling a requirement.
 */
export function siblingEntry(root: string, name: string, fallback: string) {
  const candidate = join(root, "..", name)
  return existsSync(candidate) ? displayPath(candidate) : fallback
}

/** The package string from a host plugin listing: a local path or a package target. */
export function configuredEntry(info: PluginInfo | undefined): string | undefined {
  if (info?.source?.type === "local" && typeof info.source.path === "string" && info.source.path) {
    return displayPath(info.source.path)
  }
  if (info?.source?.type === "package" && typeof info.source.target === "string" && info.source.target) {
    return info.source.target
  }
  return undefined
}

/**
 * The two entries to add, in a stable order. The host's own configured source wins when it lists the plugin; the
 * current package directory and a sibling directory are the fallbacks. Never a sibling requirement: a missing
 * sibling becomes its package name.
 */
export function registrationEntries(listed: readonly PluginInfo[], root: string): [PluginEntry, PluginEntry] {
  const find = (id: string) => configuredEntry(listed.find((info) => info?.id === id))
  return [
    { package: find(KANBAN_ID) ?? displayPath(root) },
    { package: find(ORCHESTRATION_ID) ?? siblingEntry(root, ORCHESTRATION_ID, ORCHESTRATION_ID) },
  ]
}

export function configPath(directory: string) {
  return `${displayPath(directory)}/opencode.jsonc`
}

export function entryBlock(entries: readonly PluginEntry[]) {
  return `"plugins": [\n${entries.map((entry) => `  { "package": "${entry.package}" }`).join(",\n")}\n]`
}

export type RefusalInput = {
  chat: { projectID: string; directory: string }
  bound: { projectID: string; directory: string }
  entries: readonly PluginEntry[]
}

/**
 * The identity refusal, made actionable: the chat's project, the bound project, the exact config file, the exact
 * entries, and the reload. The guard itself is unchanged; this only explains how to give the project its own instance.
 */
export function refusalText(input: RefusalInput) {
  const chatName = projectNameOf(input.chat.directory)
  const boundName = projectNameOf(input.bound.directory)
  return `The selected session does not belong to the RPC destination project: this chat is in project ` +
    `"${chatName}" (${displayPath(input.chat.directory)}), but this Kanban instance is bound to project ` +
    `"${boundName}" (${displayPath(input.bound.directory)}).\n\n` +
    `To use the board in that project, add both entries below to that project's opencode.jsonc ` +
    `(at ${configPath(input.chat.directory)}), then reload OpenCode (restart the background service):\n\n` +
    `${entryBlock(input.entries)}\n\n` +
    `Click Diagnose to confirm the chat and the plugin instance report the same project.`
}

function projectNameOf(directory: string) {
  return displayPath(directory).split("/").filter(Boolean).at(-1) ?? directory
}

export type RegistrationStatus = { status: "present" | "missing" | "unknown"; found: string[] }

/** Which of the two entries the host lists for a location. A failed listing is `unknown`, never `missing`. */
export function registrationStatus(listed: readonly PluginInfo[] | undefined): RegistrationStatus {
  if (!listed) return { status: "unknown", found: [] }
  const found = [KANBAN_ID, ORCHESTRATION_ID].filter((id) => listed.some((info) => info?.id === id))
  return { status: found.length === 2 ? "present" : "missing", found }
}

export function registrationSummary(value: RegistrationStatus) {
  if (value.status === "unknown") return "unknown (the host did not list this project's plugins)"
  if (value.status === "present") return "both entries registered"
  const missing = [KANBAN_ID, ORCHESTRATION_ID].filter((id) => !value.found.includes(id))
  return `missing ${missing.join(", ")}`
}

/**
 * A directory key that treats Windows drive and UNC paths case-insensitively, and POSIX paths exactly. The host can
 * hold two project rows for one directory (no unique worktree key in its table), so the comparison must be about the
 * directory, not only the id.
 */
export function pathKey(value: string) {
  const path = displayPath(value)
  return /^(?:[a-z]:|\/\/)/i.test(path) ? path.toLowerCase() : path
}

export function sameDirectory(left: string, right: string) {
  return pathKey(canonicalForCompare(left)) === pathKey(canonicalForCompare(right))
}

/**
 * A canonical directory for comparison. The host stores `C:/...` forms; realpath resolves junctions and OneDrive
 * placeholders when the filesystem can, and the normalized text is the fallback (as the session reports it).
 */
export function canonicalForCompare(directory: string) {
  try {
    return displayPath(realpathSync.native(directory))
  } catch {
    return displayPath(directory)
  }
}

export type Matched = "project id" | "directory" | "none"

/**
 * Which comparison accepted the chat. A project-id match keeps the existing worktree rule (one project, several
 * directories); a directory match is the duplicate-id case; otherwise nothing matched.
 */
export function matchedBy(idsEqual: boolean, directoriesEqual: boolean): Matched {
  if (idsEqual) return "project id"
  return directoriesEqual ? "directory" : "none"
}

export type DiagnosticInput = RefusalInput & {
  registration: RegistrationStatus
}

export type Diagnostic = {
  chat: { projectID: string; directory: string }
  plugin: { projectID: string; directory: string }
  chatProjectKey: string
  pluginProjectKey: string
  match: boolean
  matched: Matched
  failed: string[]
  registration: RegistrationStatus
  entries: PluginEntry[]
  report: string
}

/**
 * The one-click diagnostic: both identities, the derived board keys, which comparison matched (or failed) and the
 * registration status. No tokens or secrets are read or reported.
 */
export function diagnostic(input: DiagnosticInput): Diagnostic {
  const chatProjectKey = input.chat.projectID
  const pluginProjectKey = input.bound.projectID
  const idsEqual = chatProjectKey === pluginProjectKey
  const directoriesEqual = sameDirectory(input.chat.directory, input.bound.directory)
  const matched = matchedBy(idsEqual, directoriesEqual)
  const match = matched !== "none"
  const failed = match ? [] : ["projectKey", "directory"]
  const report = [
    "Kanban diagnostic",
    `chat:    project "${input.chat.projectID}" (${displayPath(input.chat.directory)})`,
    `plugin:  project "${input.bound.projectID}" (${displayPath(input.bound.directory)})`,
    matched === "project id"
      ? `matched: project id — same project id and directory`
      : matched === "directory"
        ? `matched: directory — same canonical directory, different project id`
        : `failed:  project key and directory — chat "${chatProjectKey}" (${displayPath(input.chat.directory)}) / ` +
          `plugin "${pluginProjectKey}" (${displayPath(input.bound.directory)})`,
    `registration in ${configPath(input.chat.directory)}: ${registrationSummary(input.registration)}`,
  ].join("\n")
  return {
    chat: { projectID: input.chat.projectID, directory: displayPath(input.chat.directory) },
    plugin: { projectID: input.bound.projectID, directory: displayPath(input.bound.directory) },
    chatProjectKey,
    pluginProjectKey,
    match,
    matched,
    failed,
    registration: input.registration,
    entries: [...input.entries],
    report,
  }
}

/** `diagnose` keeps its values through the RPC boundary; these are the only fields the schema forwards. */
export function diagnosticOutput(value: Diagnostic) {
  return {
    chat: value.chat,
    plugin: value.plugin,
    chatProjectKey: value.chatProjectKey,
    pluginProjectKey: value.pluginProjectKey,
    match: value.match,
    matched: value.matched,
    failed: value.failed,
    registration: value.registration,
    entries: value.entries,
    report: value.report,
  }
}
