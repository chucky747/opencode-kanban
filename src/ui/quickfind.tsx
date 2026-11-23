// Quick find (Ingenium SpotlightSearch): debounced combobox over the board's cards with highlighted matches.
import { For, Show, createSignal, onCleanup } from "solid-js"
import { excerpt, highlight, quickFind } from "../quickfind"
import { ISSUE_TYPE_LABEL } from "../model"
import type { Controller } from "./controller"
import { faint, fieldStyle, font, muted, text } from "./theme"

export function openQuickFind(c: Controller, onOpen: (id: string) => void) {
  const restore = document.activeElement as HTMLElement | null
  const handle = c.ctx.dialogs.open((dialog: { close(): void }) => {
    const [query, setQuery] = createSignal("")
    const [debounced, setDebounced] = createSignal("")
    const [active, setActive] = createSignal(0)
    let timer: ReturnType<typeof setTimeout> | undefined
    onCleanup(() => {
      if (timer) clearTimeout(timer)
      requestAnimationFrame(() => restore?.focus?.())
    })
    const results = () => quickFind(c.board().cards, debounced(), 20)
    const choose = (id: string) => {
      dialog.close()
      onOpen(id)
    }
    const Marked = (p: { text: string }) => (
      <For each={highlight(p.text, debounced())}>{(part) => (part.match ? <mark class="kb-mark">{part.text}</mark> : <>{part.text}</>)}</For>
    )
    return (
      <c.ctx.ui.Dialog title="Find card" size="large">
        <div style={{ display: "flex", "flex-direction": "column", gap: "8px" }}>
          <input
            class="kb-input"
            role="combobox"
            aria-label="Search tasks"
            aria-expanded={results().length > 0}
            aria-controls="kb-find-results"
            aria-activedescendant={results().length ? `kb-find-${active()}` : undefined}
            aria-autocomplete="list"
            placeholder="Search tasks..."
            autofocus
            ref={(el) => requestAnimationFrame(() => el.focus())}
            value={query()}
            style={{ ...fieldStyle, "min-height": "32px" }}
            onInput={(e) => {
              setQuery(e.currentTarget.value)
              if (timer) clearTimeout(timer)
              timer = setTimeout(() => {
                setDebounced(query())
                setActive(0)
              }, 200)
            }}
            onKeyDown={(e) => {
              const list = results()
              if (e.key === "ArrowDown" && list.length) {
                e.preventDefault()
                setActive((i) => (i + 1) % list.length)
              } else if (e.key === "ArrowUp" && list.length) {
                e.preventDefault()
                setActive((i) => (i - 1 + list.length) % list.length)
              } else if (e.key === "Enter" && list.length) {
                e.preventDefault()
                choose(list[active()]!.id)
              }
            }}
          />
          <div id="kb-find-results" role="listbox" aria-label="Task search results" style={{ "max-height": "320px", overflow: "auto" }}>
            <Show when={debounced().trim()} fallback={<div style={{ color: faint, ...font.body, padding: "8px" }}>Type to search titles and descriptions.</div>}>
              <For each={results()} fallback={<div style={{ color: muted, ...font.body, padding: "8px" }}>No tasks found.</div>}>
                {(card, i) => (
                  <div
                    id={`kb-find-${i()}`}
                    role="option"
                    class="kb-option kb-row"
                    aria-selected={i() === active()}
                    onMouseEnter={() => setActive(i())}
                    onClick={() => choose(card.id)}
                    style={{ padding: "6px 8px", "border-radius": "var(--radius-md, 6px)" }}
                  >
                    <div style={{ display: "flex", gap: "8px", "align-items": "baseline" }}>
                      <span style={{ color: text, ...font.title, flex: 1 }}>
                        <Marked text={card.title} />
                      </span>
                      <span style={{ color: faint, ...font.meta }}>
                        {ISSUE_TYPE_LABEL[card.issueType]} · {c.board().columns.find((col) => col.id === card.columnId)?.name}
                      </span>
                    </div>
                    <Show when={card.description.toLowerCase().includes(debounced().trim().toLowerCase())}>
                      <div style={{ color: muted, ...font.meta }}>
                        <Marked text={excerpt(card.description, debounced())} />
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </Show>
          </div>
        </div>
      </c.ctx.ui.Dialog>
    )
  })
  return handle
}
