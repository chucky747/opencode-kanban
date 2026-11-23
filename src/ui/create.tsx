// New card dialog (Ingenium TaskCreateModal), opened from the header, a column, /card and the location menu.
import { createSignal } from "solid-js"
import { createCard } from "../board"
import { ISSUE_TYPE_LABEL, ISSUE_TYPES, PRIORITIES, PRIORITY_LABEL, type IssueType, type Priority } from "../model"
import { notifyForChange } from "../notifications"
import type { Controller } from "./controller"
import { errorText } from "./controller"
import { announce } from "./notify"
import { fieldStyle, Field } from "./theme"

export function openCreateDialog(c: Controller, initial?: { title?: string; columnId?: string; parentId?: string }) {
  if (!c.ready()) {
    c.ctx.toast.show({ variant: "error", title: "The board is still loading" })
    return
  }
  c.ctx.dialogs.open((dialog: { close(): void }) => {
    const board = c.board()
    const [title, setTitle] = createSignal(initial?.title ?? "")
    const [columnId, setColumnId] = createSignal(initial?.columnId ?? board.columns[0]?.id ?? "")
    const [assignee, setAssignee] = createSignal("")
    const [priority, setPriority] = createSignal<Priority>("none")
    const [issueType, setIssueType] = createSignal<IssueType>("task")
    const [dueDate, setDueDate] = createSignal("")
    const [estimate, setEstimate] = createSignal("")
    const [description, setDescription] = createSignal("")
    const [error, setError] = createSignal<string>()
    const [busy, setBusy] = createSignal(false)

    const submit = () => {
      if (!title().trim()) {
        setError("A card needs a title.")
        return
      }
      const minutes = estimate().trim() ? Number(estimate()) : null
      if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0)) {
        setError("The estimate is a number of minutes.")
        return
      }
      setBusy(true)
      let created: string | undefined
      const before = c.board()
      try {
        const result = c.commit(
          (b) => {
            const r = createCard(
              b,
              {
                title: title(),
                columnId: columnId(),
                assignee: assignee(),
                priority: priority(),
                issueType: issueType(),
                dueDate: dueDate() || null,
                estimateMinutes: minutes,
                description: description(),
                parentId: initial?.parentId ?? null,
              },
              c.env(),
            )
            created = r.card.id
            return notifyForChange(r.board, undefined, r.card, c.env())
          },
          { success: "Card created" },
        )
        announce(c, before, result)
        if (result && created) dialog.close()
      } catch (err) {
        setError(errorText(err))
      } finally {
        setBusy(false)
      }
    }

    return (
      <c.ctx.ui.Dialog
        title="New card"
        description="Adds a card to this project's board."
        size="large"
        footer={
          <div style={{ display: "flex", "justify-content": "flex-end", gap: "8px", width: "100%" }}>
            <c.ctx.ui.Button variant="ghost" onClick={dialog.close}>
              Cancel
            </c.ctx.ui.Button>
            <c.ctx.ui.Button variant="contrast" busy={busy()} onClick={submit}>
              Create card
            </c.ctx.ui.Button>
          </div>
        }
      >
        <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "16px 12px" }}>
          <div style={{ "grid-column": "1 / -1" }}>
            <Field label="Title" error={error()}>
              <c.ctx.ui.TextInput
                class="kb-field"
                label="Title"
                size="large"
                autofocus
                value={title()}
                invalid={!!error() && !title().trim()}
                placeholder="Task title"
                onInput={(v: string) => {
                  setTitle(v)
                  setError(undefined)
                }}
                onSubmit={submit}
              />
            </Field>
          </div>
          <Field label="Status">
            <c.ctx.ui.Select
              label="Status"
              value={columnId()}
              onChange={setColumnId}
              options={board.columns.map((col) => ({ value: col.id, label: col.name }))}
            />
          </Field>
          <Field label="Assignee">
            <c.ctx.ui.TextInput class="kb-field" label="Assignee" value={assignee()} placeholder="Unassigned" onInput={setAssignee} />
          </Field>
          <Field label="Priority">
            <c.ctx.ui.Select
              label="Priority"
              value={priority()}
              onChange={(v: Priority) => setPriority(v)}
              options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
            />
          </Field>
          <Field label="Type">
            <c.ctx.ui.Select
              label="Type"
              value={issueType()}
              onChange={(v: IssueType) => setIssueType(v)}
              options={ISSUE_TYPES.map((t) => ({ value: t, label: ISSUE_TYPE_LABEL[t] }))}
            />
          </Field>
          <Field label="Due date" for="kb-create-due">
            <input
              id="kb-create-due"
              type="date"
              class="kb-input"
              style={fieldStyle}
              value={dueDate()}
              onInput={(e) => setDueDate(e.currentTarget.value)}
            />
          </Field>
          <Field label="Estimate (minutes)" for="kb-create-estimate">
            <input
              id="kb-create-estimate"
              type="number"
              min="0"
              class="kb-input"
              style={fieldStyle}
              placeholder="min"
              value={estimate()}
              onInput={(e) => setEstimate(e.currentTarget.value)}
            />
          </Field>
          <div style={{ "grid-column": "1 / -1" }}>
            <Field label="Description" for="kb-create-description">
              <textarea
                id="kb-create-description"
                class="kb-input"
                style={{ ...fieldStyle, "min-height": "96px", resize: "vertical" }}
                placeholder="Task description..."
                value={description()}
                onInput={(e) => setDescription(e.currentTarget.value)}
              />
            </Field>
          </div>
        </div>
      </c.ctx.ui.Dialog>
    )
  })
}
