import { type Todo, TodoId } from "@t3tools/contracts/todo";
import { describe, expect, it } from "vite-plus/test";

import {
  dueTone,
  listSections,
  localDayKey,
  taskProgress,
  todosWithStatus,
  weekStartDayKey,
} from "./tasks.logic";

const todo = (id: string, fields: Partial<Todo> = {}): Todo => ({
  id: TodoId.make(id),
  title: id,
  status: "open",
  createdAt: `2026-11-0${id.length}T00:00:00.000Z`,
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...fields,
});
const ids = (shown: ReadonlyArray<Todo>) => shown.map((entry) => entry.id);
const today = "2026-11-20";

const todos = [
  todo("a"),
  todo("bb", { dueDate: "2026-11-30", status: "in_progress" }),
  todo("ccc", { dueDate: "2026-11-02" }),
  todo("dddd", { dueDate: today }),
  todo("eeeee", { status: "done", completedAt: new Date(2026, 10, 19, 12).toISOString() }),
  todo("ffffff", { status: "done", completedAt: new Date(2026, 10, 10, 12).toISOString() }),
  todo("ggggggg", { status: "archived" }),
];

describe("task lists", () => {
  it("orders work by due day with undated last, done newest first, and groups the list", () => {
    expect(ids(todosWithStatus(todos, "open"))).toEqual(["ccc", "dddd", "a"]);
    expect(ids(todosWithStatus(todos, "done"))).toEqual(["eeeee", "ffffff"]);
    expect(
      listSections(todos, today).map(({ section, todos: shown }) => [section, ids(shown)]),
    ).toEqual([
      ["overdue", ["ccc"]],
      ["today", ["dddd"]],
      ["upcoming", ["bb"]],
      ["someday", ["a"]],
      ["done", ["eeeee", "ffffff"]],
    ]);
  });

  it("counts progress without archived tasks", () => {
    expect(taskProgress(todos, today, "2026-11-16")).toEqual({
      total: 6,
      open: 3,
      inProgress: 1,
      done: 2,
      overdue: 1,
      dueToday: 1,
      doneThisWeek: 1,
      percent: 33,
    });
  });
});

describe("days", () => {
  it("reads local days, Monday week starts, and how a due day compares to today", () => {
    expect(localDayKey(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
    expect(weekStartDayKey(new Date(2026, 10, 22))).toBe("2026-11-16");
    expect(weekStartDayKey(new Date(2026, 10, 16))).toBe("2026-11-16");
    expect(dueTone("2026-01-04", "2026-01-05")).toBe("overdue");
    expect(dueTone("2026-01-05", "2026-01-05")).toBe("today");
    expect(dueTone("2026-02-01", "2026-01-05")).toBe("upcoming");
  });
});
