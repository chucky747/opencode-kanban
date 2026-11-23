// Notification list (Ingenium NotificationBell): assignments and mentions, unread first, mark read.
import { For, Show } from "solid-js"
import { describeNotification, markAllRead, markRead, sortedNotifications, unread } from "../notifications"
import type { Controller } from "./controller"
import { Dot, EmptyState, faint, focus, font, HeaderBar, muted, relativeTime, text } from "./theme"

export function InboxView(props: { c: Controller; onBack: () => void; onOpen: (id: string) => void }) {
  const c = props.c
  const list = () => sortedNotifications(c.board())
  return (
    <div style={{ display: "flex", "flex-direction": "column", flex: 1, "min-height": 0 }}>
      <HeaderBar
        ctx={c.ctx}
        back={props.onBack}
        title="Notifications"
        meta={`${unread(c.board()).length} unread`}
        actions={
          <c.ctx.ui.Button
            size="small"
            variant="contrast"
            disabled={!unread(c.board()).length}
            onClick={() => c.commit((b) => markAllRead(b, c.env()), { success: "All marked read" })}
          >
            Mark all read
          </c.ctx.ui.Button>
        }
      />
      <div role="list" aria-label="Notifications" style={{ flex: 1, overflow: "auto", padding: "8px 12px" }}>
        <For each={list()} fallback={<EmptyState title="No notifications" body="Assignments and @mentions on cards appear here." />}>
          {(n) => (
            <div
              role="listitem"
              class="kb-row"
              style={{ display: "flex", gap: "8px", "align-items": "center", padding: "6px 8px", "border-radius": "var(--radius-md, 6px)" }}
            >
              <Dot color={n.readAt ? "transparent" : focus} label={n.readAt ? undefined : "Unread"} />
              <button
                type="button"
                class="kb-link"
                style={{ flex: 1, color: n.readAt ? muted : text, ...font.body, "text-decoration": "none" }}
                onClick={() => {
                  if (!n.readAt) c.commit((b) => markRead(b, n.id, c.env()), { quiet: true })
                  props.onOpen(n.cardId)
                }}
              >
                {describeNotification(c.board(), n)}
              </button>
              <span style={{ color: faint, ...font.meta }}>{relativeTime(n.at)}</span>
              <Show when={!n.readAt}>
                <c.ctx.ui.Button size="small" variant="ghost-muted" onClick={() => c.commit((b) => markRead(b, n.id, c.env()), { quiet: true })}>
                  Mark read
                </c.ctx.ui.Button>
              </Show>
            </div>
          )}
        </For>
      </div>
    </div>
  )
}
