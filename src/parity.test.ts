// K16 full-parity additions: hierarchy, timeline, quick find, reactions, mentions, notifications.
import { describe, expect, test } from "bun:test"
import * as B from "./board"
import { insertMention, mentionCandidates, mentionQuery, parseMentions } from "./mentions"
import { emptyBoard, type Board } from "./model"
import { markAllRead, markRead, notify, notifyForChange, notifyForComment, sortedNotifications, unread } from "./notifications"
import { excerpt, highlight, quickFind } from "./quickfind"
import { testEnv } from "./testkit"
import { daysBetween, dayLabels, timelineBar, timelineRange, timelineRows } from "./timeline"

function tree() {
  const env = testEnv()
  let board: Board = emptyBoard()
  const make = (title: string, extra: B.CardInput = { title }) => {
    const r = B.createCard(board, { ...extra, title }, env)
    board = r.board
    return r.card.id
  }
  const epic = make("Epic", { title: "", issueType: "epic" })
  const story = make("Story", { title: "", issueType: "story", parentId: epic })
  const sub = make("Sub", { title: "", issueType: "subtask", parentId: story })
  const loose = make("Loose")
  return { env, board: () => board, epic, story, sub, loose }
}

describe("hierarchy", () => {
  test("a card cannot become its own parent", () => {
    const t = tree()
    expect(() => B.updateCard(t.board(), t.epic, { parentId: t.epic }, t.env)).toThrow()
  })
  test("a card cannot take a descendant as parent (cycle prevention)", () => {
    const t = tree()
    expect(() => B.updateCard(t.board(), t.epic, { parentId: t.sub }, t.env)).toThrow("its own ancestor")
  })
  test("parent candidates exclude self and descendants", () => {
    const t = tree()
    expect(B.parentCandidates(t.board(), t.epic).map((c) => c.title)).toEqual(["Loose"])
  })
  test("children and ancestors follow parentId", () => {
    const t = tree()
    expect(B.children(t.board(), t.epic).map((c) => c.title)).toEqual(["Story"])
    expect(B.ancestors(t.board(), B.getCard(t.board(), t.sub)!).map((c) => c.title)).toEqual(["Story", "Epic"])
  })
  test("the epic swimlane groups by root epic with No epic last", () => {
    const t = tree()
    const lanes = B.groupCards(t.board(), t.board().cards, "epic")
    expect(lanes.map((l) => [l.label, l.cards.length])).toEqual([["Epic", 3], ["No epic", 1]])
  })
})

describe("timeline", () => {
  const today = new Date(2026, 10, 22)
  test("days between ignores time of day", () => {
    expect(daysBetween(new Date(2026, 10, 22, 23), new Date(2026, 10, 23, 1))).toBe(1)
  })
  test("range runs from today to the latest due date plus seven days", () => {
    const t = tree()
    const board = B.updateCard(t.board(), t.loose, { dueDate: "2026-11-30" }, t.env)
    const range = timelineRange(board.cards, today)
    expect(range.days).toBe(8 + 7 + 1)
  })
  test("bar geometry spans start to due, and a single date is one day", () => {
    const t = tree()
    let board = B.updateCard(t.board(), t.loose, { startDate: "2026-11-24", dueDate: "2026-11-26" }, t.env)
    board = B.updateCard(board, t.epic, { dueDate: "2026-11-23" }, t.env)
    const range = timelineRange(board.cards, today)
    expect(timelineBar(B.getCard(board, t.loose)!, range)).toEqual({ offset: 2, span: 3 })
    expect(timelineBar(B.getCard(board, t.epic)!, range)).toEqual({ offset: 1, span: 1 })
    expect(timelineBar(B.getCard(board, t.story)!, range)).toBeUndefined()
  })
  test("rows put each epic before its descendants, then the rest", () => {
    const t = tree()
    expect(timelineRows(t.board(), t.board().cards).map((r) => [r.card.title, r.indent, r.kind])).toEqual([
      ["Epic", 0, "epic"],
      ["Story", 1, "story"],
      ["Sub", 2, "story"],
      ["Loose", 0, "other"],
    ])
  })
  test("day labels include the first day and month starts", () => {
    const labels = dayLabels({ start: new Date(2026, 10, 28), days: 6 })
    expect(labels.map((l) => l.index)).toContain(0)
    expect(labels.some((l) => l.label === "Dec 1")).toBe(true)
  })
})

describe("quick find", () => {
  test("ranks title prefix, then word start, then contains, then description", () => {
    const env = testEnv()
    let board = emptyBoard()
    for (const [title, description] of [["Notes on login", ""], ["Login page", ""], ["Relogin", ""], ["Other", "about login"]]) {
      board = B.createCard(board, { title: title!, description }, env).board
    }
    expect(quickFind(board.cards, "login").map((c) => c.title)).toEqual(["Login page", "Notes on login", "Relogin", "Other"])
    expect(quickFind(board.cards, " ")).toEqual([])
  })
  test("highlight escapes regex characters in the query", () => {
    expect(highlight("cost (a+b) total", "(a+b)")).toEqual([
      { text: "cost ", match: false },
      { text: "(a+b)", match: true },
      { text: " total", match: false },
    ])
    expect(highlight("Login LOGIN", "login").filter((s) => s.match)).toHaveLength(2)
  })
  test("excerpt shows text around the first match", () => {
    expect(excerpt("a ".repeat(50) + "needle here", "needle", 5)).toBe("…a a needle here")
  })
})

describe("comment reactions", () => {
  test("toggling adds then removes the actor's reaction and counts per glyph", () => {
    const env = testEnv()
    let { board, card } = B.createCard(emptyBoard(), { title: "x" }, env)
    const c = B.addComment(board, card.id, "hi", env)
    board = B.toggleReaction(c.board, c.comment.id, "👍", "me")
    board = B.toggleReaction(board, c.comment.id, "👍", "ana")
    board = B.toggleReaction(board, c.comment.id, "👀", "me")
    expect(board.comments[0]!.reactions).toEqual({ "👍": ["me", "ana"], "👀": ["me"] })
    board = B.toggleReaction(board, c.comment.id, "👀", "me")
    expect(board.comments[0]!.reactions).toEqual({ "👍": ["me", "ana"] })
  })
})

describe("mentions", () => {
  test("parses unique names and ignores emails", () => {
    expect(parseMentions("ask @build and @plan, then @build. mail a@b.com")).toEqual(["build", "plan"])
  })
  test("finds the partial mention at the caret", () => {
    expect(mentionQuery("ping @rev", 9)).toEqual({ query: "rev", start: 5 })
    expect(mentionQuery("no mention", 10)).toBeUndefined()
  })
  test("inserts a mention and moves the caret after it", () => {
    expect(insertMention("ping @rev now", 9, "reviewer")).toEqual({ text: "ping @reviewer  now", caret: 15 })
  })
  test("candidates rank prefix matches first", () => {
    expect(mentionCandidates(["general", "build", "rebuild"], "bu")).toEqual(["build", "rebuild"])
  })
})

describe("notifications", () => {
  test("assignment notifies the new assignee once while unread (dedupe)", () => {
    const env = testEnv()
    const { board, card } = B.createCard(emptyBoard(), { title: "x", assignee: "ana" }, env)
    let next = notifyForChange(board, undefined, card, env)
    next = notifyForChange(next, undefined, card, env)
    expect(unread(next, "ana")).toHaveLength(1)
    expect(unread(next, "ana")[0]!.kind).toBe("assigned")
  })
  test("only newly mentioned names are notified", () => {
    const env = testEnv()
    const { board, card } = B.createCard(emptyBoard(), { title: "x", description: "@a" }, env)
    const after = { ...card, description: "@a and @b" }
    const next = notifyForChange(board, card, after, env)
    expect(next.notifications.map((n) => [n.recipient, n.kind])).toEqual([["b", "mentioned"]])
  })
  test("comment mentions notify", () => {
    const env = testEnv()
    const { board, card } = B.createCard(emptyBoard(), { title: "x" }, env)
    expect(unread(notifyForComment(board, card.id, "thanks @ana", env), "ana")).toHaveLength(1)
  })
  test("mark read clears unread with a readAt timestamp", () => {
    const env = testEnv()
    const { board, card } = B.createCard(emptyBoard(), { title: "x" }, env)
    let next = notify(board, "ana", card.id, "assigned", env)
    next = markRead(next, next.notifications[0]!.id, env)
    expect(next.notifications[0]!.readAt).not.toBeNull()
    expect(unread(next)).toHaveLength(0)
    // a read notification no longer blocks a new one
    expect(unread(notify(next, "ana", card.id, "assigned", env))).toHaveLength(1)
  })
  test("mark all read, and unread sorts first", () => {
    const env = testEnv()
    const { board, card } = B.createCard(emptyBoard(), { title: "x" }, env)
    let next = notify(board, "ana", card.id, "assigned", env)
    env.tick()
    next = notify(next, "bo", card.id, "mentioned", env)
    next = markRead(next, next.notifications[0]!.id, env)
    expect(sortedNotifications(next)[0]!.recipient).toBe("bo")
    expect(unread(markAllRead(next, env))).toHaveLength(0)
  })
  test("open card by id: unknown ids resolve to nothing", () => {
    const t = tree()
    expect(B.findCard(t.board(), t.story)!.title).toBe("Story")
    expect(B.findCard(t.board(), "zzz")).toBeUndefined()
  })
})
