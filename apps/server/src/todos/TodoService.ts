import {
  type Todo,
  TodoId,
  TodosError,
  type TodosCreateInput,
  type TodosDeleteInput,
  type TodosDeleteResult,
  type TodosListResult,
  type TodosUpdateInput,
  Todo as TodoSchema,
} from "@t3tools/contracts/todo";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";

export class TodoService extends Context.Service<
  TodoService,
  {
    readonly list: Effect.Effect<TodosListResult, TodosError>;
    readonly create: (input: TodosCreateInput) => Effect.Effect<Todo, TodosError>;
    readonly update: (input: TodosUpdateInput) => Effect.Effect<Todo, TodosError>;
    readonly remove: (input: TodosDeleteInput) => Effect.Effect<TodosDeleteResult, TodosError>;
  }
>()("t3/todos/TodoService") {}

const TodosFile = Schema.fromJsonString(
  Schema.Struct({ version: Schema.Literal(1), todos: Schema.Array(TodoSchema) }),
);
const decodeTodosFile = Schema.decodeUnknownEffect(TodosFile);
const encodeTodosFile = Schema.encodeEffect(TodosFile);

/**
 * Tasks live in one JSON file beside settings.json, on the machine that runs the server.
 * ponytail: the whole list is rewritten per change; move to a table if lists reach thousands.
 */
export const make = Effect.fn("TodoService.make")(function* (filePath: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const writeLock = yield* Semaphore.make(1);
  const cache = yield* Ref.make<ReadonlyArray<Todo> | null>(null);

  const load = Effect.gen(function* () {
    const cached = yield* Ref.get(cache);
    if (cached !== null) return cached;
    const readFailed = (cause: unknown) => new TodosError({ reason: "read-failed", cause });
    const exists = yield* fileSystem.exists(filePath).pipe(Effect.mapError(readFailed));
    const todos = exists
      ? (yield* fileSystem
          .readFileString(filePath)
          .pipe(Effect.flatMap(decodeTodosFile), Effect.mapError(readFailed))).todos
      : [];
    yield* Ref.set(cache, todos);
    return todos;
  });

  const save = Effect.fn("TodoService.save")(function* (todos: ReadonlyArray<Todo>) {
    const writeFailed = (cause: unknown) => new TodosError({ reason: "write-failed", cause });
    const contents = yield* encodeTodosFile({ version: 1, todos }).pipe(
      Effect.mapError(writeFailed),
    );
    yield* fileSystem
      .makeDirectory(path.dirname(filePath), { recursive: true })
      .pipe(Effect.mapError(writeFailed));
    yield* writeFileStringAtomically({ filePath, contents: `${contents}\n` }).pipe(
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
      Effect.mapError(writeFailed),
    );
    yield* Ref.set(cache, todos);
  });

  const now = Effect.map(DateTime.now, DateTime.formatIso);

  const list = Effect.map(load, (todos) => ({ todos })).pipe(Effect.withSpan("TodoService.list"));

  const create = Effect.fn("TodoService.create")(function* (input: TodosCreateInput) {
    const at = yield* now;
    const id = TodoId.make(yield* Effect.sync(() => SecureRandom.uuidV4Unsafe()));
    const todo: Todo = {
      id,
      title: input.title,
      ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
      ...(input.dueDate === undefined ? {} : { dueDate: input.dueDate }),
      status: "open",
      createdAt: at,
      updatedAt: at,
    };
    yield* save([...(yield* load), todo]);
    return todo;
  }, writeLock.withPermit);

  const update = Effect.fn("TodoService.update")(function* (input: TodosUpdateInput) {
    const todos = yield* load;
    const current = todos.find((todo) => todo.id === input.id);
    if (current === undefined) return yield* new TodosError({ reason: "not-found" });
    const at = yield* now;
    const {
      projectId: _projectId,
      dueDate: _dueDate,
      completedAt: _completedAt,
      ...rest
    } = current;
    const projectId = input.projectId === undefined ? current.projectId : input.projectId;
    const dueDate = input.dueDate === undefined ? current.dueDate : input.dueDate;
    const status = input.status ?? current.status;
    // Done keeps its first completion time; reopening clears it.
    const completedAt =
      status === "done" ? (current.status === "done" ? current.completedAt : at) : undefined;
    const next: Todo = {
      ...rest,
      title: input.title ?? current.title,
      status,
      updatedAt: at,
      ...(projectId == null ? {} : { projectId }),
      ...(dueDate == null ? {} : { dueDate }),
      ...(completedAt === undefined ? {} : { completedAt }),
    };
    yield* save(todos.map((todo) => (todo.id === input.id ? next : todo)));
    return next;
  }, writeLock.withPermit);

  const remove = Effect.fn("TodoService.remove")(function* (input: TodosDeleteInput) {
    const todos = yield* load;
    if (!todos.some((todo) => todo.id === input.id)) {
      return yield* new TodosError({ reason: "not-found" });
    }
    yield* save(todos.filter((todo) => todo.id !== input.id));
    return {};
  }, writeLock.withPermit);

  return TodoService.of({ list, create, update, remove });
});

export const layer = Layer.effect(
  TodoService,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const path = yield* Path.Path;
    return yield* make(path.join(config.stateDir, "todos.json"));
  }),
);
