import { describe, expect, it } from "vitest";
import { checklistProgress, dueStatus, isMyTask, labelTone, mentionTag, positionForDrop, splitMentions } from "./tasks";
import type { Task } from "./types";

const task = (id: string, position: number, extra: Partial<Task> = {}): Task => ({
  id, company_id: "c", column_id: "col", title: id, description: "", position, member_ids: [], labels: [],
  due_date: null, waiting_on: null, checklists: [], created_by: null, created_at: "", updated_at: "", ...extra
});

describe("positionForDrop", () => {
  const col = [task("a", 1), task("b", 2), task("c", 3)];

  it("puts a card at the end of a column, or first in an empty one", () => {
    expect(positionForDrop(col, "x", null)).toBe(4);
    expect(positionForDrop([], "x", null)).toBe(1);
  });

  it("puts a card between its neighbours, or before the first", () => {
    expect(positionForDrop(col, "x", "b")).toBe(1.5);
    expect(positionForDrop(col, "x", "a")).toBe(0);
  });

  it("ignores the moving card itself when reordering in its own column", () => {
    expect(positionForDrop(col, "a", "c")).toBe(2.5);
    expect(positionForDrop(col, "c", null)).toBe(3);
  });
});

describe("checklistProgress", () => {
  it("counts done items over every checklist", () => {
    expect(checklistProgress([
      { id: "1", title: "Gravação", items: [{ id: "i1", text: "Roteiro", done: true }, { id: "i2", text: "Gravar", done: false }] },
      { id: "2", title: "Edição", items: [{ id: "i3", text: "Cortes", done: true }] }
    ])).toEqual({ done: 2, total: 3 });
    expect(checklistProgress([])).toEqual({ done: 0, total: 0 });
  });
});

describe("isMyTask", () => {
  it("is mine when I'm a member or it waits on me", () => {
    expect(isMyTask(task("a", 1, { member_ids: ["u1", "u2"] }), "u2")).toBe(true);
    expect(isMyTask(task("a", 1, { waiting_on: "u3" }), "u3")).toBe(true);
    expect(isMyTask(task("a", 1, { member_ids: ["u1"] }), "u9")).toBe(false);
    expect(isMyTask(task("a", 1, { member_ids: ["u1"] }), null)).toBe(false);
  });
});

describe("dueStatus", () => {
  it("classifies a due date against today", () => {
    expect(dueStatus(null, "2026-12-14")).toBeNull();
    expect(dueStatus("2026-12-13", "2026-12-14")).toBe("overdue");
    expect(dueStatus("2026-12-14", "2026-12-14")).toBe("today");
    expect(dueStatus("2026-12-16", "2026-12-14")).toBe("soon");
    expect(dueStatus("2026-12-20", "2026-12-14")).toBe("later");
  });
});

describe("labels and mentions", () => {
  it("gives a label the same colour regardless of case and spacing", () => {
    expect(labelTone(" Vídeo ")).toBe(labelTone("vídeo"));
  });

  it("cuts @mentions out of a comment", () => {
    expect(splitMentions("Aguardando @Pedro gravar o vídeo")).toEqual([
      { text: "Aguardando ", mention: false }, { text: "@Pedro", mention: true }, { text: " gravar o vídeo", mention: false }
    ]);
    expect(mentionTag("Nathalie Fialho")).toBe("@Nathalie");
  });
});
