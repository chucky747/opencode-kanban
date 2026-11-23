// List view (Ingenium ListView): sortable table with click-to-edit title, assignee and priority.
import { For, Show, createMemo, createSignal, type Accessor } from "solid-js"
import { filterCards, sortCards, SORT_LABEL, updateCard, type SortKey } from "../board"
import { type Card, ISSUE_TYPE_LABEL, PRIORITIES, PRIORITY_LABEL, type Priority } from "../model"
import type { Controller } from "./controller"
import { border, Dot, EmptyState, faint, fieldStyle, font, muted, PRIORITY_TONE, relativeTime, shortDate, text } from "./theme"

const KEYS: readonly SortKey[] = ["title", "column", "priority", "type", "assignee", "due", "updated"]

export function ListView(props: {
  c: Controller
  sortKey: Accessor<SortKey>
  sortDir: Accessor<"asc" | "desc">
  onSort: (key: SortKey, dir: "asc" | "desc") => void
  onOpen: (id: string) => void
}) {
  const c = props.c
  const rows = createMemo(() => sortCards(c.board(), filterCards(c.board().cards, c.filters()), props.sortKey(), props.sortDir()))
  const [editing, setEditing] = createSignal<{ id: string; key: "title" | "assignee" | "priority" }>()
  const [value, setValue] = createSignal("")

  const commitEdit = (card: Card, key: "title" | "assignee" | "priority", next: string) => {
    setEditing(undefined)
    if ((card as any)[key] === next) return
    // Optimistic: the table shows the new value at once; a failure restores the stored one and reports it.
    c.commit((b) => updateCard(b, card.id, { [key]: next } as any, c.env()), { success: "Saved" })
  }

  const header = (key: SortKey) => (
    <th
      scope="col"
      aria-sort={props.sortKey() === key ? (props.sortDir() === "asc" ? "ascending" : "descending") : "none"}
      style={{ "text-align": "left", padding: "0", "border-bottom": `1px solid ${border}` }}
    >
      <button
        type="button"
        class="kb-tab"
        onClick={() => props.onSort(key, props.sortKey() === key && props.sortDir() === "asc" ? "desc" : "asc")}
        style={{
          background: "none",
          border: 0,
          padding: "8px 8px",
          color: props.sortKey() === key ? text : muted,
          ...font.meta,
          "font-family": "inherit",
          "white-space": "nowrap",
        }}
      >
        {SORT_LABEL[key]}
        {props.sortKey() === key ? (props.sortDir() === "asc" ? " ↑" : " ↓") : ""}
      </button>
    </th>
  )

  const EditableText = (p: { card: Card; key: "title" | "assignee"; placeholder: string }) => (
    <Show
      when={editing()?.id === p.card.id && editing()?.key === p.key}
      fallback={
        <button
          type="button"
          class="kb-link"
          aria-label={`Edit ${p.key} of ${p.card.title}`}
          onClick={(e) => {
            e.stopPropagation()
            setValue(p.card[p.key])
            setEditing({ id: p.card.id, key: p.key })
          }}
          style={{ color: p.card[p.key] ? text : faint, "text-decoration": "none" }}
        >
          {p.card[p.key] || p.placeholder}
        </button>
      }
    >
      <input
        class="kb-input"
        aria-label={`${p.key === "title" ? "Title" : "Assignee"} of ${p.card.title}`}
        ref={(el) => requestAnimationFrame(() => el.focus())}
        value={value()}
        placeholder={p.placeholder}
        onClick={(e) => e.stopPropagation()}
        onInput={(e) => setValue(e.currentTarget.value)}
        onBlur={() => editing() && commitEdit(p.card, p.key, value().trim())}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitEdit(p.card, p.key, value().trim())
          if (e.key === "Escape") {
            e.stopPropagation()
            setEditing(undefined)
          }
        }}
        style={{ ...fieldStyle, "min-height": "24px", padding: "2px 6px" }}
      />
    </Show>
  )

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "0 12px 12px" }} class="kb-scroll" tabIndex={0} role="region" aria-label="Card list">
      <Show when={rows().length} fallback={<EmptyState title={c.board().cards.length ? "No cards match" : "No tasks yet."} />}>
        <table style={{ width: "100%", "border-collapse": "collapse", color: text, ...font.body }}>
          <thead>
            <tr>
              <For each={KEYS}>{(key) => header(key)}</For>
            </tr>
          </thead>
          <tbody>
            <For each={rows()}>
              {(card) => (
                <tr
                  class="kb-row"
                  tabIndex={0}
                  onClick={() => props.onOpen(card.id)}
                  onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && props.onOpen(card.id)}
                  style={{ "border-bottom": `0.5px solid ${border}` }}
                >
                  <td style={{ padding: "6px 8px", "min-width": "160px" }}>
                    <EditableText card={card} key="title" placeholder="Untitled" />
                  </td>
                  <td style={{ padding: "6px 8px", color: muted, "white-space": "nowrap" }}>
                    {c.board().columns.find((col) => col.id === card.columnId)?.name}
                  </td>
                  <td style={{ padding: "6px 8px", "white-space": "nowrap" }} onClick={(e) => e.stopPropagation()}>
                    <Show
                      when={editing()?.id === card.id && editing()?.key === "priority"}
                      fallback={
                        <button
                          type="button"
                          class="kb-link"
                          aria-label={`Edit priority of ${card.title}`}
                          onClick={() => setEditing({ id: card.id, key: "priority" })}
                          style={{ display: "inline-flex", gap: "6px", "align-items": "center", "text-decoration": "none", color: card.priority === "none" ? faint : text }}
                        >
                          <Dot color={PRIORITY_TONE[card.priority]} />
                          {card.priority === "none" ? "-" : PRIORITY_LABEL[card.priority]}
                        </button>
                      }
                    >
                      <div style={{ width: "130px" }}>
                        <c.ctx.ui.Select
                          label={`Priority of ${card.title}`}
                          value={card.priority}
                          onChange={(v: Priority) => commitEdit(card, "priority", v)}
                          options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
                        />
                      </div>
                    </Show>
                  </td>
                  <td style={{ padding: "6px 8px", color: muted }}>{ISSUE_TYPE_LABEL[card.issueType]}</td>
                  <td style={{ padding: "6px 8px" }}>
                    <EditableText card={card} key="assignee" placeholder="Unassigned" />
                  </td>
                  <td style={{ padding: "6px 8px", color: muted, "white-space": "nowrap" }}>{shortDate(card.dueDate) || "-"}</td>
                  <td style={{ padding: "6px 8px", color: faint, ...font.meta, "white-space": "nowrap" }}>{relativeTime(card.updatedAt)}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </Show>
    </div>
  )
}
