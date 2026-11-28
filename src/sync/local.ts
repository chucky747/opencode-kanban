import type { Board } from "../model"
import { cleanValue, comment, equal, fingerprint, projectBoard, type EntityKind, type Quarantine, type SharedBoard } from "./projection"

const tokens = (blocked: Quarantine[]) => new Set(blocked.map((q) => `${q.entity}:${q.id}`))
type Lists = "cards" | "columns" | "customFieldDefs" | "comments" | "links" | "activity"
const lists = {
  cards: "card", columns: "column", customFieldDefs: "field", comments: "comment", links: "link", activity: "activity",
} as const
const listKeys = Object.keys(lists) as Lists[]
const token = (kind: EntityKind, id: string) => `${kind}:${fingerprint(id)}`

/** Keep the most recent publishable version of a quarantined entity for the next diff.
 * In particular, introducing a secret is not a deletion of a previously shared card. */
export function carryBlocked(safe: SharedBoard, prior: SharedBoard, blocked: Quarantine[]): SharedBoard {
  if (!blocked.length) return safe
  const held = tokens(blocked)
  const next = structuredClone(safe)
  for (const key of listKeys) {
    const entries: { id: string }[] = next[key]
    for (const [index, entry] of prior[key].entries()) {
      if (held.has(token(lists[key], entry.id))) entries.splice(index, 0, entry)
    }
  }
  return next
}

function originalValue(local: unknown, shared: unknown, checkout?: string): unknown {
  try {
    if (equal(cleanValue(local, checkout), shared)) return local
  } catch { /* quarantined data is retained separately, never merged into a changed shared value */ }
  if (local && shared && typeof local === "object" && typeof shared === "object" &&
      !Array.isArray(local) && !Array.isArray(shared)) {
    return Object.fromEntries(Object.entries(shared).map(([key, val]) => [
      key, originalValue(Object.hasOwn(local, key) ? (local as Record<string, unknown>)[key] : undefined, val, checkout),
    ]))
  }
  return shared
}

const restore = <T extends { id: string }>(shared: T[], local: { id: string }[], checkout?: string) => {
  const index = new Map(local.map((entry) => [entry.id, entry]))
  return shared.map((entry) => originalValue(index.get(entry.id), entry, checkout) as T)
}
const retainOrder = <T extends { id: string }>(next: T[], previous: { id: string }[]) => {
  const index = new Map(previous.map((entry, i) => [entry.id, i]))
  return next.sort((a, b) => (index.get(a.id) ?? Infinity) - (index.get(b.id) ?? Infinity))
}

/** Overlay matching local originals and exact-session attribution, never accept them from a peer. */
export function localBoard(shared: SharedBoard, local: Board, checkout?: string): Board {
  const cards = new Map(local.cards.map((c) => [c.id, c]))
  const comments = new Map(local.comments.map((c) => [c.id, c]))
  const sharedCards = new Set(shared.cards.map((c) => c.id))
  const sharedComments = new Map(projectBoard(local, checkout).board.comments.map((c) => [c.id, c]))
  const incomingComments = new Map(shared.comments.map((c) => [c.id, c]))
  return {
    version: shared.version,
    columns: restore(shared.columns, local.columns, checkout),
    customFieldDefs: retainOrder(restore(shared.customFieldDefs, local.customFieldDefs, checkout), local.customFieldDefs),
    links: retainOrder(restore(shared.links, local.links, checkout), local.links),
    cards: retainOrder(restore(shared.cards, local.cards, checkout), local.cards).map((c) => ({ ...c, sessions: cards.get(c.id)?.sessions ?? [] })),
    comments: retainOrder(restore(shared.comments, local.comments, checkout), local.comments).map((c) => {
      const previous = comments.get(c.id), projected = sharedComments.get(c.id)
      // Strip any raw sessionID restored by the generic field-preserving helper.
      const { sessionID: _untrusted, ...clean } = c as Board["comments"][number]
      const incoming = comment(incomingComments.get(c.id)!)
      const identity = ({ reactions: _reactions, ...rest }: typeof incoming) => rest
      return previous?.sessionID && projected && equal(identity(projected), identity(incoming))
        ? { ...clean, sessionID: previous.sessionID }
        : clean
    }),
    activity: retainOrder([...restore(shared.activity, local.activity, checkout),
      ...local.activity.filter((a) => a.type === "session_started" && sharedCards.has(a.cardId))], local.activity),
    notifications: local.notifications.filter((n) => sharedCards.has(n.cardId)),
  }
}

/** If reconciliation would replace a screened board, keep the exact original locally. */
export function privateBackup(board: Board, checkout?: string) {
  const { quarantined, rewrittenTexts } = projectBoard(board, checkout)
  return quarantined.length || rewrittenTexts ? { doc: JSON.stringify(board), quarantined, rewrittenTexts } : undefined
}
