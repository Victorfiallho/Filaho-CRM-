import { useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Hourglass, Plus, Send, Trash2, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import Select from "./Select";
import { useNotes } from "../data/hooks";
import { deleteNote, insertNote } from "../data/notes";
import { deleteTask, updateTask } from "../data/tasks";
import { formatDateTime, initials, uid } from "../domain/format";
import { LABEL_SUGGESTIONS, checklistProgress, labelTone, mentionTag, splitMentions } from "../domain/tasks";
import type { AppUser, Task, TaskChecklist, TaskColumn } from "../domain/types";
import { useT } from "../i18n/I18nContext";
import { errorMessage } from "../lib/errorMessage";
import { toastError } from "../lib/toast";
import { useConfirm } from "../state/ConfirmContext";

// One card of the Tasks board. Fields are a local draft saved with "Save";
// comments (notes, entity_type "task") post at once.
export default function TaskModal({ companyId, task, columns, users, meId, onClose }: {
  companyId: string; task: Task; columns: TaskColumn[]; users: AppUser[]; meId: string | null; onClose: () => void;
}) {
  const { t, locale } = useT();
  const { confirm } = useConfirm();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Task>(() => structuredClone(task));
  const [saving, setSaving] = useState(false);
  const [labelInput, setLabelInput] = useState("");
  const [newItem, setNewItem] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const [posting, setPosting] = useState(false);
  const { data: comments = [] } = useNotes(companyId, "task", task.id);
  const userName = new Map(users.map(u => [u.id, u.name]));
  const dirty = JSON.stringify(draft) !== JSON.stringify(task);
  const set = (patch: Partial<Task>) => setDraft(d => ({ ...d, ...patch }));
  const setChecklist = (id: string, fn: (c: TaskChecklist) => TaskChecklist) =>
    setDraft(d => ({ ...d, checklists: d.checklists.map(c => (c.id === id ? fn(c) : c)) }));
  const refreshComments = () => {
    queryClient.invalidateQueries({ queryKey: ["notes", companyId, "task", task.id] });
    queryClient.invalidateQueries({ queryKey: ["task_comment_counts", companyId] });
  };

  async function close() {
    if (dirty && !(await confirm({ message: t("tasks.discardChanges"), danger: true }))) return;
    onClose();
  }

  async function save() {
    if (!draft.title.trim()) { toastError(t("tasks.titleRequired")); return; }
    setSaving(true);
    try {
      const { title, description, column_id, member_ids, labels, due_date, waiting_on, checklists } = draft;
      await updateTask(task.id, companyId, { title: title.trim(), description, column_id, member_ids, labels, due_date: due_date || null, waiting_on, checklists });
      await queryClient.invalidateQueries({ queryKey: ["tasks", companyId] });
      onClose();
    } catch (error) {
      toastError(errorMessage(error, t("tasks.saveError")));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!(await confirm({ message: t("tasks.confirmDeleteCard", { name: task.title }), danger: true }))) return;
    try {
      await deleteTask(task.id, companyId);
      queryClient.invalidateQueries({ queryKey: ["tasks", companyId] });
      onClose();
    } catch (error) {
      toastError(errorMessage(error, t("tasks.saveError")));
    }
  }

  function addLabel(raw: string) {
    const label = raw.trim();
    setLabelInput("");
    if (label && !draft.labels.some(l => l.toLowerCase() === label.toLowerCase())) set({ labels: [...draft.labels, label] });
  }

  function addItem(checklistId: string) {
    const text = (newItem[checklistId] || "").trim();
    if (!text) return;
    setChecklist(checklistId, c => ({ ...c, items: [...c.items, { id: uid("item"), text, done: false }] }));
    setNewItem(n => ({ ...n, [checklistId]: "" }));
  }

  async function postComment() {
    if (!comment.trim()) return;
    setPosting(true);
    try {
      await insertNote({ company_id: companyId, entity_type: "task", entity_id: task.id, body: comment.trim(), user_id: meId });
      setComment("");
      refreshComments();
    } catch (error) {
      toastError(errorMessage(error, t("tasks.commentError")));
    } finally {
      setPosting(false);
    }
  }

  async function removeComment(id: string) {
    if (!(await confirm({ message: t("tasks.confirmDeleteComment"), danger: true }))) return;
    try {
      await deleteNote(id, companyId);
      refreshComments();
    } catch (error) {
      toastError(errorMessage(error, t("tasks.commentError")));
    }
  }

  const progress = checklistProgress(draft.checklists);

  return createPortal(
    <div className="modal-bg" onClick={close}>
      <section className="modal task-modal" role="dialog" aria-modal="true" aria-label={draft.title || t("tasks.cardTitle")} onClick={e => e.stopPropagation()}>
        <div className="modal-h">
          <input className="task-title-input" value={draft.title} onChange={e => set({ title: e.target.value })} aria-label={t("tasks.cardTitle")} />
          <button className="round-btn" onClick={close} aria-label={t("tasks.close")}><X aria-hidden="true" /></button>
        </div>

        <div className="modal-b">
          <div className="task-fields">
            <div className="field">
              <span className="field-label">{t("tasks.column")}</span>
              <Select value={draft.column_id} onChange={v => set({ column_id: v })} options={columns.map(c => ({ value: c.id, label: c.name }))} aria-label={t("tasks.column")} />
            </div>
            <label className="field">
              <span className="field-label">{t("tasks.dueDate")}</span>
              <input type="date" value={draft.due_date || ""} onChange={e => set({ due_date: e.target.value || null })} />
            </label>
            <div className="field">
              <span className="field-label task-field-icon"><Hourglass aria-hidden="true" />{t("tasks.waitingField")}</span>
              <Select
                value={draft.waiting_on || ""}
                onChange={v => set({ waiting_on: v || null })}
                aria-label={t("tasks.waitingField")}
                options={[{ value: "", label: t("tasks.waitingNobody") }, ...users.map(u => ({ value: u.id, label: u.name }))]}
              />
            </div>
          </div>
          {draft.waiting_on && <p className="sub task-hint">{t("tasks.waitingHint", { name: userName.get(draft.waiting_on) || "" })}</p>}

          <div className="field">
            <span className="field-label">{t("tasks.members")}</span>
            <div className="task-chip-row">
              {users.map(u => {
                const on = draft.member_ids.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    className={`task-member-toggle${on ? " on" : ""}`}
                    aria-pressed={on}
                    onClick={() => set({ member_ids: on ? draft.member_ids.filter(id => id !== u.id) : [...draft.member_ids, u.id] })}
                  >
                    <span className={`lead-avatar tone-${labelTone(u.name)}`} aria-hidden="true">{initials(u.name)}</span>{u.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <span className="field-label">{t("tasks.labels")}</span>
            <div className="task-chip-row">
              {draft.labels.map(l => (
                <span key={l} className={`task-label tone-${labelTone(l)}`}>
                  {l}
                  <button type="button" onClick={() => set({ labels: draft.labels.filter(x => x !== l) })} aria-label={t("tasks.removeLabel", { name: l })}><X aria-hidden="true" /></button>
                </span>
              ))}
              <input
                className="task-inline-input"
                list="task-label-suggestions"
                value={labelInput}
                placeholder={t("tasks.addLabel")}
                aria-label={t("tasks.addLabel")}
                onChange={e => setLabelInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addLabel(labelInput); } }}
                onBlur={() => addLabel(labelInput)}
              />
              <datalist id="task-label-suggestions">
                {LABEL_SUGGESTIONS.filter(s => !draft.labels.includes(s)).map(s => <option key={s} value={s} />)}
              </datalist>
            </div>
          </div>

          <label className="field">
            <span className="field-label">{t("tasks.description")}</span>
            <textarea rows={4} value={draft.description} placeholder={t("tasks.descriptionPlaceholder")} onChange={e => set({ description: e.target.value })} />
          </label>

          <div className="field">
            <span className="field-label task-field-icon">
              <CheckSquare aria-hidden="true" />{t("tasks.checklists")}{progress.total > 0 && ` · ${progress.done}/${progress.total}`}
            </span>
            {draft.checklists.map(c => (
              <div key={c.id} className="task-checklist">
                <div className="task-checklist-h">
                  <input className="task-inline-input task-checklist-title" value={c.title} aria-label={t("tasks.checklistTitle")} onChange={e => setChecklist(c.id, x => ({ ...x, title: e.target.value }))} />
                  <button type="button" className="round-btn small danger" onClick={() => set({ checklists: draft.checklists.filter(x => x.id !== c.id) })} aria-label={t("tasks.deleteChecklist")} title={t("tasks.deleteChecklist")}><Trash2 aria-hidden="true" /></button>
                </div>
                {c.items.map(item => (
                  <div key={item.id} className={`task-check-item${item.done ? " done" : ""}`}>
                    <input
                      type="checkbox"
                      checked={item.done}
                      aria-label={item.text}
                      onChange={e => setChecklist(c.id, x => ({ ...x, items: x.items.map(i => (i.id === item.id ? { ...i, done: e.target.checked } : i)) }))}
                    />
                    <span>{item.text}</span>
                    <button type="button" className="round-btn small" onClick={() => setChecklist(c.id, x => ({ ...x, items: x.items.filter(i => i.id !== item.id) }))} aria-label={t("tasks.removeItem")} title={t("tasks.removeItem")}><X aria-hidden="true" /></button>
                  </div>
                ))}
                <div className="task-check-add">
                  <input
                    className="task-inline-input"
                    value={newItem[c.id] || ""}
                    placeholder={t("tasks.addItem")}
                    aria-label={t("tasks.addItem")}
                    onChange={e => setNewItem(n => ({ ...n, [c.id]: e.target.value }))}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addItem(c.id); } }}
                  />
                  <button type="button" className="btn ghost slim" onClick={() => addItem(c.id)}><Plus aria-hidden="true" />{t("tasks.add")}</button>
                </div>
              </div>
            ))}
            <div>
              <button type="button" className="btn ghost slim" onClick={() => set({ checklists: [...draft.checklists, { id: uid("chk"), title: t("tasks.checklistDefault"), items: [] }] })}>
                <Plus aria-hidden="true" />{t("tasks.addChecklist")}
              </button>
            </div>
          </div>

          <div className="field">
            <span className="field-label">{t("tasks.comments")}</span>
            <textarea rows={2} value={comment} placeholder={t("tasks.commentPlaceholder")} aria-label={t("tasks.comment")} onChange={e => setComment(e.target.value)} />
            <div className="task-comment-actions">
              <span className="task-chip-row">
                {users.map(u => (
                  <button key={u.id} type="button" className="chip task-mention" onClick={() => setComment(c => `${c}${c && !c.endsWith(" ") ? " " : ""}${mentionTag(u.name)} `)}>
                    {mentionTag(u.name)}
                  </button>
                ))}
              </span>
              <button type="button" className="btn slim" onClick={postComment} disabled={posting || !comment.trim()}><Send aria-hidden="true" />{t("tasks.comment")}</button>
            </div>
            <div className="record-note-list">
              {comments.length === 0 && <p className="sub">{t("tasks.noComments")}</p>}
              {comments.map(n => (
                <div className="record-note" key={n.id}>
                  <p>{splitMentions(n.body).map((part, i) => (part.mention ? <b key={i} className="task-mention-text">{part.text}</b> : <span key={i}>{part.text}</span>))}</p>
                  <div className="record-note-meta">
                    <span className="sub">{userName.get(n.user_id || "") || t("tasks.someone")} · {formatDateTime(n.created_at, locale)}</span>
                    <button className="round-btn danger small" type="button" onClick={() => removeComment(n.id)} aria-label={t("tasks.deleteComment")} title={t("tasks.deleteComment")}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-f between">
          <button className="btn ghost danger" onClick={remove}><Trash2 aria-hidden="true" />{t("tasks.deleteCard")}</button>
          <div className="inline-actions">
            <button className="btn ghost" onClick={close} disabled={saving}>{t("tasks.cancel")}</button>
            <button className="btn" onClick={save} disabled={saving || !dirty}>{saving ? t("tasks.saving") : t("tasks.save")}</button>
          </div>
        </div>
      </section>
    </div>,
    document.getElementById("modal-root")!
  );
}
