import { describe, expect, test } from "bun:test"
import { BOARD_VERSION, decodeBoard, defaultColumns, emptyBoard, encodeBoard, migrate, normalizePriority } from "./model"

// Verbatim from Ingenium migration 020_kanban_board.sql (board_config default).
const INGENIUM_020_COLUMNS =
  '[{"id":"todo","name":"Todo","wip_limit":null},{"id":"in_progress","name":"In Progress","wip_limit":5},{"id":"review","name":"Review","wip_limit":3},{"id":"done","name":"Done","wip_limit":null}]'

describe("model", () => {
  test("defaults match Ingenium migration 020", () => {
    expect(defaultColumns().map((c) => [c.id, c.name, c.wipLimit])).toEqual([
      ["todo", "Todo", null],
      ["in_progress", "In Progress", 5],
      ["review", "Review", 3],
      ["done", "Done", null],
    ])
  })
  test("the Ingenium 020 default column JSON round-trips through migrate()", () => {
    const board = migrate({ columns: INGENIUM_020_COLUMNS, custom_field_defs: "[]" })
    expect(board.columns).toEqual(defaultColumns())
    expect(migrate(JSON.parse(encodeBoard(board)))).toEqual(board)
  })
  test("migrate reads Ingenium snake_case tasks, string priorities and JSON custom fields", () => {
    const board = migrate({
      columns: INGENIUM_020_COLUMNS,
      tasks: [
        {
          id: "t1",
          title: "Ship",
          column_id: "review",
          priority: "high",
          issue_type: "story",
          assigned_to: "ana",
          estimate_minutes: 30,
          spent_minutes: 10,
          custom_fields: '{"f":"x"}',
          created_at: "2026-01-01T00:00:00.000Z",
        },
        { id: "t2", title: "Int", column_id: "gone", priority: 3 },
      ],
    })
    expect(board.cards[0]).toMatchObject({ columnId: "review", priority: "high", issueType: "story", assignee: "ana", customFields: { f: "x" } })
    expect(board.cards[1]!.columnId).toBe("todo")
    expect(board.cards[1]!.priority).toBe("high")
  })
  test("migrate honours an explicit column order", () => {
    const board = migrate({ columns: [{ id: "b", name: "B", order: 1 }, { id: "a", name: "A", order: 0 }] })
    expect(board.columns.map((c) => c.id)).toEqual(["a", "b"])
  })
  test("priority normalization accepts the DB integer and the client string", () => {
    expect([4, 3, 2, 1, 0, "low", "bogus"].map(normalizePriority)).toEqual(["critical", "high", "medium", "low", "none", "low", "none"])
  })
  test("an empty store decodes to a fresh board", () => {
    expect(decodeBoard("")).toEqual({ board: emptyBoard() })
  })
  test("corrupt JSON reports an error and does not pretend to have data", () => {
    const result = decodeBoard("{not json")
    expect(result.error).toContain("not valid JSON")
    expect(result.board.cards).toHaveLength(0)
  })
  test("a newer format is refused", () => {
    expect(decodeBoard(JSON.stringify({ version: BOARD_VERSION + 1 })).error).toContain("newer version")
  })
  test("a non-object document is refused", () => {
    expect(decodeBoard("[1,2]").error).toBeDefined()
  })
})
