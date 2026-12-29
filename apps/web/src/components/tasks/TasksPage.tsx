import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { Todo, TodoDueDate, TodoStatus } from "@t3tools/contracts/todo";
import { T, Var, useGT } from "gt-react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowRightIcon,
  CalendarIcon,
  EllipsisIcon,
  ListTodoIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { type DragEvent, type ReactNode, useState } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useSidebarScopedProjectRefs } from "../../hooks/useSidebarScopedProjectRefs";
import { cn } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { usePrimaryEnvironment } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { todoEnvironment } from "../../state/todos";
import { useAtomCommand } from "../../state/use-atom-command";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Skeleton } from "../ui/skeleton";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import {
  type ListSection,
  type TaskProgress,
  dueTone,
  listSections,
  localDayKey,
  scopeTodos,
  taskProgress,
  todosWithStatus,
  weekStartDayKey,
} from "./tasks.logic";

const NO_PROJECT = "none";
const BOARD_STATUSES = ["open", "in_progress", "done"] as const;
type BoardStatus = (typeof BOARD_STATUSES)[number];
type TasksView = "board" | "list" | "archived";

const STATUS_DOT_CLASS: Record<BoardStatus, string> = {
  open: "bg-muted-foreground",
  in_progress: "bg-warning",
  done: "bg-success",
};
const DUE_TONE_CLASS = {
  overdue: "text-destructive-foreground",
  today: "text-warning-foreground",
  upcoming: "text-muted-foreground",
} as const;

export function TasksPage() {
  const environment = usePrimaryEnvironment();
  const gt = useGT();
  return (
    <AppRouteModal label={gt`Tasks`}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 items-center gap-1 border-b ps-5 pe-2">
          <WorkspaceBreadcrumb ariaLabel={gt`Tasks breadcrumb`} className="min-w-0 flex-1">
            <WorkspaceBreadcrumbItem current>
              <h1>
                <T>Tasks</T>
              </h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          <AppRouteModalClose />
        </header>
        {environment === null ? (
          <Empty size="compact">
            <EmptyHeader>
              <EmptyTitle>{gt`Connect an environment to see tasks.`}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <TaskBoard environmentId={environment.environmentId} />
        )}
      </div>
    </AppRouteModal>
  );
}

interface TaskFields {
  readonly title: string;
  readonly projectId: ProjectId | null;
  readonly dueDate: TodoDueDate | null;
}

/** What a task row or card can do, bound to one task. */
interface TaskActions {
  readonly canWrite: boolean;
  readonly onSetStatus: (status: TodoStatus) => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}

function useStatusLabels() {
  const gt = useGT();
  return {
    open: gt({ context: "task board column" })`To do`,
    in_progress: gt({ context: "task board column" })`In progress`,
    done: gt({ context: "task board column, finished tasks" })`Done`,
  } satisfies Record<BoardStatus, string>;
}

function TaskBoard({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const [view, setView] = useState<TasksView>("board");
  const [editingId, setEditingId] = useState<string | null>(null);
  const list = useEnvironmentQuery(todoEnvironment.list({ environmentId, input: {} }));
  const canWrite = useAtomValue(todoEnvironment.create.permissionAtom(environmentId));
  const create = useAtomCommand(todoEnvironment.create, "Create task");
  const update = useAtomCommand(todoEnvironment.update, "Update task");
  const remove = useAtomCommand(todoEnvironment.remove, "Delete task");
  const projects = useProjects().filter(
    (project) =>
      project.environmentId === environmentId &&
      project.archivedAt == null &&
      project.isScratch !== true,
  );
  const projectById = new Map(projects.map((project) => [project.id, project]));
  // The sidebar's project scope narrows the tasks too, on this environment's projects.
  const scopedProjectIds = useSidebarScopedProjectRefs()?.flatMap((ref) =>
    ref.environmentId === environmentId ? [ref.projectId] : [],
  );
  const projectScope =
    scopedProjectIds && scopedProjectIds.length > 0 ? new Set<string>(scopedProjectIds) : null;
  const now = new Date(useNowMinute());
  const today = localDayKey(now);

  const run = async (change: Promise<{ readonly _tag: string }>) => {
    if ((await change)._tag === "Success") list.refresh();
  };
  const setStatus = (todo: Todo, status: TodoStatus) => {
    if (todo.status !== status) void run(update({ environmentId, input: { id: todo.id, status } }));
  };
  const actionsFor = (todo: Todo): TaskActions => ({
    canWrite,
    onSetStatus: (status) => setStatus(todo, status),
    onEdit: () => setEditingId(todo.id),
    onDelete: () => void run(remove({ environmentId, input: { id: todo.id } })),
  });
  const editorFor = (todo: Todo, stacked: boolean) => (
    <TaskEditor
      stacked={stacked}
      projects={projects}
      initial={{
        title: todo.title,
        projectId: todo.projectId ?? null,
        dueDate: todo.dueDate ?? null,
      }}
      submitLabel={gt`Save`}
      onSubmit={(fields) =>
        run(
          update({
            environmentId,
            input: {
              id: todo.id,
              title: fields.title,
              projectId: fields.projectId,
              dueDate: fields.dueDate,
            },
          }),
        ).then(() => setEditingId(null))
      }
      onCancel={() => setEditingId(null)}
    />
  );
  const item = (todo: Todo, layout: "card" | "row") =>
    editingId === todo.id ? (
      <li key={todo.id}>{editorFor(todo, layout === "card")}</li>
    ) : (
      <TaskItem
        key={todo.id}
        layout={layout}
        todo={todo}
        project={todo.projectId ? projectById.get(todo.projectId) : undefined}
        today={today}
        actions={actionsFor(todo)}
      />
    );

  if (list.error !== null && list.data === null) {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>{gt`Tasks unavailable`}</EmptyTitle>
          <EmptyDescription>{list.error}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const todos = scopeTodos(list.data?.todos ?? [], projectScope);
  const progress = taskProgress(todos, today, weekStartDayKey(now));
  const archived = todosWithStatus(todos, "archived");

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-8">
        {list.data === null ? (
          <Skeleton className="h-36" />
        ) : (
          <ProgressSummary progress={progress} />
        )}
        {canWrite ? (
          <TaskEditor
            key={scopedProjectIds?.join(",") ?? ""}
            projects={projects}
            initial={{
              title: "",
              projectId: scopedProjectIds?.length === 1 ? (scopedProjectIds[0] ?? null) : null,
              dueDate: null,
            }}
            submitLabel={gt`Add`}
            onSubmit={(fields) =>
              run(
                create({
                  environmentId,
                  input: {
                    title: fields.title,
                    ...(fields.projectId === null ? {} : { projectId: fields.projectId }),
                    ...(fields.dueDate === null ? {} : { dueDate: fields.dueDate }),
                  },
                }),
              )
            }
          />
        ) : null}
        <ToggleGroup
          aria-label={gt`Task view`}
          className="self-start"
          value={[view]}
          onValueChange={(next) => {
            const value = next[0];
            if (value === "board" || value === "list" || value === "archived") setView(value);
          }}
        >
          <Toggle value="board">
            <T>Board</T>
          </Toggle>
          <Toggle value="list">
            <T>List</T>
          </Toggle>
          <Toggle value="archived">
            <T>
              Archived <Var>{archived.length}</Var>
            </T>
          </Toggle>
        </ToggleGroup>
        {list.data === null ? (
          <div className="grid gap-3 md:grid-cols-3">
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
        ) : view === "board" ? (
          <div className="grid items-start gap-3 md:grid-cols-3">
            {BOARD_STATUSES.map((status) => (
              <BoardColumn
                key={status}
                status={status}
                todos={todosWithStatus(todos, status)}
                canDrop={canWrite}
                onDropTask={(id) => {
                  const dropped = todos.find((todo) => todo.id === id);
                  if (dropped) setStatus(dropped, status);
                }}
              >
                {(todo) => item(todo, "card")}
              </BoardColumn>
            ))}
          </div>
        ) : view === "list" ? (
          <TaskSections sections={listSections(todos, today)}>
            {(todo) => item(todo, "row")}
          </TaskSections>
        ) : archived.length === 0 ? (
          <TasksEmpty text={gt`No archived tasks.`} />
        ) : (
          <ul className="flex flex-col gap-1">{archived.map((todo) => item(todo, "row"))}</ul>
        )}
      </div>
    </ScrollArea>
  );
}

function ProgressSummary({ progress }: { progress: TaskProgress }) {
  const gt = useGT();
  const share = (count: number) => (progress.total === 0 ? 0 : (count / progress.total) * 100);
  const stats: ReadonlyArray<{ label: string; value: number; alert?: boolean }> = [
    { label: gt`Overdue`, value: progress.overdue, alert: progress.overdue > 0 },
    { label: gt`Due today`, value: progress.dueToday },
    { label: gt({ context: "task board column" })`In progress`, value: progress.inProgress },
    { label: gt`Done this week`, value: progress.doneThisWeek },
  ];
  return (
    <section
      aria-label={gt`Progress`}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <div className="flex items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-sm font-medium text-muted-foreground">
            <T>Progress</T>
          </h2>
          <p className="text-lg font-semibold">
            <T>
              <Var>{progress.done}</Var> of <Var>{progress.total}</Var> tasks done
            </T>
          </p>
        </div>
        <span className="text-3xl font-semibold tabular-nums">{progress.percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={gt`Tasks done`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        className="flex h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="bg-success" style={{ width: `${share(progress.done)}%` }} />
        <div className="bg-warning" style={{ width: `${share(progress.inProgress)}%` }} />
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-0.5 rounded-lg bg-muted/50 px-3 py-2">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd
              className={cn(
                "text-xl font-semibold tabular-nums",
                stat.alert && "text-destructive-foreground",
              )}
            >
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const TASK_DRAG_TYPE = "application/x-xen-task";

function BoardColumn({
  status,
  todos,
  canDrop,
  onDropTask,
  children,
}: {
  status: BoardStatus;
  todos: ReadonlyArray<Todo>;
  canDrop: boolean;
  onDropTask: (id: string) => void;
  children: (todo: Todo) => ReactNode;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const [dropping, setDropping] = useState(false);
  const accepts = (event: DragEvent) =>
    canDrop && event.dataTransfer.types.includes(TASK_DRAG_TYPE);
  return (
    <section
      aria-label={labels[status]}
      onDragOver={(event) => {
        if (!accepts(event)) return;
        event.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        setDropping(false);
        if (!accepts(event)) return;
        event.preventDefault();
        onDropTask(event.dataTransfer.getData(TASK_DRAG_TYPE));
      }}
      className={cn(
        "flex min-h-48 flex-col gap-2 rounded-xl bg-muted/40 p-2",
        dropping && "ring-2 ring-ring ring-inset",
      )}
    >
      <h3 className="flex items-center gap-2 px-1.5 pt-1 text-sm font-medium">
        <span aria-hidden className={cn("size-2 rounded-full", STATUS_DOT_CLASS[status])} />
        {labels[status]}
        <span className="text-muted-foreground tabular-nums">{todos.length}</span>
      </h3>
      {todos.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
          {canDrop ? gt`Drag tasks here` : gt`No tasks`}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">{todos.map(children)}</ul>
      )}
    </section>
  );
}

function TaskSections({
  sections,
  children,
}: {
  sections: ReturnType<typeof listSections>;
  children: (todo: Todo) => ReactNode;
}) {
  const gt = useGT();
  const titles: Record<ListSection, string> = {
    overdue: gt`Overdue`,
    today: gt`Today`,
    upcoming: gt`Upcoming`,
    someday: gt`No due day`,
    done: gt({ context: "task board column, finished tasks" })`Done`,
  };
  if (sections.length === 0) return <TasksEmpty text={gt`Nothing to do. Add a task above.`} />;
  return (
    <div className="flex flex-col gap-5">
      {sections.map(({ section, todos }) => (
        <section key={section} className="flex flex-col gap-1">
          <h3
            className={cn(
              "flex items-center gap-2 px-2 text-xs font-medium text-muted-foreground",
              section === "overdue" && "text-destructive-foreground",
            )}
          >
            {titles[section]}
            <span className="tabular-nums">{todos.length}</span>
          </h3>
          <ul className="flex flex-col gap-1">{todos.map(children)}</ul>
        </section>
      ))}
    </div>
  );
}

function TasksEmpty({ text }: { text: string }) {
  return (
    <Empty size="compact">
      <EmptyHeader>
        <ListTodoIcon className="mb-2 size-5 text-muted-foreground" />
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** Title, project and due day; Enter in the title submits, Escape cancels an edit. */
function TaskEditor({
  projects,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  stacked = false,
}: {
  projects: ReadonlyArray<EnvironmentProject>;
  initial: TaskFields;
  submitLabel: string;
  onSubmit: (fields: TaskFields) => Promise<unknown>;
  onCancel?: () => void;
  stacked?: boolean;
}) {
  const gt = useGT();
  const [fields, setFields] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    const title = fields.title.trim();
    if (title === "" || submitting) return;
    setSubmitting(true);
    await onSubmit({ ...fields, title });
    setSubmitting(false);
    if (!onCancel) setFields({ ...initial, projectId: fields.projectId });
  };
  return (
    <form
      className={cn(
        "flex flex-col gap-2 rounded-xl border bg-card p-2",
        !stacked && "sm:flex-row sm:items-center",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Input
        autoFocus={onCancel !== undefined}
        value={fields.title}
        onValueChange={(title) => setFields({ ...fields, title })}
        onKeyDown={(event) => {
          if (event.key === "Escape" && onCancel) {
            event.stopPropagation();
            onCancel();
          }
        }}
        placeholder={gt`Add a task…`}
        aria-label={gt`Task`}
        className="min-w-0 flex-1"
      />
      <div className="flex flex-wrap items-center gap-2">
        {projects.length > 0 ? (
          <Select
            value={fields.projectId ?? NO_PROJECT}
            onValueChange={(value) =>
              setFields({
                ...fields,
                projectId: projects.find((project) => project.id === value)?.id ?? null,
              })
            }
            items={[
              { value: NO_PROJECT, label: gt`No project` },
              ...projects.map((project) => ({ value: project.id, label: project.title })),
            ]}
          >
            <SelectTrigger size="sm" aria-label={gt`Project`} className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={NO_PROJECT}>{gt`No project`}</SelectItem>
              {projects.map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <ProjectFavicon project={project} className="size-3.5 shrink-0" />
                    <span className="truncate">{project.title}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : null}
        <Input
          type="date"
          size="sm"
          value={fields.dueDate ?? ""}
          onValueChange={(value) => setFields({ ...fields, dueDate: value === "" ? null : value })}
          aria-label={gt`Due day`}
          className="w-36"
        />
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            <T>Cancel</T>
          </Button>
        ) : null}
        <Button type="submit" size="sm" disabled={submitting || fields.title.trim() === ""}>
          {onCancel ? null : <PlusIcon />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** A task as a board card (draggable between columns) or a list row. */
function TaskItem({
  layout,
  todo,
  project,
  today,
  actions,
}: {
  layout: "card" | "row";
  todo: Todo;
  project: EnvironmentProject | undefined;
  today: string;
  actions: TaskActions;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const active = todo.status === "open" || todo.status === "in_progress";
  const tone = todo.dueDate && active ? dueTone(todo.dueDate, today) : null;
  const card = layout === "card";
  const showStatus = !card && todo.status === "in_progress";
  return (
    <li
      draggable={card && actions.canWrite}
      onDragStart={(event) => {
        event.dataTransfer.setData(TASK_DRAG_TYPE, todo.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "group/task flex items-start gap-3",
        card
          ? "cursor-grab rounded-lg border bg-card p-3 shadow-xs/5 active:cursor-grabbing"
          : "min-h-11 rounded-lg px-2 py-2 hover:bg-accent/60",
      )}
    >
      <span className="pt-0.5">
        <Checkbox
          checked={todo.status === "done"}
          disabled={!actions.canWrite || todo.status === "archived"}
          onCheckedChange={(checked) => actions.onSetStatus(checked ? "done" : "open")}
          aria-label={todo.status === "done" ? gt`Mark as not done` : gt`Mark as done`}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span
          className={cn(
            "text-sm break-words",
            card ? "line-clamp-3" : "truncate",
            todo.status === "done" && "text-muted-foreground line-through",
          )}
        >
          {todo.title}
        </span>
        {project || todo.dueDate || showStatus ? (
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {showStatus ? (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-1.5 rounded-full bg-warning" />
                {labels.in_progress}
              </span>
            ) : null}
            {project ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <ProjectFavicon project={project} className="size-3 shrink-0" />
                <span className="truncate">{project.title}</span>
              </span>
            ) : null}
            {todo.dueDate ? (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1",
                  tone && DUE_TONE_CLASS[tone],
                )}
              >
                <CalendarIcon aria-hidden className="size-3" />
                {tone === "today" ? gt`Today` : formatDueDay(todo.dueDate, today)}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {actions.canWrite ? <TaskMenu todo={todo} actions={actions} /> : null}
    </li>
  );
}

function TaskMenu({ todo, actions }: { todo: Todo; actions: TaskActions }) {
  const gt = useGT();
  const labels = useStatusLabels();
  return (
    <Menu>
      <span className="-my-1 opacity-0 group-hover/task:opacity-100 focus-within:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
        <MenuTrigger
          render={<Button size="icon-xs" variant="ghost-muted" aria-label={gt`Task actions`} />}
        >
          <EllipsisIcon />
        </MenuTrigger>
      </span>
      <MenuPopup align="end">
        <MenuItem onClick={actions.onEdit}>
          <PencilIcon />
          <T>Edit</T>
        </MenuItem>
        {todo.status === "archived" ? (
          <MenuItem onClick={() => actions.onSetStatus("open")}>
            <ArchiveRestoreIcon />
            <T>Restore</T>
          </MenuItem>
        ) : (
          <>
            {BOARD_STATUSES.filter((status) => status !== todo.status).map((status) => (
              <MenuItem key={status} onClick={() => actions.onSetStatus(status)}>
                <ArrowRightIcon />
                {gt`Move to ${{ column: labels[status] }}`}
              </MenuItem>
            ))}
            <MenuItem onClick={() => actions.onSetStatus("archived")}>
              <ArchiveIcon />
              {gt({ context: "verb, archive the thread" })`Archive`}
            </MenuItem>
          </>
        )}
        <MenuSeparator />
        <MenuItem variant="destructive" onClick={actions.onDelete}>
          <Trash2Icon />
          <T>Delete</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function formatDueDay(dueDate: string, today: string): string {
  const [year = 1970, month = 1, day = 1] = dueDate.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(dueDate.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  }).format(new Date(year, month - 1, day));
}
