// Pure helpers behind pointer drag and drop and keyboard moves.
import type { Board } from "./model"
import { columnCards } from "./board"

/** Pointer travel before a press becomes a drag (Ingenium PointerSensor distance 8). */
export const DRAG_THRESHOLD = 8

export function passedThreshold(start: { x: number; y: number }, now: { x: number; y: number }) {
  return Math.hypot(now.x - start.x, now.y - start.y) >= DRAG_THRESHOLD
}

/**
 * Where among a column's cards a pointer at `y` drops: before the first card whose vertical midpoint is
 * below the pointer. `rects` are the other cards' rectangles in column order (the dragged card excluded).
 */
export function dropIndex(rects: readonly { top: number; height: number }[], y: number): number {
  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i]!
    if (y < rect.top + rect.height / 2) return i
  }
  return rects.length
}

export interface MoveArgs {
  cardId: string
  columnId: string
  index: number
}

/** The move a drop performs, or undefined when it would leave the card where it is. */
export function resolveDrop(board: Board, cardId: string, columnId: string, index: number): MoveArgs | undefined {
  const card = board.cards.find((c) => c.id === cardId)
  if (!card || !board.columns.some((c) => c.id === columnId)) return undefined
  if (card.columnId === columnId) {
    const current = columnCards(board, columnId).findIndex((c) => c.id === cardId)
    if (current === index) return undefined
  }
  return { cardId, columnId, index }
}

export type Direction = "up" | "down" | "left" | "right"

/** Alt+Arrow moves: up / down within the column, left / right to the neighbouring column's end. */
export function keyboardMove(board: Board, cardId: string, direction: Direction): MoveArgs | undefined {
  const card = board.cards.find((c) => c.id === cardId)
  if (!card) return undefined
  const siblings = columnCards(board, card.columnId).filter((c) => c.id !== cardId)
  const current = columnCards(board, card.columnId).findIndex((c) => c.id === cardId)
  if (direction === "up") return current > 0 ? { cardId, columnId: card.columnId, index: current - 1 } : undefined
  if (direction === "down") {
    return current < siblings.length ? { cardId, columnId: card.columnId, index: current + 1 } : undefined
  }
  const col = board.columns.findIndex((c) => c.id === card.columnId)
  const target = board.columns[direction === "left" ? col - 1 : col + 1]
  if (!target) return undefined
  return { cardId, columnId: target.id, index: columnCards(board, target.id).length }
}

/**
 * With swimlanes, a drop lands at `laneIndex` among the lane's cards in that column. Converts it to an index
 * among the whole column's cards (the dragged card excluded), so the move keeps every other lane's order.
 */
export function laneIndexToColumnIndex(
  board: Board,
  cardId: string,
  columnId: string,
  laneCardIds: readonly string[],
  laneIndex: number,
): number {
  const column = columnCards(board, columnId).filter((c) => c.id !== cardId)
  const lane = laneCardIds.filter((id) => id !== cardId && column.some((c) => c.id === id))
  if (!lane.length) return column.length
  if (laneIndex < lane.length) return column.findIndex((c) => c.id === lane[laneIndex])
  return column.findIndex((c) => c.id === lane[lane.length - 1]) + 1
}

/** Keyboard key → direction for Alt+Arrow. */
export function arrowDirection(key: string): Direction | undefined {
  return ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const)[key as "ArrowUp"]
}
