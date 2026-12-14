// Pure rules of the Tasks board (pages/Tasks.tsx): card order, checklist
// progress, whose card it is, due status and label colours.
import { TONES, type Tone } from "./visual";
import type { Task, TaskChecklist } from "./types";

// A first board for a marketing team; every column can be renamed, moved or
// deleted afterwards.
export const DEFAULT_TASK_COLUMNS = ["Ideias", "Roteiro / Copy", "Gravação", "Edição", "Aprovação", "Aguardando", "Agendado", "Publicado"];

// Offered while typing a label; any other text works too.
export const LABEL_SUGGESTIONS = ["Vídeo", "Post Instagram", "Google Meu Negócio", "Criativo (anúncio)", "Copy", "Roteiro", "Tráfego", "Urgente"];

export const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

// Position for a card dropped into a column, before `beforeId` (or at the end
// when it's null/absent). Midpoints, so only the moved card is written.
// ponytail: float midpoints lose precision after ~50 drops in the same gap;
// renumber the column then if it ever matters.
export function positionForDrop(columnTasks: Task[], movingId: string, beforeId: string | null): number {
  const others = columnTasks.filter(t => t.id !== movingId).sort(byPosition);
  const idx = beforeId ? others.findIndex(t => t.id === beforeId) : -1;
  if (idx === -1) return others.length ? others[others.length - 1].position + 1 : 1;
  const prev = idx > 0 ? others[idx - 1].position : others[idx].position - 2;
  return (prev + others[idx].position) / 2;
}

export function checklistProgress(checklists: TaskChecklist[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const c of checklists || []) for (const i of c.items || []) { total += 1; if (i.done) done += 1; }
  return { done, total };
}

// "Mine" = I'm on the card or it's waiting on me.
export function isMyTask(task: Task, userId: string | null | undefined): boolean {
  return Boolean(userId) && (task.member_ids.includes(userId!) || task.waiting_on === userId);
}

export type DueStatus = "overdue" | "today" | "soon" | "later";

// `today` is a local YYYY-MM-DD (jobFilters.localToday()); "soon" = next 2 days.
export function dueStatus(due: string | null | undefined, today: string): DueStatus | null {
  if (!due) return null;
  if (due < today) return "overdue";
  if (due === today) return "today";
  const days = (Date.parse(due) - Date.parse(today)) / 86_400_000;
  return days <= 2 ? "soon" : "later";
}

// Same label, same colour, on every card and every screen.
export function labelTone(label: string): Tone {
  let h = 0;
  for (const ch of label.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

// A comment cut into plain text and "@Name" mentions, for highlighting.
export function splitMentions(body: string): { text: string; mention: boolean }[] {
  return body.split(/(@[\p{L}\d_]+)/u).filter(Boolean).map(text => ({ text, mention: text.startsWith("@") }));
}

// "@Pedro" for a user: the first name, which is what people type.
export const mentionTag = (name: string) => `@${name.trim().split(/\s+/)[0] || name}`;
