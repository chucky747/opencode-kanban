// Host project rows for the diagnostic. The host's `project` table has no unique worktree key, so it can hold two or
// more rows for one canonical directory; this module names that plainly from the rows the host exposes. Pure and
// Node-free, because the Desktop GUI bundle appends it to the server report.
export type ProjectRow = {
  id?: unknown
  canonical?: unknown
  worktree?: unknown
  time?: { created?: unknown; updated?: unknown; active?: unknown }
}

export type RowView = {
  id: string
  canonical: string
  created: string | null
  updated: string | null
  active: string | null
}

export type ProjectRowsReport = { rows: RowView[]; duplicate: boolean; text: string }

function display(value: unknown) {
  return typeof value === "string" ? value.replace(/\\/g, "/").replace(/\/+$/, "") : ""
}

/** Windows drive and UNC paths compare case-insensitively; POSIX paths exactly. */
export function pathKey(value: unknown) {
  const path = display(value)
  return /^(?:[a-z]:|\/\/)/i.test(path) ? path.toLowerCase() : path
}

function stamp(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? new Date(value).toISOString() : null
}

/**
 * The project rows for one directory, and whether they carry more than one id. Nothing here decides access: the
 * caller has already verified the chat. This only explains the host's rows.
 */
export function analyzeProjectRows(input: unknown, directory: string, chatProjectID?: string, pluginProjectID?: string): ProjectRowsReport {
  const wanted = pathKey(directory)
  const listed = Array.isArray(input) ? input as ProjectRow[] : []
  const rows = listed
    .filter((row) => row && typeof row === "object" && pathKey(row.canonical) === wanted)
    .map((row) => ({
      id: typeof row.id === "string" ? row.id : "",
      canonical: display(row.canonical),
      created: stamp(row.time?.created),
      updated: stamp(row.time?.updated),
      active: stamp(row.time?.active),
    }))
    .filter((row) => row.id !== "")
    .sort((left, right) => (left.created ?? "").localeCompare(right.created ?? "") || left.id.localeCompare(right.id))
  const ids = [...new Set(rows.map((row) => row.id))]
  const duplicate = ids.length > 1
  const lines = rows.length
    ? [
        `project rows for ${display(directory)}: ${rows.length} (${ids.length} distinct id${ids.length === 1 ? "" : "s"})`,
        ...rows.map((row) => `  - ${row.id} created ${row.created ?? "unknown"}${row.active ? ` · active ${row.active}` : ""}`),
      ]
    : [`project rows for ${display(directory)}: none returned by the host`]
  if (duplicate) {
    lines.push(
      `duplicate: the host holds ${rows.length} project rows for one canonical directory with different ids.`,
      `Its project table has no unique worktree key, so a reload or re-initialisation can create another id for the ` +
        `same directory (existing chats keep the older id); the creation times above show the separate ` +
        `initialisations.`,
      `This is a host identity problem: every listed row has one identical canonical directory, so it is not a ` +
        `worktree, a moved repository, or a recoverable path difference.`,
    )
    if (chatProjectID && pluginProjectID && chatProjectID !== pluginProjectID) {
      lines.push(`the chat's id is ${chatProjectID}; the instance's id is ${pluginProjectID}; both are listed.`)
    }
  } else if (rows.length === 1) {
    lines.push(
      pluginProjectID && rows[0]!.id !== pluginProjectID
        ? `the host lists one row (${rows[0]!.id}); the instance reports ${pluginProjectID}.`
        : `the host lists one project row for this directory.`,
    )
  }
  return { rows, duplicate, text: lines.join("\n") }
}
