import { expect, test } from "bun:test"
import { decodeIndex, indexBoard, summarizeBoard } from "./board-index"
import { emptyBoard, type Board } from "./model"
import { locationKey } from "./store"

const location = { server: "pi", directory: "/fixture/project" }
const instant = "2026-11-23T12:00:00Z"

test("board summary counts open, in-progress and done cards from column state", () => {
  const board = emptyBoard()
  const withCards = {
    ...board,
    cards: ["todo", "in_progress", "review", "done"].map((columnId) => ({ columnId })) as Board["cards"],
  }
  expect(summarizeBoard(location, withCards, instant)).toEqual({ ...location, open: 3, inProgress: 2, done: 1, updatedAt: instant })
})

test("board summaries round-trip and ignore stale updates for the same board", () => {
  const summary = summarizeBoard(location, emptyBoard(), instant)
  const index = indexBoard({}, summary)
  expect(decodeIndex(JSON.stringify(index))).toEqual(index)
  expect(indexBoard(index, { ...summary, open: 99, updatedAt: "2026-11-22T12:00:00Z" })).toBe(index)
  expect(decodeIndex('{"bad":{"server":"pi","directory":"/a","open":-1}}')).toEqual({})
})

test("identical paths on different nodes and case-distinct Linux directories do not share a board key", () => {
  expect(locationKey(location)).not.toBe(locationKey({ ...location, server: "sidecar" }))
  expect(locationKey(location)).not.toBe(locationKey({ ...location, directory: "/fixture/Project" }))
  expect(locationKey({ server: "sidecar", directory: "C:\\fixture\\Project" })).toBe(locationKey({ server: "sidecar", directory: "c:/fixture/project" }))
})
