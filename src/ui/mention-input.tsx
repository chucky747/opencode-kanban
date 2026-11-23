// Textarea with @mention autocomplete (Ingenium TaskDetail "Agent mentions" listbox).
import { For, Show, createSignal, type Accessor } from "solid-js"
import { insertMention, mentionCandidates, mentionQuery } from "../mentions"
import { border, fieldStyle, font, layer2, text } from "./theme"

let seq = 0

export function MentionTextarea(props: {
  id: string
  label: string
  value: string
  onInput: (value: string) => void
  agents: Accessor<string[]>
  placeholder?: string
  minHeight?: string
}) {
  const listId = `kb-mentions-${++seq}`
  const [open, setOpen] = createSignal<string[]>([])
  const [active, setActive] = createSignal(0)
  let area: HTMLTextAreaElement | undefined

  const refresh = () => {
    if (!area) return
    const q = mentionQuery(area.value, area.selectionStart ?? area.value.length)
    const list = q ? mentionCandidates(props.agents(), q.query) : []
    setOpen(list)
    setActive(0)
  }

  const choose = (name: string) => {
    if (!area) return
    const result = insertMention(area.value, area.selectionStart ?? area.value.length, name)
    props.onInput(result.text)
    area.value = result.text
    area.setSelectionRange(result.caret, result.caret)
    setOpen([])
    area.focus()
  }

  return (
    <div style={{ position: "relative" }}>
      <textarea
        ref={area}
        id={props.id}
        class="kb-input"
        aria-label={props.label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open().length > 0}
        aria-controls={listId}
        aria-activedescendant={open().length ? `${listId}-${active()}` : undefined}
        placeholder={props.placeholder}
        value={props.value}
        style={{ ...fieldStyle, "min-height": props.minHeight ?? "120px", resize: "vertical" }}
        onInput={(e) => {
          props.onInput(e.currentTarget.value)
          refresh()
        }}
        onClick={refresh}
        onBlur={() => setTimeout(() => setOpen([]), 120)}
        onKeyDown={(e) => {
          const list = open()
          if (!list.length) return
          if (e.key === "ArrowDown") {
            e.preventDefault()
            setActive((i) => (i + 1) % list.length)
          } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setActive((i) => (i - 1 + list.length) % list.length)
          } else if (e.key === "Tab" || e.key === "Enter") {
            e.preventDefault()
            choose(list[active()]!)
          } else if (e.key === "Escape") {
            e.preventDefault()
            e.stopPropagation()
            setOpen([])
          }
        }}
      />
      <Show when={open().length}>
        <div
          id={listId}
          role="listbox"
          aria-label="Agent mentions"
          style={{
            position: "absolute",
            left: "8px",
            top: "100%",
            "margin-top": "4px",
            "z-index": 20,
            "min-width": "180px",
            "max-height": "160px",
            overflow: "auto",
            background: layer2,
            "border-radius": "var(--radius-md, 6px)",
            "box-shadow": `0 0 0 0.5px ${border}, var(--v2-elevation-popover, 0 8px 24px rgba(0,0,0,0.35))`,
            padding: "4px",
          }}
        >
          <For each={open()}>
            {(name, i) => (
              <div
                id={`${listId}-${i()}`}
                role="option"
                class="kb-option kb-row"
                aria-selected={i() === active()}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(name)
                }}
                style={{ padding: "4px 8px", "border-radius": "4px", color: text, ...font.body }}
              >
                @{name}
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}
