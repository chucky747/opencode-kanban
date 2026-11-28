import { decodeBoard } from "./model"

type StoredSnapshot = { doc: string; version: number; legacyImported?: boolean }
export type BoardSnapshot = { projectID: string } & (StoredSnapshot | { doc: null })
type MigrationClient = {
  read(input: { sessionID: string }): Promise<BoardSnapshot>
  upload(input: { sessionID: string; doc: string }): Promise<StoredSnapshot & { uploaded: boolean }>
  importLegacy(input: { sessionID: string; doc: string }): Promise<{ doc: string; version: number; imported: number }>
}

/** The renderer's only legacy access. The server serializes uploads, merges and edits. */
export async function openMigratedBoard(
  client: MigrationClient, sessionID: string, readLegacy: () => Promise<string>,
  signal?: AbortSignal, initial?: BoardSnapshot,
): Promise<BoardSnapshot> {
  const current = initial ?? await client.read({ sessionID })
  if (current.doc !== null && current.legacyImported) return current
  signal?.throwIfAborted()
  const doc = await readLegacy()
  signal?.throwIfAborted()
  const decoded = decodeBoard(doc)
  if (decoded.error) throw new Error(`The old board could not be migrated: ${decoded.error}`)
  if (!decoded.board.cards.length) return current
  if (current.doc === null) {
    const { uploaded: _, ...saved } = await client.upload({ sessionID, doc })
    // An agent may have created a board while the panel was reading the old store.
    if (saved.legacyImported) return { projectID: current.projectID, ...saved }
  }
  signal?.throwIfAborted()
  try {
    const merged = await client.importLegacy({ sessionID, doc })
    return { projectID: current.projectID, doc: merged.doc, version: merged.version, legacyImported: true }
  } catch (error) {
    signal?.throwIfAborted()
    const latest = await client.read({ sessionID })
    if (latest.doc !== null && latest.legacyImported) return latest
    throw error
  }
}
