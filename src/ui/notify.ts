// Raises a system notification for new notifications addressed to the configured user.
import type { Board } from "../model"
import { describeNotification } from "../notifications"
import type { Controller } from "./controller"

export function announce(c: Pick<Controller, "ctx" | "user">, before: Board, after: Board | undefined) {
  if (!after) return
  const known = new Set(before.notifications.map((n) => n.id))
  for (const n of after.notifications) {
    if (known.has(n.id) || n.recipient.toLowerCase() !== c.user.toLowerCase()) continue
    void c.ctx.attention?.notify?.({
      title: n.kind === "mentioned" ? "You were mentioned on a card" : "A card was assigned to you",
      message: describeNotification(after, n),
    })
  }
}
