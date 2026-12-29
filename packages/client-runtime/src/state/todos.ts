import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Atom from "effect/reactivity/Atom";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand, createEnvironmentRpcQueryAtomFamily } from "./runtime.ts";

/** The task list each environment keeps; the page refreshes it after its own changes. */
export function createTodoEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    list: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:todos:list",
      tag: WS_METHODS.todosList,
      staleTimeMs: 15_000,
    }),
    create: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:todos:create",
      tag: WS_METHODS.todosCreate,
    }),
    update: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:todos:update",
      tag: WS_METHODS.todosUpdate,
    }),
    remove: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:todos:delete",
      tag: WS_METHODS.todosDelete,
    }),
  };
}
