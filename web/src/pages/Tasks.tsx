import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CalendarClock, CheckSquare, Hourglass, MessageSquare, Plus, SquareKanban, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import EmptyState from "../components/EmptyState";
import PageSkeleton from "../components/PageSkeleton";
import SearchField from "../components/SearchField";
import Select from "../components/Select";
import TaskModal from "../components/TaskModal";
import { deleteTaskColumn, insertTask, insertTaskColumns, updateTask, updateTaskColumn } from "../data/tasks";
import { useCurrentAppUser, useTaskColumns, useTaskCommentCounts, useTasks, useUsers } from "../data/hooks";
import { formatDay, initials } from "../domain/format";
import { localToday } from "../domain/jobFilters";
import { filterRowsBySearch } from "../domain/search";
import { DEFAULT_TASK_COLUMNS, byPosition, checklistProgress, dueStatus, isMyTask, labelTone, positionForDrop } from "../domain/tasks";
import { TONES } from "../domain/visual";
import type { Task, TaskColumn } from "../domain/types";
import { useT } from "../i18n/I18nContext";
import { errorMessage } from "../lib/errorMessage";
import { toast, toastError } from "../lib/toast";
import { useLongPressDrag } from "../lib/useLongPressDrag";
import { useCompany } from "../state/CompanyContext";
import { useConfirm } from "../state/ConfirmContext";
import { useSearch } from "../state/SearchContext";

// Trello-style board for the team (marketing first): columns the company
// names itself, cards with members, labels, due date, checklists, comments
// and "waiting on <person>". Drag cards between and within columns (mouse:
// native drag and drop; touch: long-press, lib/useLongPressDrag.ts).

type DropTarget = { columnId: string; beforeId: string | null };

export default function Tasks() {
  const { activeCompanyId } = useCompany();
  const { data: columns = [], isLoading: columnsLoading } = useTaskColumns(activeCompanyId);
  const { data: allTasks = [], isLoading: tasksLoading } = useTasks(activeCompanyId);
  const { data: commentCounts = {} } = useTaskCommentCounts(activeCompanyId);
  const { data: users = [] } = useUsers();
  const { data: me } = useCurrentAppUser();
  const { searchText } = useSearch();
  const { confirm } = useConfirm();
  const queryClient = useQueryClient();
  const { t } = useT();
  const today = localToday();

  const [who, setWho] = useState("all");
  const [labelFilter, setLabelFilter] = useState("all");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ columnId: string; title: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const userName = useMemo(() => new Map(users.map(u => [u.id, u.name])), [users]);
  const sortedColumns = [...columns].sort(byPosition);
  const labels = useMemo(() => [...new Set(allTasks.flatMap(x => x.labels))].sort(), [allTasks]);
  const tasks = filterRowsBySearch(allTasks, searchText).filter(x => {
    if (labelFilter !== "all" && !x.labels.includes(labelFilter)) return false;
    if (who === "mine") return isMyTask(x, me?.id);
    if (who !== "all") return isMyTask(x, who);
    return true;
  });
  const columnTasks = (columnId: string) => tasks.filter(x => x.column_id === columnId).sort(byPosition);
  const opened = openedId ? allTasks.find(x => x.id === openedId) : undefined;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["tasks", activeCompanyId] });
    queryClient.invalidateQueries({ queryKey: ["task_columns", activeCompanyId] });
  };

  async function moveTask(taskId: string, target: DropTarget) {
    if (!activeCompanyId) return;
    const task = allTasks.find(x => x.id === taskId);
    if (!task || target.beforeId === taskId) return;
    // Positions come from every card of the column, not just the filtered view.
    const position = positionForDrop(allTasks.filter(x => x.column_id === target.columnId), taskId, target.beforeId);
    queryClient.setQueryData<Task[]>(["tasks", activeCompanyId], prev =>
      prev?.map(x => (x.id === taskId ? { ...x, column_id: target.columnId, position } : x))
    );
    try {
      await updateTask(taskId, activeCompanyId, { column_id: target.columnId, position });
    } catch (error) {
      toastError(errorMessage(error, t("tasks.moveError")));
    } finally {
      refresh();
    }
  }

  const endDrag = (target: DropTarget | null) => {
    const id = draggingId;
    setDraggingId(null);
    setDropTarget(null);
    if (id && target) moveTask(id, target);
  };

  // Touch drag: the card and column under the finger.
  const targetAt = (x: number, y: number): DropTarget | null => {
    const el = document.elementFromPoint(x, y);
    const columnId = el?.closest<HTMLElement>("[data-column-id]")?.dataset.columnId;
    if (!columnId) return null;
    return { columnId, beforeId: el?.closest<HTMLElement>("[data-task-id]")?.dataset.taskId || null };
  };

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      refresh();
    } catch (error) {
      toastError(errorMessage(error, t("tasks.saveError")));
    }
  }

  const createDefaultBoard = () => activeCompanyId && run(() =>
    insertTaskColumns(activeCompanyId, DEFAULT_TASK_COLUMNS.map((name, i) => ({ name, position: i + 1 }))));

  const addColumn = () => activeCompanyId && run(() =>
    insertTaskColumns(activeCompanyId, [{ name: t("tasks.newColumn"), position: (sortedColumns[sortedColumns.length - 1]?.position || 0) + 1 }]));

  function saveColumnName() {
    if (!activeCompanyId || !renaming) return;
    const { id, name } = renaming;
    setRenaming(null);
    if (name.trim() && name.trim() !== columns.find(c => c.id === id)?.name) run(() => updateTaskColumn(id, activeCompanyId, { name: name.trim() }));
  }

  // Swap with the neighbour: two rows written.
  function moveColumn(column: TaskColumn, dir: -1 | 1) {
    const other = sortedColumns[sortedColumns.findIndex(c => c.id === column.id) + dir];
    if (!activeCompanyId || !other) return;
    run(() => Promise.all([
      updateTaskColumn(column.id, activeCompanyId, { position: other.position }),
      updateTaskColumn(other.id, activeCompanyId, { position: column.position })
    ]));
  }

  async function removeColumn(column: TaskColumn) {
    if (!activeCompanyId) return;
    if (allTasks.some(x => x.column_id === column.id)) { toast(t("tasks.columnNotEmpty")); return; }
    if (!(await confirm({ message: t("tasks.confirmDeleteColumn", { name: column.name }), danger: true }))) return;
    run(() => deleteTaskColumn(column.id, activeCompanyId));
  }

  function submitQuickAdd() {
    if (!activeCompanyId || !quickAdd?.title.trim()) { setQuickAdd(null); return; }
    const { columnId, title } = quickAdd;
    setQuickAdd({ columnId, title: "" });
    run(() => insertTask({
      company_id: activeCompanyId, column_id: columnId, title: title.trim(), description: "",
      position: positionForDrop(allTasks.filter(x => x.column_id === columnId), "", null),
      member_ids: [], labels: [], due_date: null, waiting_on: null, checklists: [], created_by: me?.id || null
    }));
  }

  if (columnsLoading || tasksLoading) return <PageSkeleton kpis={0} cards={4} />;

  if (!columns.length) {
    return (
      <div className="view-enter">
        <EmptyState icon={SquareKanban} action={<button className="btn" onClick={createDefaultBoard}><Plus aria-hidden="true" />{t("tasks.createBoard")}</button>}>
          {t("tasks.emptyBoard")}
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="view-enter">
      <div className="filter-bar">
        <SearchField placeholder={t("tasks.search")} />
        <div className="pill-select">
          <Select value={who} onChange={setWho} aria-label={t("tasks.filterPeople")} options={[
            { value: "all", label: t("tasks.everyone") },
            { value: "mine", label: t("tasks.mine") },
            ...users.map(u => ({ value: u.id, label: u.name }))
          ]} />
        </div>
        {labels.length > 0 && (
          <div className="pill-select">
            <Select value={labelFilter} onChange={setLabelFilter} aria-label={t("tasks.filterLabel")} options={[
              { value: "all", label: t("tasks.allLabels") }, ...labels.map(l => ({ value: l, label: l }))
            ]} />
          </div>
        )}
      </div>

      <div className="board task-board" style={{ ["--board-cols" as any]: sortedColumns.length + 1 }}>
        {sortedColumns.map((column, index) => {
          const cards = columnTasks(column.id);
          const tone = TONES[index % TONES.length];
          const isTarget = dropTarget?.columnId === column.id;
          return (
            <section
              key={column.id}
              className={`board-col tone-${tone}${isTarget ? " drag-over" : ""}`}
              data-column-id={column.id}
              aria-label={`${column.name}, ${cards.length}`}
              onDragOver={e => { e.preventDefault(); if (!isTarget || dropTarget?.beforeId) setDropTarget({ columnId: column.id, beforeId: null }); }}
              onDrop={e => { e.preventDefault(); endDrag({ columnId: column.id, beforeId: null }); }}
            >
              <header className="board-col-h task-col-h">
                {renaming?.id === column.id ? (
                  <input
                    className="task-col-rename"
                    autoFocus
                    value={renaming.name}
                    aria-label={t("tasks.columnName")}
                    onChange={e => setRenaming({ id: column.id, name: e.target.value })}
                    onBlur={saveColumnName}
                    onKeyDown={e => { if (e.key === "Enter") saveColumnName(); if (e.key === "Escape") setRenaming(null); }}
                  />
                ) : (
                  <button type="button" className="board-col-name task-col-name" title={t("tasks.renameColumn")} onClick={() => setRenaming({ id: column.id, name: column.name })}>
                    {column.name}
                  </button>
                )}
                <span className="board-col-count">{cards.length}</span>
                <span className="task-col-tools">
                  <button type="button" className="round-btn small" disabled={index === 0} onClick={() => moveColumn(column, -1)} aria-label={t("tasks.moveColumnLeft")} title={t("tasks.moveColumnLeft")}><ArrowLeft aria-hidden="true" /></button>
                  <button type="button" className="round-btn small" disabled={index === sortedColumns.length - 1} onClick={() => moveColumn(column, 1)} aria-label={t("tasks.moveColumnRight")} title={t("tasks.moveColumnRight")}><ArrowRight aria-hidden="true" /></button>
                  <button type="button" className="round-btn small danger" onClick={() => removeColumn(column)} aria-label={t("tasks.deleteColumn")} title={t("tasks.deleteColumn")}><Trash2 aria-hidden="true" /></button>
                </span>
              </header>
              <div className="board-col-cards">
                {cards.map(task => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    today={today}
                    userName={userName}
                    comments={commentCounts[task.id] || 0}
                    dragging={draggingId === task.id}
                    dropBefore={isTarget && dropTarget?.beforeId === task.id}
                    onClick={() => setOpenedId(task.id)}
                    onDragStart={e => { e.dataTransfer.setData("text/plain", task.id); e.dataTransfer.effectAllowed = "move"; setDraggingId(task.id); }}
                    onDragOver={e => { e.preventDefault(); e.stopPropagation(); if (dropTarget?.beforeId !== task.id) setDropTarget({ columnId: column.id, beforeId: task.id }); }}
                    onDrop={e => { e.preventDefault(); e.stopPropagation(); endDrag({ columnId: column.id, beforeId: task.id }); }}
                    onDragEnd={() => { setDraggingId(null); setDropTarget(null); }}
                    onTouchStart={() => setDraggingId(task.id)}
                    onTouchMove={(x, y) => setDropTarget(targetAt(x, y))}
                    onTouchDrop={(x, y) => endDrag(targetAt(x, y))}
                  />
                ))}
                {cards.length === 0 && <p className="board-col-empty">{t("tasks.noCards")}</p>}
              </div>
              {quickAdd?.columnId === column.id ? (
                <div className="task-quick-add">
                  <textarea
                    autoFocus
                    rows={2}
                    value={quickAdd.title}
                    placeholder={t("tasks.cardTitlePlaceholder")}
                    aria-label={t("tasks.cardTitle")}
                    onChange={e => setQuickAdd({ columnId: column.id, title: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitQuickAdd(); }
                      if (e.key === "Escape") setQuickAdd(null);
                    }}
                  />
                  <div className="task-quick-add-actions">
                    <button type="button" className="btn slim" onClick={submitQuickAdd}>{t("tasks.addCard")}</button>
                    <button type="button" className="btn ghost slim" onClick={() => setQuickAdd(null)}>{t("tasks.cancel")}</button>
                  </div>
                </div>
              ) : (
                <button className="board-col-add" onClick={() => setQuickAdd({ columnId: column.id, title: "" })}>
                  <Plus aria-hidden="true" />{t("tasks.addCard")}
                </button>
              )}
            </section>
          );
        })}
        <button type="button" className="task-add-column" onClick={addColumn}><Plus aria-hidden="true" />{t("tasks.addColumn")}</button>
      </div>

      {opened && activeCompanyId && (
        <TaskModal companyId={activeCompanyId} task={opened} columns={sortedColumns} users={users} meId={me?.id || null} onClose={() => setOpenedId(null)} />
      )}
    </div>
  );
}

function TaskCard({ task, today, userName, comments, dragging, dropBefore, onClick, onDragStart, onDragOver, onDrop, onDragEnd, onTouchStart, onTouchMove, onTouchDrop }: {
  task: Task; today: string; userName: Map<string, string>; comments: number; dragging: boolean; dropBefore: boolean; onClick: () => void;
  onDragStart: (e: React.DragEvent) => void; onDragOver: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void; onDragEnd: () => void;
  onTouchStart: () => void; onTouchMove: (x: number, y: number) => void; onTouchDrop: (x: number, y: number) => void;
}) {
  const { t, locale } = useT();
  const touchDrag = useLongPressDrag({ onStart: onTouchStart, onMove: onTouchMove, onDrop: onTouchDrop });
  const progress = checklistProgress(task.checklists);
  const due = dueStatus(task.due_date, today);
  const waitingName = task.waiting_on ? userName.get(task.waiting_on) || t("tasks.someone") : "";

  return (
    <button
      type="button"
      className={`lead-card task-card${dragging ? " dragging" : ""}${dropBefore ? " drop-before" : ""}`}
      data-task-id={task.id}
      onClick={onClick}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      {...touchDrag}
      style={{ touchAction: dragging ? "none" : undefined }}
    >
      {task.labels.length > 0 && (
        <span className="task-labels">
          {task.labels.map(l => <span key={l} className={`task-label tone-${labelTone(l)}`}>{l}</span>)}
        </span>
      )}
      <b className="task-card-title">{task.title}</b>
      {waitingName && (
        <span className="badge-tone tone-amber task-waiting"><Hourglass aria-hidden="true" />{t("tasks.waitingOn", { name: waitingName })}</span>
      )}
      <span className="lead-card-foot">
        <span className="task-badges">
          {due && <span className={`chip task-due due-${due}`}><CalendarClock aria-hidden="true" />{formatDay(task.due_date, undefined, locale)}</span>}
          {progress.total > 0 && (
            <span className={`chip${progress.done === progress.total ? " chip-value" : ""}`}><CheckSquare aria-hidden="true" />{progress.done}/{progress.total}</span>
          )}
          {comments > 0 && <span className="chip"><MessageSquare aria-hidden="true" />{comments}</span>}
        </span>
        {task.member_ids.length > 0 && (
          <span className="task-members">
            {task.member_ids.map(id => {
              const name = userName.get(id) || "?";
              return <span key={id} className={`lead-avatar tone-${labelTone(name)}`} title={name}>{initials(name)}</span>;
            })}
          </span>
        )}
      </span>
    </button>
  );
}
