// Board settings: columns (add, rename, reorder, delete with a target, WIP, done) and custom field definitions.
import { For, Show, createSignal } from "solid-js"
import { CHOICE_TYPES } from "../board"
import { type Column, type CustomFieldDef, FIELD_TYPE_LABEL, FIELD_TYPES, type FieldType } from "../model"
import type { Controller } from "./controller"
import { border, Field, fieldStyle, faint, font, HeaderBar, muted, Section, text } from "./theme"

export function SettingsView(props: { c: Controller; onBack: () => void }) {
  const c = props.c
  return (
    <div style={{ display: "flex", "flex-direction": "column", flex: 1, "min-height": 0 }}>
      <HeaderBar ctx={c.ctx} back={props.onBack} title="Board settings" meta="Columns, WIP limits and custom fields for this project" />
      <div style={{ flex: 1, overflow: "auto", padding: "0 12px 12px" }}>
        <Columns c={c} />
        <Fields c={c} />
      </div>
    </div>
  )
}

function Columns(props: { c: Controller }) {
  const c = props.c
  const [name, setName] = createSignal("")
  const [position, setPosition] = createSignal("end")
  const add = async () => {
    const cols = c.board().columns
    const index = position() === "end" ? cols.length : cols.findIndex((col) => col.id === position()) + 1
    if (await c.commit({ kind: "addColumn", name: name(), index }, { success: "Column added" })) setName("")
  }
  return (
    <Section title="Columns">
      <div style={{ display: "flex", "flex-direction": "column" }}>
        <For each={c.board().columns}>{(column, i) => <ColumnRow c={c} column={column} index={i()} />}</For>
      </div>
      <div style={{ display: "flex", gap: "8px", "align-items": "flex-end", "flex-wrap": "wrap" }}>
        <div style={{ flex: 1, "min-width": "160px" }}>
          <Field label="New column">
            <c.ctx.ui.TextInput class="kb-field" label="New column name" placeholder="Blocked" value={name()} onInput={setName} onSubmit={add} />
          </Field>
        </div>
        <div style={{ width: "170px" }}>
          <Field label="Position">
            <c.ctx.ui.Select
              label="Position"
              value={position()}
              onChange={setPosition}
              options={[
                { value: "end", label: "At the end" },
                ...c.board().columns.map((col) => ({ value: col.id, label: `After ${col.name}` })),
              ]}
            />
          </Field>
        </div>
        <c.ctx.ui.Button variant="contrast" icon="plus" disabled={!name().trim()} onClick={add}>
          Add column
        </c.ctx.ui.Button>
      </div>
    </Section>
  )
}

function ColumnRow(props: { c: Controller; column: Column; index: number }) {
  const c = props.c
  const [name, setName] = createSignal(props.column.name)
  const [wip, setWip] = createSignal(props.column.wipLimit === null ? "" : String(props.column.wipLimit))
  const count = () => c.board().cards.filter((card) => card.columnId === props.column.id).length
  const saveName = async () => {
    if (name().trim() === props.column.name) return
    if (!(await c.commit({ kind: "updateColumn", id: props.column.id, patch: { name: name() } }, { success: "Column renamed" }))) setName(props.column.name)
  }
  const saveWip = async () => {
    const value = wip().trim() ? Number(wip()) : null
    if (value === props.column.wipLimit) return
    if (!(await c.commit({ kind: "updateColumn", id: props.column.id, patch: { wipLimit: value } }, { success: value === null ? "WIP limit cleared" : "WIP limit set" }))) {
      setWip(props.column.wipLimit === null ? "" : String(props.column.wipLimit))
    }
  }
  const remove = async () => {
    const others = c.board().columns.filter((col) => col.id !== props.column.id)
    if (!others.length) {
      c.ctx.toast.show({ variant: "error", title: "A board needs at least one column." })
      return
    }
    let target: string | undefined = others[0]!.id
    if (count()) {
      target = await c.ctx.dialogs.select({
        title: `Move ${count()} card${count() === 1 ? "" : "s"} from ${props.column.name} to…`,
        options: others.map((col) => ({ value: col.id, title: col.name })),
      })
      if (!target) return
    }
    const ok = await c.ctx.dialogs.confirm({
      title: `Delete ${props.column.name}?`,
      description: count() ? `Its cards move to ${others.find((col) => col.id === target)?.name}.` : "It has no cards.",
      confirm: "Delete",
      danger: true,
    })
    if (ok) await c.commit({ kind: "deleteColumn", id: props.column.id, targetId: target! }, { undo: "Column deleted" })
  }
  return (
    <div style={{ display: "flex", gap: "8px", "align-items": "center", padding: "6px 0", "border-bottom": `0.5px solid ${border}`, "flex-wrap": "wrap" }}>
      <div style={{ flex: 1, "min-width": "140px" }}>
        <c.ctx.ui.TextInput class="kb-field" label={`Name of column ${props.index + 1}`} value={name()} onInput={setName} onSubmit={saveName} />
      </div>
      <input
        class="kb-input"
        type="number"
        min="1"
        aria-label={`WIP limit for ${props.column.name}`}
        placeholder="No WIP"
        value={wip()}
        onInput={(e) => setWip(e.currentTarget.value)}
        onBlur={saveWip}
        onKeyDown={(e) => e.key === "Enter" && saveWip()}
        style={{ ...fieldStyle, width: "88px" }}
      />
      <c.ctx.ui.Switch
        label="Done"
        checked={props.column.done}
        onChange={(done: boolean) => void c.commit({ kind: "updateColumn", id: props.column.id, patch: { done } }, { quiet: true })}
      />
      <span style={{ color: faint, ...font.meta, width: "52px" }}>{count()} cards</span>
      <c.ctx.ui.IconButton
        icon="chevron-left"
        size="small"
        label={`Move ${props.column.name} left`}
        disabled={props.index === 0}
        onClick={() => void c.commit({ kind: "moveColumn", id: props.column.id, index: props.index - 1 }, { quiet: true })}
      />
      <c.ctx.ui.IconButton
        icon="chevron-right"
        size="small"
        label={`Move ${props.column.name} right`}
        disabled={props.index === c.board().columns.length - 1}
        onClick={() => void c.commit({ kind: "moveColumn", id: props.column.id, index: props.index + 1 }, { quiet: true })}
      />
      <c.ctx.ui.IconButton icon="trash" size="small" label={`Delete ${props.column.name}`} onClick={() => void remove()} />
      <Show when={name().trim() !== props.column.name}>
        <c.ctx.ui.Button size="small" onClick={saveName}>
          Rename
        </c.ctx.ui.Button>
      </Show>
    </div>
  )
}

function Fields(props: { c: Controller }) {
  const c = props.c
  const [name, setName] = createSignal("")
  const [type, setType] = createSignal<FieldType>("text")
  const [options, setOptions] = createSignal("")
  const [formula, setFormula] = createSignal("")
  const add = async () => {
    const ok = await c.commit(
          { kind: "addField", def: {
            name: name(),
            type: type(),
            ...(CHOICE_TYPES.includes(type()) ? { options: options().split(",") } : {}),
            ...(formula().trim() ? { formula: formula() } : {}),
          } },
      { success: "Field added" },
    )
    if (ok) {
      setName("")
      setOptions("")
      setFormula("")
    }
  }
  return (
    <Section title="Custom fields">
      <For each={c.board().customFieldDefs} fallback={<div style={{ color: faint, ...font.body }}>No custom fields.</div>}>
        {(def) => <FieldRow c={c} def={def} />}
      </For>
      <div style={{ display: "grid", "grid-template-columns": "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px", "align-items": "end" }}>
        <Field label="Field name">
          <c.ctx.ui.TextInput class="kb-field" label="Field name" placeholder="Release date" value={name()} onInput={setName} />
        </Field>
        <Field label="Type">
          <c.ctx.ui.Select label="Field type" value={type()} onChange={(v: FieldType) => setType(v)} options={FIELD_TYPES.map((t) => ({ value: t, label: FIELD_TYPE_LABEL[t] }))} />
        </Field>
        <Show when={CHOICE_TYPES.includes(type())}>
          <Field label="Options" hint="Comma separated">
            <c.ctx.ui.TextInput class="kb-field" label="Options" placeholder="EMEA, AMER" value={options()} onInput={setOptions} />
          </Field>
        </Show>
        <Show when={type() === "date" || type() === "text"}>
          <Field label="Formula" hint='Optional, e.g. "due + 3 days"'>
            <c.ctx.ui.TextInput class="kb-field" label="Formula" placeholder="due + 3 days" value={formula()} onInput={setFormula} />
          </Field>
        </Show>
        <div>
          <c.ctx.ui.Button icon="plus" disabled={!name().trim()} onClick={add}>
            Add field
          </c.ctx.ui.Button>
        </div>
      </div>
    </Section>
  )
}

function FieldRow(props: { c: Controller; def: CustomFieldDef }) {
  const c = props.c
  const [name, setName] = createSignal(props.def.name)
  const [options, setOptions] = createSignal((props.def.options ?? []).join(", "))
  const [formula, setFormula] = createSignal(props.def.formula ?? "")
  const dirty = () =>
    name().trim() !== props.def.name || options() !== (props.def.options ?? []).join(", ") || formula().trim() !== (props.def.formula ?? "")
  const save = () =>
    void c.commit(
        { kind: "updateField", id: props.def.id, patch: {
          name: name(),
          ...(CHOICE_TYPES.includes(props.def.type) ? { options: options().split(",") } : {}),
          formula: formula(),
        } },
      { success: "Field updated" },
    )
  const remove = async () => {
    const ok = await c.ctx.dialogs.confirm({
      title: `Remove ${props.def.name}?`,
      description: "Its value is removed from every card.",
      confirm: "Remove",
      danger: true,
    })
    if (ok) await c.commit({ kind: "removeField", id: props.def.id }, { undo: "Field removed" })
  }
  return (
    <div style={{ display: "flex", gap: "8px", "align-items": "center", padding: "6px 0", "border-bottom": `0.5px solid ${border}`, "flex-wrap": "wrap" }}>
      <div style={{ flex: 1, "min-width": "140px" }}>
        <c.ctx.ui.TextInput class="kb-field" label={`Name of field ${props.def.name}`} value={name()} onInput={setName} />
      </div>
      <span style={{ color: muted, ...font.meta, width: "92px" }}>{FIELD_TYPE_LABEL[props.def.type]}</span>
      <Show when={CHOICE_TYPES.includes(props.def.type)}>
        <div style={{ flex: 1, "min-width": "140px" }}>
          <c.ctx.ui.TextInput class="kb-field" label={`Options of ${props.def.name}`} value={options()} onInput={setOptions} />
        </div>
      </Show>
      <Show when={props.def.formula !== undefined || props.def.type === "date" || props.def.type === "text"}>
        <div style={{ flex: 1, "min-width": "140px" }}>
          <c.ctx.ui.TextInput class="kb-field" label={`Formula of ${props.def.name}`} placeholder="No formula" value={formula()} onInput={setFormula} />
        </div>
      </Show>
      <Show when={dirty()}>
        <c.ctx.ui.Button size="small" onClick={save}>
          Save
        </c.ctx.ui.Button>
      </Show>
      <c.ctx.ui.IconButton icon="trash" size="small" label={`Remove ${props.def.name}`} onClick={() => void remove()} />
    </div>
  )
}
