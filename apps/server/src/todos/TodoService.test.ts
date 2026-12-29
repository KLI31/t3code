import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { TodoId } from "@t3tools/contracts/todo";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as TodoService from "./TodoService.ts";

const makeService = Effect.fn("makeService")(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3code-todos-" });
  const filePath = path.join(root, "state", "todos.json");
  return { filePath, todos: yield* TodoService.make(filePath) };
});

it.layer(NodeServices.layer)("TodoService", (it) => {
  it.effect("completes, reopens, archives and clears fields, and keeps them on disk", () =>
    Effect.gen(function* () {
      const { filePath, todos } = yield* makeService();
      const projectId = ProjectId.make("project-1");
      const created = yield* todos.create({
        title: "Pay the bill",
        projectId,
        dueDate: "2026-11-22",
      });
      expect(created).toMatchObject({ status: "open", projectId, dueDate: "2026-11-22" });

      const done = yield* todos.update({ id: created.id, status: "done" });
      expect(done.completedAt).toBeDefined();
      const reopened = yield* todos.update({ id: created.id, status: "open" });
      expect(reopened.completedAt).toBeUndefined();

      const cleared = yield* todos.update({
        id: created.id,
        status: "archived",
        projectId: null,
        dueDate: null,
      });
      expect(cleared).not.toHaveProperty("projectId");
      expect(cleared).not.toHaveProperty("dueDate");

      // A fresh service reads what the first one wrote.
      const reloaded = yield* TodoService.make(filePath);
      expect((yield* reloaded.list).todos).toEqual([cleared]);

      yield* todos.remove({ id: created.id });
      expect((yield* todos.list).todos).toEqual([]);
      const missing = yield* todos.remove({ id: TodoId.make("gone") }).pipe(Effect.flip);
      expect(missing.reason).toBe("not-found");
    }),
  );
});
