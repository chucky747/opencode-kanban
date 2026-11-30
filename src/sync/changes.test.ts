import { describe, expect, test } from "bun:test"
import { addComment, addFieldDef, addLink, assertParent, createCard, deleteCard, deleteColumn, editComment,
  moveCard, moveColumn, removeFieldDef, toggleReaction, updateCard, type Env } from "../board"
import { emptyBoard, type Board } from "../model"
import { applyOps, diffBoards, reapplyChange, type PendingOp } from "./changes"
import { encodeRemote, validateRemote } from "./github"
import { projectBoard } from "./projection"

const env = (actor: string, now: string): Env => {
  let next = 0
  return { actor, now: () => now, id: () => `${actor}-${next++}` }
}
const fast = () => env("Fast", "2099-01-01T00:00:00.000Z")
const slow = () => env("Slow", "2001-01-01T00:00:00.000Z")
const shared = (board: Board) => projectBoard(board).board
function pending(before: Board, after: Board, actor = fast()): PendingOp[] {
  return diffBoards(shared(before), shared(after)).map((op, i) =>
    ({ ...op, id: `${actor.actor}:${i + 1}`, seq: i + 1, actor: actor.actor, createdAt: actor.now() }))
}
function fixture() {
  const seed = env("Seed", "2026-11-27T00:00:00.000Z")
  const first = createCard(emptyBoard(), { title: "First" }, seed)
  const second = createCard(first.board, { title: "Second" }, seed)
  const third = createCard(second.board, { title: "Third" }, seed)
  return { board: third.board, a: first.card.id, b: second.card.id, c: third.card.id }
}

describe("typed sync changes", () => {
  test("merges interleaved, off-clock fields and distinct creations on both replicas", () => {
    const { board, a } = fixture(), alice = fast(), bob = slow()
    const left = createCard(updateCard(board, a, { title: "Fast title" }, alice), { title: "Fast card" }, alice).board
    const right = createCard(updateCard(board, a, { description: "Slow notes", spentMinutes: 4 }, bob), { title: "Slow card" }, bob).board
    const aOps = pending(board, left, alice), bOps = pending(board, right, bob)
    const accepted = applyOps(shared(board), [...bOps, ...aOps])
    const pulled = applyOps(applyOps(shared(board), bOps).board, [...bOps, ...aOps], bOps.map((o) => o.id))
    expect(accepted.conflicts).toEqual([])
    expect(projectBoard(pulled.board).fingerprint).toEqual(projectBoard(accepted.board).fingerprint)
    expect(accepted.board.cards.find((c) => c.id === a)).toMatchObject({ title: "Fast title", description: "Slow notes", spentMinutes: 4 })
    expect(accepted.board.cards).toHaveLength(5)
  })

  test("strips round-one move names on queue replay, export, and remote validation", () => {
    const { board, a } = fixture()
    const queue = pending(board, moveCard(board, a, "review", undefined, fast()), fast())
    const moveOp = queue.find((op) => op.kind === "activity.append" && op.after.type === "moved")
    expect(moveOp).toBeDefined()
    if (!moveOp || moveOp.kind !== "activity.append") throw new Error("Move activity operation is missing.")
    moveOp.after = {
      ...moveOp.after,
      payload: { ...moveOp.after.payload, fromName: "Todo", toName: "Review" },
    }

    const replayed = applyOps(shared(board), queue)
    expect(replayed.conflicts).toEqual([])
    const replayedMove = replayed.board.activity.find((entry) => entry.id === moveOp.after.id)!
    expect(replayedMove.payload).toEqual({ from: "todo", to: "review" })

    const withRoundOneNames = {
      ...replayed.board,
      activity: replayed.board.activity.map((entry) => entry.id === replayedMove.id
        ? { ...entry, payload: { ...entry.payload, fromName: "Todo", toName: "Review" } }
        : entry),
    }
    const text = encodeRemote("board-proof", withRoundOneNames, {}, [])
    const exported = JSON.parse(text) as {
      board: { activity: { id: string; type: string; payload: Record<string, unknown> }[] }
    }
    const exportedMove = exported.board.activity.find((entry) => entry.id === replayedMove.id)!
    expect(exportedMove.payload).toEqual({ from: "todo", to: "review" })

    const legacy = JSON.parse(text) as typeof exported
    const legacyMove = legacy.board.activity.find((entry) => entry.id === replayedMove.id)!
    legacyMove.payload = { ...legacyMove.payload, fromName: "Todo", toName: "Review" }
    const validated = validateRemote(JSON.stringify(legacy), { boardId: "board-proof" })
    expect(validated).toHaveProperty("value")
    if ("error" in validated) throw new Error(validated.error)
    expect(validated.value.board.activity.find((entry) => entry.id === replayedMove.id)?.payload)
      .toEqual({ from: "todo", to: "review" })
  })

  test("same-field keeps first accepted, records both values, and never replays a confirmed conflict", () => {
    const { board, a } = fixture()
    const first = pending(board, updateCard(board, a, { title: "Won" }, fast()), fast())
    const second = pending(board, updateCard(board, a, { title: "Alternate" }, slow()), slow())
    const result = applyOps(shared(board), [...first, ...second, ...second])
    expect(result.board.cards.find((c) => c.id === a)?.title).toBe("Won")
    expect(result.conflicts).toEqual([{
      id: "conflict:Slow:1", opId: "Slow:1", entity: { kind: "card", id: a }, field: "title",
      kept: "Won", attempted: "Alternate", reason: "Changed since this edit was made.", actor: "Slow", createdAt: slow().now(),
    }])
    const replay = applyOps(result.board, second, [...result.applied, ...result.conflicts.map((c) => c.opId)])
    expect(replay).toEqual({ board: result.board, applied: [], conflicts: [] })
    expect(reapplyChange(result.board, second[0]!).board.cards.find((c) => c.id === a)?.title).toBe("Alternate")
  })

  test("move carries column, index, rank and completion as one guard; concurrent distinct reorders coexist", () => {
    const { board, a, b, c } = fixture()
    const first = pending(board, moveCard(board, a, "done", 0, fast()), fast())
    const second = pending(board, moveCard(board, a, "in_progress", 0, slow()), slow())
    const winner = applyOps(shared(board), [...first, ...second])
    expect(winner.board.cards.find((c) => c.id === a)).toMatchObject({ columnId: "done", completedAt: fast().now() })
    expect(winner.conflicts).toHaveLength(1)
    expect(winner.conflicts[0]).toMatchObject({
      field: "move", kept: { columnId: "done", index: 0, completedAt: fast().now() },
      attempted: { columnId: "in_progress", index: 0, completedAt: null },
    })
    const distinct = applyOps(shared(board), [
      ...pending(board, moveCard(board, c, "todo", 0, fast()), fast()),
      ...pending(board, moveCard(board, b, "todo", 0, slow()), slow()),
    ])
    expect(distinct.conflicts).toEqual([])
    expect(distinct.board.cards.find((card) => card.id === c)?.rank).toBe(distinct.board.cards.find((card) => card.id === b)?.rank)
    const reordered = applyOps(shared(board), pending(board, moveColumn(board, "done", 1)))
    expect(reordered.board.columns.map(({ id }) => id)).toEqual(["todo", "done", "in_progress", "review"])
  })

  test("competing column reorders are atomic, identical reorders are no-ops, and recovery checks the full order", () => {
    const board = emptyBoard()
    board.columns = ["A", "B", "C", "D"].map((id) => ({ id, name: id, wipLimit: null, done: false }))
    const first = pending(board, moveColumn(board, "B", 2), fast())
    const second = pending(board, moveColumn(board, "B", 3), slow())
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ kind: "column.reorder", before: ["A", "B", "C", "D"], after: ["A", "C", "B", "D"] })
    const won = applyOps(shared(board), [...first, ...second])
    expect(won.board.columns.map(({ id }) => id)).toEqual(["A", "C", "B", "D"])
    expect(won.conflicts).toHaveLength(1)
    expect(won.conflicts[0]).toMatchObject({ field: "reorder", kept: ["A", "C", "B", "D"], attempted: ["A", "C", "D", "B"] })
    const duplicate = applyOps(won.board, pending(board, moveColumn(board, "B", 2), slow()))
    expect(duplicate.conflicts).toEqual([])
    expect(duplicate.board).toEqual(won.board)
    expect(reapplyChange(won.board, second[0]!).conflicts).toHaveLength(1)
    const recovered = reapplyChange(shared(board), second[0]!)
    expect(recovered.conflicts).toEqual([])
    expect(recovered.board.columns.map(({ id }) => id)).toEqual(["A", "C", "D", "B"])

    const withAddAndDelete = structuredClone(board)
    withAddAndDelete.columns = [board.columns[2]!, { id: "E", name: "E", wipLimit: null, done: false }, board.columns[0]!, board.columns[1]!]
    const mixed = applyOps(shared(board), pending(board, withAddAndDelete))
    expect(mixed.conflicts).toEqual([])
    expect(mixed.board.columns.map(({ id }) => id)).toEqual(["C", "E", "A", "B"])
  })

  test("distinct comments, edits and reaction memberships survive; an orphaned reply does not", () => {
    const { board, a } = fixture()
    const root = addComment(board, a, "root", fast())
    const alice = env("Alice", fast().now()), bob = env("Bob", slow().now())
    const left = toggleReaction(addComment(root.board, a, "left", alice, root.comment.id).board, root.comment.id, "👍", "Alice")
    const right = toggleReaction(addComment(editComment(root.board, root.comment.id, "edited", bob), a, "right", bob).board,
      root.comment.id, "👍", "Bob")
    const result = applyOps(shared(root.board), [...pending(root.board, left, alice), ...pending(root.board, right, bob)])
    expect(result.conflicts).toEqual([])
    expect(result.board.comments).toHaveLength(3)
    expect(result.board.comments.find((c) => c.id === root.comment.id)).toMatchObject({
      body: "edited", reactions: { "👍": ["Alice", "Bob"] },
    })
    const removeParent = { ...root.board, comments: [] }
    const deleted = applyOps(shared(root.board), [...pending(root.board, removeParent, fast()), ...pending(root.board, left, alice)])
    expect(deleted.board.comments).toEqual([])
    expect(deleted.conflicts.map((c) => c.reason)).toContain("The parent comment was deleted or is invalid.")
  })

  test("delete vs edit or comment honors the first accepted operation and does not resurrect", () => {
    const { board, a } = fixture()
    const del = pending(board, deleteCard(board, a), fast())
    for (const other of [updateCard(board, a, { assignee: "Person" }, slow()), addComment(board, a, "keep note", slow()).board]) {
      const edit = pending(board, other, slow())
      const deleted = applyOps(shared(board), [...del, ...edit])
      expect(deleted.board.cards.some((c) => c.id === a)).toBe(false)
      expect(deleted.board.comments).toEqual([])
      expect(deleted.conflicts).toHaveLength(1)
      expect(reapplyChange(deleted.board, edit[0]!).conflicts).toHaveLength(1)
      const edited = applyOps(shared(board), [...edit, ...del])
      expect(edited.conflicts[0]?.field).toBe("delete")
      expect(edited.board.cards.find((c) => c.id === a)).toBeDefined()
    }
  })

  test("removed column, custom definitions, link endpoints and cycles fail without redirecting", () => {
    const { board, a, b } = fixture()
    const def = addFieldDef(board, { name: "Status note", type: "text" }, fast())
    const id = def.customFieldDefs[0]!.id
    const removed = deleteColumn(removeFieldDef(def, id), "review", "todo", fast())
    const local = updateCard(moveCard(def, a, "review", 0, slow()), a, { customFields: { [id]: "Custom" } }, slow())
    const receive = applyOps(shared(def), [...pending(def, removed, fast()), ...pending(def, local, slow())])
    expect(receive.conflicts.map((c) => c.reason)).toEqual(["The destination column was removed.", "This custom field was removed."])
    expect(receive.board.cards.find((c) => c.id === a)).toMatchObject({ columnId: "todo", customFields: {} })

    const invalidLink = applyOps(shared(board), [
      ...pending(board, deleteCard(board, b), fast()),
      ...pending(board, addLink(board, a, b, "blocks", slow()), slow()),
    ])
    expect(invalidLink.board.links).toEqual([])
    expect(invalidLink.conflicts[0]?.reason).toBe("The link endpoints or pair are invalid.")
    const parent = applyOps(shared(board), [
      ...pending(board, updateCard(board, a, { parentId: b }, fast()), fast()),
      ...pending(board, updateCard(board, b, { parentId: a }, slow()), slow()),
    ])
    expect(parent.conflicts[0]?.reason).toBe("That would make the card its own ancestor.")
    expect(parent.board.cards.find((c) => c.id === b)?.parentId).toBeNull()
  })

  test("a delete operation does not carry excluded session, inbox, activity or proof sentinels into conflicts", () => {
    const { board, a } = fixture()
    const local = addComment(board, a, "delivery.md", slow(), null, "delivery", "PROOF_SENTINEL").board
    local.cards[0]!.sessions = [{ sessionID: "SESSION_SENTINEL", title: "TITLE_SENTINEL", server: "ROUTE_SENTINEL", createdAt: "" }]
    local.notifications.push({ id: "INBOX_SENTINEL", recipient: "Person", cardId: a, kind: "assigned", at: "", readAt: "READ_SENTINEL" })
    local.activity[0]!.payload.localDeliveryProof = "PAYLOAD_SENTINEL"
    const ops = pending(local, deleteCard(local, a))
    const concurrent = shared(updateCard(local, a, { title: "conflict" }, slow()))
    const result = applyOps(concurrent, ops)
    expect(result.conflicts).toHaveLength(1)
    expect(JSON.stringify([ops, result])).not.toContain("_SENTINEL")
    expect(() => assertParent(board, a, a)).toThrow()
  })
})
