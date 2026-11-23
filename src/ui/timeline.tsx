// Timeline view (Ingenium TimelineView): one row per card, bars from start to due over a day grid.
import { For, Show, createMemo } from "solid-js"
import { filterCards } from "../board"
import { dayLabels, daysBetween, timelineBar, timelineRange, timelineRows } from "../timeline"
import type { Controller } from "./controller"
import { border, columnTone, EmptyState, faint, font, layer1, muted, text, focus } from "./theme"

const DAY = 28
const LABEL = 200

export function TimelineView(props: { c: Controller; onOpen: (id: string) => void }) {
  const c = props.c
  const cards = createMemo(() => filterCards(c.board().cards, c.filters()))
  const range = createMemo(() => timelineRange(cards()))
  const rows = createMemo(() => timelineRows(c.board(), cards()))
  const labels = createMemo(() => dayLabels(range()))
  const today = createMemo(() => daysBetween(range().start, new Date()))
  const tone = (columnId: string) => {
    const cols = c.board().columns
    const index = cols.findIndex((col) => col.id === columnId)
    return columnTone(index, cols.length, !!cols[index]?.done)
  }
  return (
    <Show when={rows().length} fallback={<EmptyState title="No tasks to display." body="Create tasks to see the timeline." />}>
      <div class="kb-scroll" role="region" aria-label="Timeline" tabIndex={0} style={{ flex: 1, overflow: "auto", padding: "12px" }}>
        <div style={{ position: "relative", width: `${LABEL + range().days * DAY}px` }}>
          <div style={{ display: "flex", height: "24px", "border-bottom": `1px solid ${border}`, position: "sticky", top: 0, background: "var(--v2-background-bg-base, #181818)", "z-index": 1 }}>
            <div style={{ width: `${LABEL}px`, "flex-shrink": 0, color: faint, ...font.meta }}>Card</div>
            <div style={{ position: "relative", flex: 1 }}>
              <For each={labels()}>
                {(label) => (
                  <span style={{ position: "absolute", left: `${label.index * DAY}px`, color: faint, ...font.meta, "white-space": "nowrap" }}>{label.label}</span>
                )}
              </For>
            </div>
          </div>
          <Show when={today() >= 0 && today() < range().days}>
            <div aria-hidden="true" style={{ position: "absolute", left: `${LABEL + today() * DAY + DAY / 2}px`, top: "24px", bottom: 0, width: "1px", background: focus, opacity: 0.6 }} />
          </Show>
          <For each={rows()}>
            {(row) => {
              const bar = () => timelineBar(row.card, range())
              return (
                <div style={{ display: "flex", "align-items": "center", height: "32px", "border-bottom": `0.5px solid ${border}` }}>
                  <button
                    type="button"
                    class="kb-link"
                    onClick={() => props.onOpen(row.card.id)}
                    style={{
                      width: `${LABEL - row.indent * 16}px`,
                      "padding-left": `${row.indent * 16}px`,
                      "flex-shrink": 0,
                      color: row.kind === "epic" ? text : muted,
                      ...(row.kind === "epic" ? font.title : font.body),
                      overflow: "hidden",
                      "text-overflow": "ellipsis",
                      "white-space": "nowrap",
                      "text-decoration": "none",
                    }}
                  >
                    {row.card.title}
                  </button>
                  <div style={{ position: "relative", flex: 1, height: "100%" }}>
                    <Show when={bar()} fallback={<span style={{ position: "absolute", left: "4px", top: "8px", color: faint, ...font.meta }}>No dates</span>}>
                      {(b) => (
                        <button
                          type="button"
                          class="kb-row"
                          aria-label={`${row.card.title}: ${row.card.startDate ?? row.card.dueDate} to ${row.card.dueDate ?? row.card.startDate}`}
                          onClick={() => props.onOpen(row.card.id)}
                          style={{
                            position: "absolute",
                            left: `${b().offset * DAY + 2}px`,
                            width: `${b().span * DAY - 4}px`,
                            top: "6px",
                            height: "20px",
                            border: 0,
                            "border-radius": "4px",
                            background: `color-mix(in srgb, ${tone(row.card.columnId)} 40%, ${layer1})`,
                            "box-shadow": `inset 0 0 0 0.5px ${tone(row.card.columnId)}`,
                            color: text,
                            ...font.meta,
                            padding: "0 6px",
                            "text-align": "left",
                            overflow: "hidden",
                            "white-space": "nowrap",
                            "text-overflow": "ellipsis",
                          }}
                        >
                          {b().span > 2 ? row.card.title : ""}
                        </button>
                      )}
                    </Show>
                  </div>
                </div>
              )
            }}
          </For>
        </div>
      </div>
    </Show>
  )
}
