// Tasks board rows (migration 2026-12-14_26). Every write is scoped to the
// company like the other data/* modules; RLS enforces membership.
import { now, uid } from "../domain/format";
import type { Task, TaskColumn } from "../domain/types";
import { supabase } from "../lib/supabaseClient";

export async function listTaskColumns(companyId: string): Promise<TaskColumn[]> {
  const { data, error } = await supabase.from("task_columns").select("id, company_id, name, position").eq("company_id", companyId).order("position");
  if (error) throw error;
  return (data || []) as TaskColumn[];
}

export async function insertTaskColumns(companyId: string, rows: { name: string; position: number }[]): Promise<void> {
  const { error } = await supabase.from("task_columns").insert(rows.map(r => ({ id: uid("tcol"), company_id: companyId, ...r })));
  if (error) throw error;
}

export async function updateTaskColumn(id: string, companyId: string, patch: Partial<Pick<TaskColumn, "name" | "position">>): Promise<void> {
  const { error } = await supabase.from("task_columns").update(patch).eq("id", id).eq("company_id", companyId);
  if (error) throw error;
}

export async function deleteTaskColumn(id: string, companyId: string): Promise<void> {
  const { error } = await supabase.from("task_columns").delete().eq("id", id).eq("company_id", companyId);
  if (error) throw error;
}

export async function listTasks(companyId: string): Promise<Task[]> {
  const { data, error } = await supabase.from("tasks").select("*").eq("company_id", companyId).order("position");
  if (error) throw error;
  return (data || []) as Task[];
}

export async function insertTask(row: Omit<Task, "id" | "created_at" | "updated_at">): Promise<Task> {
  const { data, error } = await supabase.from("tasks").insert({ id: uid("task"), ...row }).select().single();
  if (error) throw error;
  return data as Task;
}

export async function updateTask(id: string, companyId: string, patch: Partial<Task>): Promise<void> {
  const { error } = await supabase.from("tasks").update({ ...patch, updated_at: now() }).eq("id", id).eq("company_id", companyId);
  if (error) throw error;
}

export async function deleteTask(id: string, companyId: string): Promise<void> {
  const { error } = await supabase.from("tasks").delete().eq("id", id).eq("company_id", companyId);
  if (error) throw error;
}

// Comment count per task, for the card badges: one query for the board.
export async function countTaskComments(companyId: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.from("notes").select("entity_id").eq("company_id", companyId).eq("entity_type", "task");
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const r of data || []) counts[r.entity_id] = (counts[r.entity_id] || 0) + 1;
  return counts;
}
