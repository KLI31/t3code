import type { Todo, TodoStatus } from "@t3tools/contracts/todo";

/** The viewer's calendar day as YYYY-MM-DD, the form due days are stored in. */
export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The Monday that starts `date`'s week, as a day key. */
export function weekStartDayKey(date: Date): string {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return localDayKey(start);
}

export type DueTone = "overdue" | "today" | "upcoming";

export function dueTone(dueDate: string, today: string): DueTone {
  return dueDate < today ? "overdue" : dueDate === today ? "today" : "upcoming";
}

/** The tasks in `projectIds` when set; null keeps every task. */
export function scopeTodos(
  todos: ReadonlyArray<Todo>,
  projectIds: ReadonlySet<string> | null,
): ReadonlyArray<Todo> {
  if (projectIds === null) return todos;
  return todos.filter((todo) => todo.projectId !== undefined && projectIds.has(todo.projectId));
}

const isActive = (todo: Todo) => todo.status === "open" || todo.status === "in_progress";

export interface TaskProgress {
  /** Every task not archived. */
  readonly total: number;
  readonly open: number;
  readonly inProgress: number;
  readonly done: number;
  readonly overdue: number;
  readonly dueToday: number;
  readonly doneThisWeek: number;
  /** Share of `total` that is done, 0 to 100. */
  readonly percent: number;
}

export function taskProgress(
  todos: ReadonlyArray<Todo>,
  today: string,
  weekStart: string,
): TaskProgress {
  const count = (keep: (todo: Todo) => boolean) => todos.filter(keep).length;
  const done = count((todo) => todo.status === "done");
  const total = count((todo) => todo.status !== "archived");
  return {
    total,
    open: count((todo) => todo.status === "open"),
    inProgress: count((todo) => todo.status === "in_progress"),
    done,
    overdue: count((todo) => isActive(todo) && todo.dueDate !== undefined && todo.dueDate < today),
    dueToday: count((todo) => isActive(todo) && todo.dueDate === today),
    doneThisWeek: count(
      (todo) =>
        todo.status === "done" &&
        todo.completedAt !== undefined &&
        localDayKey(new Date(todo.completedAt)) >= weekStart,
    ),
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

const byDueDay = (a: Todo, b: Todo) =>
  (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99") ||
  a.createdAt.localeCompare(b.createdAt);
const byLatest = (a: Todo, b: Todo) =>
  (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt);

/** One board column or list: work to do runs by due day, undated last; the rest newest first. */
export function todosWithStatus(
  todos: ReadonlyArray<Todo>,
  status: TodoStatus,
): ReadonlyArray<Todo> {
  const shown = todos.filter((todo) => todo.status === status);
  return shown.toSorted(status === "open" || status === "in_progress" ? byDueDay : byLatest);
}

export type ListSection = "overdue" | "today" | "upcoming" | "someday" | "done";

/** Open and in-progress tasks by when they are due, then the done ones; empty sections drop out. */
export function listSections(
  todos: ReadonlyArray<Todo>,
  today: string,
): ReadonlyArray<{ readonly section: ListSection; readonly todos: ReadonlyArray<Todo> }> {
  const active = todos.filter(isActive).toSorted(byDueDay);
  const sectionOf = (todo: Todo): ListSection =>
    todo.dueDate === undefined ? "someday" : dueTone(todo.dueDate, today);
  const sections: ListSection[] = ["overdue", "today", "upcoming", "someday"];
  return [
    ...sections.map((section) => ({
      section,
      todos: active.filter((todo) => sectionOf(todo) === section),
    })),
    { section: "done" as const, todos: todosWithStatus(todos, "done") },
  ].filter((entry) => entry.todos.length > 0);
}
