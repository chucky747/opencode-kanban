import { Tool, type Plugin } from "@opencode/plugin/effect"
import { Effect, Schema as S } from "effect"
import {
  activityFor, addComment, BoardError, columnCards, createCard, defaultEnv, getCard, linksFor, moveCard, updateCard,
} from "./board"
import { ISSUE_TYPES, PRIORITIES, type Board, type Card } from "./model"
import { notifyForChange, notifyForComment } from "./notifications"
import { boardIdentity, type BoardIdentity, type ServerBoard } from "./server-board"

type Host = Pick<Parameters<Plugin.Plugin["effect"]>[0], "session" | "permission">
export type SessionID = Parameters<Host["session"]["get"]>[0]["sessionID"]
type ToolHost = { session: Pick<Host["session"], "get">; permission: Pick<Host["permission"], "assert"> }
type ToolIdentity = BoardIdentity & { sessionID: SessionID }

export const message = (error: unknown) => error instanceof Error ? error.message : String(error)
export const promise = <T>(run: () => Promise<T>) => Effect.tryPromise({ try: run, catch: (error) => new Tool.Error({ message: message(error) }) })

function requireCard(board: Board, id: string) {
  const card = getCard(board, id)
  if (!card) throw new BoardError("That card is not in this project's board.")
  return card
}

function resolveColumn(board: Board, column: string) {
  const found = board.columns.find((item) => item.id === column) ??
    board.columns.find((item) => item.name.toLowerCase() === column.trim().toLowerCase())
  if (!found) throw new BoardError("That column is not in this project's board.")
  return found
}

export function hasDeliveryReference(body: string) {
  return /\b[a-z][a-z\d+.-]*:\/\/[^\s<>)\]]+/i.test(body) ||
    /(?:^|[\s(`"'\[:])(?:(?:[a-z]:[\\/]|\\\\|\.{1,2}[\\/]|~[\\/]|\/)[\w.@+-]+|(?:[\w.@+-]+[\\/])+[\w.@+-]+)/im.test(body) ||
    /(?:^|[\s(`"'\[])(?:[\w+-]+(?:\.[\w+-]+)*\.[a-z][a-z0-9]{1,11}|README|LICENSE|Makefile|Dockerfile)(?=$|[\s`"')\]:,;.!])/im.test(body)
}

function moveForAgent(board: Board, id: string, column: string, index: number | undefined, identity: ToolIdentity) {
  requireCard(board, id)
  const target = resolveColumn(board, column)
  const name = target.name.trim().toLowerCase()
  if (target.done || target.id === "review" || target.id === "done" || name === "review" || name === "done") {
    const delivered = board.comments.some((comment) => comment.cardId === id && comment.sessionID === identity.sessionID &&
      comment.kind === "delivery" && hasDeliveryReference(comment.body))
    if (!delivered) throw new BoardError("Add a delivery comment with a file path or URL before moving this card to Review or Done.")
  }
  return { board: moveCard(board, id, target.id, index, defaultEnv(identity.actor)), result: { cardID: id, change: "moved", columnId: target.id } }
}

const str = S.String
const opt = S.optionalKey
const type = opt(S.Literals(ISSUE_TYPES))
const editable = {
  description: opt(str), assignee: opt(str), priority: opt(S.Literals(PRIORITIES)), type,
}
const cardID = { cardID: str }
const clip = (value: string, limit = 180) => value.length > limit ? `${value.slice(0, limit)}…` : value
const moveActivity = (payload: Record<string, unknown>) => ({
  ...(typeof payload.from === "string" && { from: payload.from }),
  ...(typeof payload.to === "string" && { to: payload.to }),
  ...(typeof payload.fromName === "string" && { fromName: clip(payload.fromName) }),
  ...(typeof payload.toName === "string" && { toName: clip(payload.toName) }),
})
const offset = (value?: number) => Math.max(0, value ?? 0)
const summary = (card: Card) => ({
  cardID: clip(card.id), title: clip(card.title), columnId: clip(card.columnId), assignee: clip(card.assignee),
  priority: card.priority, type: card.issueType,
})
const response = (output: Record<string, unknown>) => ({ content: JSON.stringify(output), output })

export function boardTools(host: ToolHost, board: ServerBoard) {
  function tool<F extends S.Struct.Fields>(
    name: "list" | "get" | "create" | "update" | "comment" | "move",
    fields: F,
    description: string,
    run: (input: S.Struct<F>["Type"], identity: ToolIdentity) => Promise<Record<string, unknown>>,
  ) {
    const action = `kanban.${name}`
    return {
      name, input: S.Struct(fields), output: S.Record(S.String, S.Unknown), description,
      options: { namespace: "kanban", codemode: false, permission: action },
      execute(input: S.Struct<F>["Type"], { sessionID }: { sessionID: SessionID }) {
        return host.session.get({ sessionID }).pipe(
          Effect.mapError((error) => new Tool.Error({ message: message(error) })),
          Effect.flatMap((session) => promise(async () => boardIdentity(session, sessionID))),
          Effect.flatMap((identity) => host.permission.assert({
            sessionID, action, resources: [`project:${identity.projectID}`],
          }).pipe(Effect.flatMap(() => promise(() => run(input, { ...identity, sessionID }))))),
          Effect.map(response),
        )
      },
    } as const
  }

  return [
    tool("list", { assignee: opt(str), column: opt(str), offset: opt(S.Int), columnOffset: opt(S.Int) },
      "List project board columns and cards (up to 30 each). Filter by assignee or column name/ID; paginate with offsets.",
      async (input, identity) => {
        const data = await board.get(identity.projectID)
        const columns = input.column !== undefined ? [resolveColumn(data, input.column)] : data.columns
        const cards = columns.flatMap((column) => columnCards(data, column.id))
          .filter((card) => input.assignee === undefined || card.assignee === input.assignee)
        const start = offset(input.offset)
        const colStart = offset(input.columnOffset)
        const limit = 30
        return {
          columns: columns.slice(colStart, colStart + limit).map(({ id, name, done }) => ({ id: clip(id), name: clip(name), done })),
          cards: cards.slice(start, start + limit).map(summary),
          nextOffset: cards.length > start + limit ? start + limit : null,
          nextColumnOffset: columns.length > colStart + limit ? colStart + limit : null,
        }
      }),
    tool("get", { ...cardID, offset: opt(S.Int) }, "Get a project card and up to 12 items each of comments, links, and activity.",
      async (input, identity) => {
        const data = await board.get(identity.projectID)
        const card = requireCard(data, input.cardID)
        const start = offset(input.offset)
        const end = start + 12
        const comments = data.comments.filter((c) => c.cardId === card.id).reverse()
        const links = linksFor(data, card.id)
        const activity = activityFor(data, card.id)
        return {
          card: { ...summary(card), description: clip(card.description, 4000), startDate: card.startDate && clip(card.startDate),
            dueDate: card.dueDate && clip(card.dueDate), parentId: card.parentId && clip(card.parentId),
            estimateMinutes: card.estimateMinutes, spentMinutes: card.spentMinutes, remainingMinutes: card.remainingMinutes },
          comments: comments.slice(start, end).map((c) => ({
            id: clip(c.id), parentId: c.parentId && clip(c.parentId), author: clip(c.author), body: clip(c.body, 1000), kind: c.kind, createdAt: clip(c.createdAt),
          })),
          links: links.slice(start, end).map((l) => ({ id: clip(l.id), linkedId: clip(l.linkedId), type: l.type })),
          activity: activity.slice(start, end).map((a) => ({
            id: clip(a.id), actor: clip(a.actor), type: a.type, at: clip(a.at),
            ...(a.type === "moved" && moveActivity(a.payload)),
          })),
          nextOffset: Math.max(comments.length, links.length, activity.length) > end ? end : null,
        }
      }),
    tool("create", { title: str, ...editable, column: opt(str) }, "Create a card in this project's board.",
      (input, identity) => board.edit(identity, (data) => {
        const env = defaultEnv(identity.actor)
        const { type, column, ...fields } = input
        const { card, board: next } = createCard(data, {
          ...fields, issueType: type, columnId: column === undefined ? undefined : resolveColumn(data, column).id,
        }, env)
        return { board: notifyForChange(next, undefined, card, env), result: { cardID: card.id, change: "created", columnId: card.columnId } }
      })),
    tool("update", { ...cardID, title: opt(str), ...editable }, "Update a project card's fields. Use kanban.move to change columns.",
      (input, identity) => board.edit(identity, (data) => {
        const { cardID, type, ...fields } = input
        const previous = requireCard(data, cardID)
        const env = defaultEnv(identity.actor)
        const next = updateCard(data, cardID, { ...fields, ...(type && { issueType: type }) }, env)
        return { board: notifyForChange(next, previous, requireCard(next, cardID), env), result: { cardID, change: "updated" } }
      })),
    tool("comment", { ...cardID, body: str, kind: opt(S.Literal("delivery")) }, "Comment on a card; set kind to delivery for a delivery note with a file path or URL.",
      (input, identity) => board.edit(identity, (data) => {
        const env = defaultEnv(identity.actor)
        const { cardID, body, kind } = input
        const { comment, board: next } = addComment(data, cardID, body, env, null, kind, identity.sessionID)
        return { board: notifyForComment(next, cardID, body, env), result: { cardID, change: "commented", commentID: comment.id, kind } }
      })),
    tool("move", { ...cardID, column: str, index: opt(S.Int) }, "Move a project card to a column by name or ID. Review and Done require your delivery comment with a file path or URL.",
      (input, identity) => board.edit(identity, (data) => moveForAgent(data, input.cardID, input.column, input.index, identity))),
  ] as const
}
