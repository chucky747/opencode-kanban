import { assertParent, BoardError, CHOICE_TYPES, INVERSE_LINK, parseFormula, validateField } from "../board"
import { FIELD_TYPES, ISSUE_TYPES, PRIORITIES, type Activity, type Column, type CustomFieldDef, type Link } from "../model"
import { cardFields, cleanValue, equal, fingerprint, order, stripMoveNameSnapshots, SuspectedSecret,
  type EntityKind, type SharedBoard, type SharedCard, type SharedComment } from "./projection"

type CardField = typeof cardFields[number]
type Position = Pick<SharedCard, "columnId" | "rank" | "completedAt"> & { index: number }
type CommentEdit = Pick<SharedComment, "body" | "editedAt">
type CardDeletion = { card: SharedCard; children: string[]; comments: SharedComment[]; links: Link[] }
type Tested<T> = { before: T; after: T }
type ColumnField = Exclude<keyof Column, "id">
type FieldProperty = Exclude<keyof CustomFieldDef, "id">
type Properties<T, K extends keyof T> = { [P in K]: { field: P } & Tested<T[P]> }[K]
export type Change = { entityId: string } & (
  | { kind: "card.create"; after: SharedCard }
  | ({ kind: "card.update"; updatedAt: string } & Properties<SharedCard, CardField>)
  | ({ kind: "card.custom"; field: string; updatedAt: string } & Tested<unknown>)
  | ({ kind: "card.move"; updatedAt: string } & Tested<Position>)
  | { kind: "card.delete"; before: CardDeletion }
  | { kind: "column.add"; after: Column; anchor: string | null }
  | ({ kind: "column.update" } & Properties<Column, ColumnField>)
  | ({ kind: "column.reorder" } & Tested<string[]>)
  | { kind: "column.delete"; before: Column }
  | { kind: "field.add"; after: CustomFieldDef }
  | ({ kind: "field.update" } & Properties<CustomFieldDef, FieldProperty>)
  | { kind: "field.remove"; before: { def: CustomFieldDef; values: Record<string, unknown> } }
  | { kind: "comment.add"; after: SharedComment }
  | ({ kind: "comment.edit" } & Tested<CommentEdit>)
  | { kind: "comment.delete"; before: SharedComment[] }
  | ({ kind: "comment.react"; glyph: string; person: string } & Tested<boolean>)
  | { kind: "link.add"; after: Link[] }
  | { kind: "link.remove"; before: Link[] }
  | { kind: "activity.append"; after: Activity }
)
export type PendingOp = Change & { id: string; seq: number; actor: string; createdAt: string }
export type Conflict = {
  id: string; opId: string; entity: { kind: EntityKind; id: string }; field: string;
  kept: unknown; attempted: unknown; reason: string; actor: string; createdAt: string
}

/** Remove local move-name snapshots before any queue screening or replay. */
export function stripMoveNameSnapshotsFromOp(op: PendingOp): PendingOp {
  return op.kind === "activity.append" ? { ...op, after: stripMoveNameSnapshots(op.after) } : op
}

const columnFields = ["name", "wipLimit", "done"] as const
const defFields = ["name", "type", "options", "formula"] as const
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((item) => [item.id, item]))
const sorted = <T extends { id: string }>(list: T[]) => list.slice().sort((a, b) => order(a.id, b.id))
const own = (object: Record<string, unknown>, key: string) => Object.hasOwn(object, key) ? object[key] : undefined
const keys = (...objects: Record<string, unknown>[]) => [...new Set(objects.flatMap(Object.keys))].sort(order)
const kindOf = (change: Change) => change.kind.split(".")[0] as EntityKind
const fieldOf = (change: Change) => "field" in change ? change.field : change.kind.split(".")[1]!
const positions = (board: SharedBoard, c: SharedCard): Position => ({
  columnId: c.columnId, rank: c.rank, completedAt: c.completedAt,
  index: board.cards.filter((other) => other.columnId === c.columnId).sort(comparePosition).findIndex(({ id }) => id === c.id),
})
const comparePosition = (a: SharedCard, b: SharedCard) =>
  order(a.rank || "\uffff", b.rank || "\uffff") || order(a.createdAt, b.createdAt) || order(a.id, b.id)
const samePosition = (a: Position, b: Position) => a.columnId === b.columnId && a.rank === b.rank && a.completedAt === b.completedAt
const commentEdit = ({ body, editedAt }: SharedComment): CommentEdit => ({ body, editedAt })
const deletion = (board: SharedBoard, card: SharedCard): CardDeletion => ({
  card: { ...card, updatedAt: card.createdAt }, children: board.cards.filter((c) => c.parentId === card.id).map(({ id }) => id).sort(order),
  comments: sorted(board.comments.filter((c) => c.cardId === card.id)),
  links: sorted(board.links.filter((l) => l.cardId === card.id || l.linkedId === card.id)),
})
const thread = (board: SharedBoard, id: string) => sorted(board.comments.filter((c) => c.id === id || c.parentId === id))
const fieldValues = (board: SharedBoard, id: string) => Object.fromEntries(board.cards
  .filter((c) => Object.hasOwn(c.customFields, id)).map((c) => [c.id, c.customFields[id]]))
const pairs = (links: Link[]) => [...new Set(links.map((l) => l.pair))].sort(order)
const previous = (list: string[], id: string) => list[list.indexOf(id) - 1] ?? null
function place<T extends { id: string }>(list: T[], entry: T, anchor: string | null) {
  const at = anchor === null ? 0 : list.findIndex((item) => item.id === anchor) + 1
  list.splice(at, 0, entry)
}

/** Diff only filtered shared data. Inputs are immutable publication snapshots. */
export function diffBoards(before: SharedBoard, after: SharedBoard): Change[] {
  const ops: Change[] = []
  const columns = byId(before.columns), nextColumns = byId(after.columns)
  const columnOrder = before.columns.map(({ id }) => id)
  const ids = after.columns.map(({ id }) => id)
  for (const column of after.columns) {
    const entityId = column.id, old = columns.get(entityId)
    const anchor = previous(ids, entityId)
    if (old) {
      for (const field of columnFields) if (!equal(old[field], column[field])) {
        ops.push({ kind: "column.update", entityId, field, before: old[field], after: column[field] } as Change)
      }
    } else {
      ops.push({ kind: "column.add", entityId, anchor, after: column })
      columnOrder.splice(anchor === null ? 0 : columnOrder.indexOf(anchor) + 1, 0, entityId)
    }
  }
  const defs = byId(before.customFieldDefs), nextDefs = byId(after.customFieldDefs)
  for (const def of sorted(after.customFieldDefs)) {
    const entityId = def.id, old = defs.get(entityId)
    if (!old) ops.push({ kind: "field.add", entityId, after: def })
    else for (const field of defFields) if (!equal(old[field], def[field])) {
      ops.push({ kind: "field.update", entityId, field, before: old[field], after: def[field] } as Change)
    }
  }
  const cards = byId(before.cards), nextCards = byId(after.cards)
  const addCards = (card: SharedCard) => {
    if (cards.has(card.id)) return
    cards.set(card.id, card)
    const parent = card.parentId && nextCards.get(card.parentId)
    if (parent) addCards(parent)
    ops.push({ kind: "card.create", entityId: card.id, after: card })
  }
  for (const c of sorted(after.cards)) addCards(c)
  const parents: Extract<Change, { kind: "card.update"; field: "parentId" }>[] = []
  for (const c of sorted(after.cards)) {
    const entityId = c.id, old = cards.get(entityId)!
    const from = positions(before, old), to = positions(after, c)
    if (!samePosition(from, to)) ops.push({ kind: "card.move", entityId, before: from, after: to, updatedAt: c.updatedAt })
    for (const field of cardFields) if (!equal(old[field], c[field])) {
      // A card delete owns the dependent unlink; don't clear it early and defeat its precondition.
      if (field === "parentId" && old.parentId && !nextCards.has(old.parentId) && !c.parentId) continue
      const op = { kind: "card.update", entityId, field, before: old[field], after: c[field], updatedAt: c.updatedAt } as Extract<Change, { kind: "card.update" }>
      if (op.field === "parentId") parents.push(op)
      else ops.push(op)
    }
    for (const field of keys(old.customFields, c.customFields)) {
      if (!nextDefs.has(field)) continue
      const a = own(old.customFields, field), b = own(c.customFields, field)
      if (!equal(a, b)) ops.push({ kind: "card.custom", entityId, field, before: a, after: b, updatedAt: c.updatedAt })
    }
  }
  const depth = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0
    seen.add(id)
    const parent = nextCards.get(id)?.parentId
    return parent ? 1 + depth(parent, seen) : 0
  }
  ops.push(...parents.sort((a, b) => depth(a.entityId) - depth(b.entityId)))
  const comments = byId(before.comments), nextComments = byId(after.comments)
  for (const c of sorted(after.comments).sort((a, b) => Number(!!a.parentId) - Number(!!b.parentId))) {
    const entityId = c.id, old = comments.get(entityId)
    if (!old) {
      ops.push({ kind: "comment.add", entityId, after: c })
      continue
    }
    if (!equal(commentEdit(old), commentEdit(c))) ops.push({
      kind: "comment.edit", entityId, before: commentEdit(old), after: commentEdit(c),
    })
    for (const glyph of keys(old.reactions, c.reactions)) {
      const a = old.reactions[glyph] ?? [], b = c.reactions[glyph] ?? []
      for (const person of [...new Set([...a, ...b])].sort(order)) {
        if (a.includes(person) !== b.includes(person)) ops.push({
          kind: "comment.react", entityId, glyph, person, before: a.includes(person), after: b.includes(person),
        })
      }
    }
  }
  for (const c of sorted(before.comments)) if (nextCards.has(c.cardId) && !nextComments.has(c.id) &&
      (!c.parentId || nextComments.has(c.parentId))) {
    ops.push({ kind: "comment.delete", entityId: c.id, before: thread(before, c.id) })
  }
  for (const entityId of pairs(after.links)) if (!before.links.some((l) => l.pair === entityId)) {
    ops.push({ kind: "link.add", entityId, after: sorted(after.links.filter((l) => l.pair === entityId)) })
  }
  for (const entityId of pairs(before.links)) if (!after.links.some((l) => l.pair === entityId)) {
    const links = before.links.filter((l) => l.pair === entityId)
    if (links.every((l) => nextCards.has(l.cardId) && nextCards.has(l.linkedId))) {
      ops.push({ kind: "link.remove", entityId, before: sorted(links) })
    }
  }
  // Evaluate cascade preconditions against the state after earlier deletions in this batch.
  const deleting = structuredClone(before)
  for (const c of sorted(before.cards)) if (!nextCards.has(c.id)) {
    ops.push({ kind: "card.delete", entityId: c.id, before: deletion(deleting, deleting.cards.find(({ id }) => id === c.id)!) })
    dropCard(deleting, c.id)
  }
  for (const column of before.columns) if (!nextColumns.has(column.id)) {
    ops.push({ kind: "column.delete", entityId: column.id, before: column })
  }
  const survivingOrder = columnOrder.filter((id) => nextColumns.has(id))
  if (!equal(survivingOrder, ids)) {
    ops.push({ kind: "column.reorder", entityId: "column-order", before: survivingOrder, after: ids })
  }
  for (const def of sorted(before.customFieldDefs)) if (!nextDefs.has(def.id)) {
    ops.push({ kind: "field.remove", entityId: def.id, before: { def, values: fieldValues(deleting, def.id) } })
  }
  const activityIds = byId(before.activity)
  for (const a of sorted(after.activity)) if (!activityIds.has(a.id)) {
    ops.push({ kind: "activity.append", entityId: a.id, after: a })
  }
  return structuredClone(ops)
}

function dropCard(b: SharedBoard, id: string) {
  b.cards = b.cards.filter((c) => c.id !== id)
  for (const c of b.cards) if (c.parentId === id) c.parentId = null
  b.comments = b.comments.filter((c) => c.cardId !== id)
  b.links = b.links.filter((l) => l.cardId !== id && l.linkedId !== id)
  b.activity = b.activity.filter((a) => a.cardId !== id)
}

export function safeConflict(conflict: Conflict, checkout?: string): Conflict {
  const value = (v: unknown) => {
    try { return cleanValue(v, checkout) ?? null } catch { return "[redacted sensitive value]" }
  }
  const safeLabel = (s: string) => String(value(s))
  return {
    id: safeLabel(conflict.id), opId: safeLabel(conflict.opId),
    entity: { kind: conflict.entity.kind, id: safeLabel(conflict.entity.id) },
    field: safeLabel(conflict.field), kept: value(conflict.kept), attempted: value(conflict.attempted),
    reason: safeLabel(conflict.reason), actor: safeLabel(conflict.actor), createdAt: safeLabel(conflict.createdAt),
  }
}

class Rejected extends Error {
  constructor(readonly reason: string, readonly kept: unknown) { super(reason) }
}
const fail = (reason: string, kept?: unknown): never => { throw new Rejected(reason, kept) }
const check = (current: unknown, before: unknown, reapply: boolean) => {
  if (!reapply && !equal(current, before)) fail("Changed since this edit was made.", current)
}
const requireEntity = <T>(entry: T | undefined, reason = "This item was deleted."): T => entry ?? fail(reason)
const hasCard = (b: SharedBoard, id: string) => b.cards.some((c) => c.id === id)
const hasColumn = (b: SharedBoard, id: string) => b.columns.some((c) => c.id === id)
const nonblank = (value: unknown) => typeof value === "string" && !!value.trim()
function validateCardField(b: SharedBoard, id: string, field: CardField, value: unknown) {
  switch (field) {
    case "parentId":
      if (value === null) return
      if (typeof value !== "string") break
      // The hierarchy guard reads only the shared card IDs and parent IDs.
      try { assertParent(b as Parameters<typeof assertParent>[0], id, value) } catch (error) {
        if (error instanceof BoardError) fail(error.message)
        throw error
      }
      return
    case "title": if (nonblank(value)) return; break
    case "priority": if (PRIORITIES.includes(value as SharedCard["priority"])) return; break
    case "issueType": if (ISSUE_TYPES.includes(value as SharedCard["issueType"])) return; break
    case "estimateMinutes": case "remainingMinutes": if (value === null) return
    // fall through
    case "spentMinutes": if (typeof value === "number" && Number.isFinite(value) && value >= 0) return; break
    case "startDate": case "dueDate": if (value === null) return
    // fall through
    case "assignee": case "description": case "createdAt": if (typeof value === "string") return
  }
  fail("Invalid card field.")
}
function validateCustom(b: SharedBoard, id: string, value: unknown) {
  const def = requireEntity(b.customFieldDefs.find((d) => d.id === id), "This custom field was removed.")
  if (validateField(def, value)) fail("Invalid custom field value.")
}
function validateDef(b: SharedBoard, def: CustomFieldDef) {
  if (!nonblank(def.name) || !FIELD_TYPES.includes(def.type) ||
      def.options !== undefined && (!Array.isArray(def.options) || def.options.some((o) => !nonblank(o))) ||
      CHOICE_TYPES.includes(def.type) && !def.options?.length ||
      def.formula !== undefined && (typeof def.formula !== "string" || !parseFormula(def.formula)) ||
      b.customFieldDefs.some((d) => d.id !== def.id && d.name.toLowerCase() === def.name.toLowerCase())) {
    fail("Invalid or duplicate custom field definition.")
  }
}
function validateColumn(col: Column) {
  if (!nonblank(col.name) || typeof col.done !== "boolean" ||
      col.wipLimit !== null && (!Number.isSafeInteger(col.wipLimit) || col.wipLimit < 1)) fail("Invalid column.")
}
function validatePosition(b: SharedBoard, p: Omit<Position, "index">) {
  if (!hasColumn(b, p.columnId)) fail("The destination column was removed.")
  if (typeof p.rank !== "string" || !/^(?:[a-z0-9]*[1-9a-z])?$/.test(p.rank) ||
      p.completedAt !== null && typeof p.completedAt !== "string") fail("Invalid card position.")
}

function applyOne(b: SharedBoard, op: Change, reapply: boolean) {
  const id = op.entityId
  const card = b.cards.find((c) => c.id === id)
  const column = b.columns.find((c) => c.id === id)
  const def = b.customFieldDefs.find((d) => d.id === id)
  const comment = b.comments.find((c) => c.id === id)
  switch (op.kind) {
    case "card.create":
      if (op.after.id !== id) fail("Invalid card identity.")
      if (card) { if (equal(card, op.after)) return; fail("A card already has this ID.", card) }
      for (const field of cardFields) validateCardField(b, id, field, op.after[field])
      validatePosition(b, op.after)
      for (const [key, value] of Object.entries(op.after.customFields)) validateCustom(b, key, value)
      b.cards.push(op.after)
      return
    case "card.update": {
      const c = requireEntity(card)
      if (!(cardFields as readonly string[]).includes(op.field)) fail("Unknown card field.")
      if (equal(c[op.field], op.after)) return
      check(c[op.field], op.before, reapply)
      validateCardField(b, id, op.field, op.after)
      Object.assign(c, { [op.field]: op.after, updatedAt: op.updatedAt })
      return
    }
    case "card.custom": {
      const c = requireEntity(card)
      const value = own(c.customFields, op.field)
      if (equal(value, op.after)) return
      check(value, op.before, reapply)
      validateCustom(b, op.field, op.after)
      if (op.after === undefined) delete c.customFields[op.field]
      else Object.defineProperty(c.customFields, op.field, { value: op.after, writable: true, enumerable: true, configurable: true })
      c.updatedAt = op.updatedAt
      return
    }
    case "card.move": {
      const c = requireEntity(card), at = positions(b, c)
      if (samePosition(at, op.after)) return
      if (!reapply && !samePosition(at, op.before)) fail("This card has already moved.", at)
      validatePosition(b, op.after)
      const { index: _index, ...position } = op.after
      Object.assign(c, { columnId: position.columnId, rank: position.rank, completedAt: position.completedAt, updatedAt: op.updatedAt })
      return
    }
    case "card.delete":
      if (!card) return
      check(deletion(b, card), op.before, reapply)
      dropCard(b, id)
      return
    case "column.add":
      if (op.after.id !== id) fail("Invalid column identity.")
      if (column) { if (equal(column, op.after)) return; fail("A column already has this ID.", column) }
      if (op.anchor !== null && !hasColumn(b, op.anchor)) fail("The ordering anchor was removed.")
      validateColumn(op.after)
      place(b.columns, op.after, op.anchor)
      return
    case "column.update": {
      const c = requireEntity(column)
      if (!columnFields.includes(op.field)) fail("Unknown column field.")
      if (equal(c[op.field], op.after)) return
      check(c[op.field], op.before, reapply)
      validateColumn({ ...c, [op.field]: op.after })
      Object.assign(c, { [op.field]: op.after })
      return
    }
    case "column.reorder": {
      const columns = byId(b.columns), current = [...columns.keys()]
      if (equal(current, op.after)) return
      check(current, op.before, false)
      if (op.after.length !== current.length || new Set(op.after).size !== current.length ||
          op.after.some((columnId) => !columns.has(columnId))) fail("Invalid column order.", current)
      b.columns = op.after.map((columnId) => columns.get(columnId)!)
      return
    }
    case "column.delete":
      if (!column) return
      check(column, op.before, reapply)
      if (b.columns.length < 2 || b.cards.some((c) => c.columnId === id)) fail("The column still contains cards or is the last column.", column)
      b.columns = b.columns.filter((c) => c.id !== id)
      return
    case "field.add":
      if (op.after.id !== id) fail("Invalid field identity.")
      if (def) { if (equal(def, op.after)) return; fail("A field already has this ID.", def) }
      validateDef(b, op.after)
      b.customFieldDefs.push(op.after)
      return
    case "field.update": {
      const d = requireEntity(def)
      if (!defFields.includes(op.field)) fail("Unknown definition field.")
      if (equal(d[op.field], op.after)) return
      check(d[op.field], op.before, reapply)
      const next = { ...d, [op.field]: op.after }
      validateDef(b, next)
      if (b.cards.some((c) => validateField(next, own(c.customFields, id)))) fail("This would invalidate a card's field value.", d)
      if (op.after === undefined) delete d[op.field as "formula" | "options"]
      else Object.assign(d, { [op.field]: op.after })
      return
    }
    case "field.remove":
      if (!def) return
      check({ def, values: fieldValues(b, id) }, op.before, reapply)
      b.customFieldDefs = b.customFieldDefs.filter((d) => d.id !== id)
      for (const c of b.cards) delete c.customFields[id]
      return
    case "comment.add": {
      if (op.after.id !== id) fail("Invalid comment identity.")
      if (comment) { if (equal(comment, op.after)) return; fail("A comment already has this ID.", comment) }
      if (!hasCard(b, op.after.cardId)) fail("The card was deleted.")
      if (!nonblank(op.after.body)) fail("A comment needs a body.")
      if (op.after.parentId && !b.comments.some((c) => c.id === op.after.parentId && c.cardId === op.after.cardId && !c.parentId)) {
        fail("The parent comment was deleted or is invalid.")
      }
      b.comments.push(op.after)
      return
    }
    case "comment.edit": {
      const c = requireEntity(comment)
      if (!nonblank(op.after.body)) fail("A comment needs a body.")
      if (c.body === op.after.body) return
      check(c.body, op.before.body, reapply)
      Object.assign(c, { body: op.after.body, editedAt: op.after.editedAt })
      return
    }
    case "comment.delete":
      if (!comment) return
      check(thread(b, id), op.before, reapply)
      b.comments = b.comments.filter((c) => c.id !== id && c.parentId !== id)
      return
    case "comment.react": {
      const c = requireEntity(comment)
      const people = new Set((own(c.reactions, op.glyph) as string[] | undefined) ?? [])
      if (people.has(op.person) === op.after) return
      check(people.has(op.person), op.before, reapply)
      if (op.after) people.add(op.person)
      else people.delete(op.person)
      if (people.size) Object.defineProperty(c.reactions, op.glyph, {
        value: [...people].sort(order), enumerable: true, configurable: true, writable: true,
      })
      else delete c.reactions[op.glyph]
      return
    }
    case "link.add": {
      const old = sorted(b.links.filter((l) => l.pair === id))
      if (old.length) { if (equal(old, op.after)) return; fail("A link already has this ID.", old) }
      const [a, z] = op.after
      if (op.after.length !== 2 || !a || !z || a.id === z.id || a.pair !== id || z.pair !== id ||
          a.cardId === a.linkedId || !hasCard(b, a.cardId) || !hasCard(b, a.linkedId) ||
          a.cardId !== z.linkedId || a.linkedId !== z.cardId || !Object.hasOwn(INVERSE_LINK, a.type) ||
          INVERSE_LINK[a.type] !== z.type || b.links.some((l) => l.id === a.id || l.id === z.id)) fail("The link endpoints or pair are invalid.")
      if (b.links.some((l) => l.cardId === a.cardId && l.linkedId === a.linkedId && l.type === a.type)) {
        fail("These cards already have this link.", b.links.filter((l) => l.cardId === a.cardId && l.linkedId === a.linkedId))
      }
      b.links.push(...op.after)
      return
    }
    case "link.remove": {
      const old = sorted(b.links.filter((l) => l.pair === id))
      if (!old.length) return
      check(old, op.before, reapply)
      b.links = b.links.filter((l) => l.pair !== id)
      return
    }
    case "activity.append":
      if (op.after.id !== id || op.after.type === "session_started") fail("Invalid shared activity.")
      if (b.activity.some((a) => a.id === id)) return
      // Activity is history, not an instruction. Drop orphaned audit entries.
      if (hasCard(b, op.after.cardId) && (op.after.type !== "commented" ||
          b.comments.some((c) => c.id === op.after.payload.comment)) &&
          (op.after.type !== "moved" || b.cards.find((c) => c.id === op.after.cardId)?.columnId === op.after.payload.to)) b.activity.push(op.after)
      return
    default: fail("Unknown shared operation.")
  }
}

const sortBoard = (b: SharedBoard) => {
  b.cards.sort((a, c) => order(a.id, c.id))
  b.comments.sort((a, c) => order(a.id, c.id))
  b.customFieldDefs.sort((a, c) => order(a.id, c.id))
  b.links.sort((a, c) => order(a.id, c.id))
  b.activity.sort((a, c) => order(a.id, c.id))
  return b
}

/** `seen` is the checkpoint's exact set (including conflicts), not a clock or a max sequence guess. */
export function applyOps(board: SharedBoard, ops: readonly PendingOp[], seen: Iterable<string> = [], reapply = false) {
  const next = structuredClone(board)
  const visited = new Set(seen)
  const applied: string[] = [], conflicts: Conflict[] = []
  for (const input of ops) {
    if (visited.has(input.id)) continue
    visited.add(input.id)
    const op = stripMoveNameSnapshotsFromOp(structuredClone(input))
    try {
      try {
        if (!equal(op, cleanValue(op))) fail("This operation includes local-only data.")
      } catch (error) {
        if (error instanceof SuspectedSecret) fail("This operation contains a suspected secret.")
        throw error
      }
      applyOne(next, op, reapply)
      applied.push(op.id)
    } catch (error) {
      if (!(error instanceof Rejected)) throw error
      const attempted = "after" in op ? op.after : { delete: "before" in op ? op.before : null }
      const kept = error.kept ?? (op.kind === "card.move" && next.cards.find((c) => c.id === op.entityId)
        ? positions(next, next.cards.find((c) => c.id === op.entityId)!) : null)
      conflicts.push(safeConflict({
        id: `conflict:${op.id}`, opId: op.id, entity: { kind: kindOf(op), id: op.entityId }, field: fieldOf(op),
        kept, attempted, reason: error.reason, actor: op.actor, createdAt: op.createdAt,
      }))
    }
  }
  return { board: sortBoard(next), applied, conflicts }
}

/** Local-only recovery keeps an allowlisted operation for re-validation, not an arbitrary merge patch. */
export function reapplyChange(board: SharedBoard, op: PendingOp) {
  return applyOps(board, [op], [], true)
}

export const changeEntityToken = (op: Change) => `${kindOf(op)}:${fingerprint(op.entityId)}`

export function operationActor(name: string, checkout?: string) {
  try { return cleanValue(name, checkout) as string }
  catch (error) { if (!(error instanceof SuspectedSecret)) throw error; return "[redacted actor]" }
}
