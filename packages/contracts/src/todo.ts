import * as Schema from "effect/Schema";

import { IsoDateTime, ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

// "Tasks" in the UI; `todo` in code, since `task` already names delegated and scheduled work.
export const TodoId = TrimmedNonEmptyString.pipe(Schema.brand("TodoId"));
export type TodoId = typeof TodoId.Type;

const TODO_TITLE_MAX_LENGTH = 500;

const TodoTitle = TrimmedNonEmptyString.check(Schema.isMaxLength(TODO_TITLE_MAX_LENGTH));

/** A calendar day with no time zone, as YYYY-MM-DD, so a due day reads the same everywhere. */
export const TodoDueDate = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
);
export type TodoDueDate = typeof TodoDueDate.Type;

export const TodoStatus = Schema.Literals(["open", "in_progress", "done", "archived"]);
export type TodoStatus = typeof TodoStatus.Type;

export const Todo = Schema.Struct({
  id: TodoId,
  title: TodoTitle,
  projectId: Schema.optionalKey(ProjectId),
  dueDate: Schema.optionalKey(TodoDueDate),
  status: TodoStatus,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  completedAt: Schema.optionalKey(IsoDateTime),
});
export type Todo = typeof Todo.Type;

export const TodosListInput = Schema.Struct({});
export type TodosListInput = typeof TodosListInput.Type;

export const TodosListResult = Schema.Struct({ todos: Schema.Array(Todo) });
export type TodosListResult = typeof TodosListResult.Type;

export const TodosCreateInput = Schema.Struct({
  title: TodoTitle,
  projectId: Schema.optionalKey(ProjectId),
  dueDate: Schema.optionalKey(TodoDueDate),
});
export type TodosCreateInput = typeof TodosCreateInput.Type;

/** `null` clears a project or due day; a missing key leaves it as it is. */
export const TodosUpdateInput = Schema.Struct({
  id: TodoId,
  title: Schema.optionalKey(TodoTitle),
  projectId: Schema.optionalKey(Schema.NullOr(ProjectId)),
  dueDate: Schema.optionalKey(Schema.NullOr(TodoDueDate)),
  status: Schema.optionalKey(TodoStatus),
});
export type TodosUpdateInput = typeof TodosUpdateInput.Type;

export const TodosDeleteInput = Schema.Struct({ id: TodoId });
export type TodosDeleteInput = typeof TodosDeleteInput.Type;

export const TodosDeleteResult = Schema.Struct({});
export type TodosDeleteResult = typeof TodosDeleteResult.Type;

export const TodosFailureReason = Schema.Literals(["not-found", "read-failed", "write-failed"]);
export type TodosFailureReason = typeof TodosFailureReason.Type;

const TODOS_FAILURE_MESSAGES: Record<TodosFailureReason, string> = {
  "not-found": "That task no longer exists.",
  "read-failed": "Could not read the task list.",
  "write-failed": "Could not save the task list.",
};

export class TodosError extends Schema.TaggedError<TodosError>()("TodosError", {
  reason: TodosFailureReason,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    return TODOS_FAILURE_MESSAGES[this.reason];
  }
}
