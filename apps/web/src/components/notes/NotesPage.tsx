import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { AuthFilesystemWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { T, Var, useGT, useMessages } from "gt-react";
import {
  ArrowLeftIcon,
  CheckIcon,
  FolderIcon,
  FolderOpenIcon,
  MessageSquarePlusIcon,
  PencilIcon,
  SquarePenIcon,
  StickyNoteIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { isElectron } from "../../env";
import { useStableCallback } from "../../hooks/useStableCallback";
import { readLocalApi } from "../../localApi";
import { cn } from "../../lib/utils";
import { usePendingComposerFilesStore } from "../../pendingComposerFilesStore";
import { usePrimaryEnvironment } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { filesystemEnvironment } from "../../state/filesystem";
import { useDebouncedValue } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Skeleton } from "../ui/skeleton";
import { toastManager } from "../ui/toast";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { noteFolder, uniqueNotePath } from "./notes.logic";

const AUTOSAVE_MS = 800;

/** Desktop picks the vault with the system folder dialog; elsewhere the path is typed in Settings. */
function useChooseVaultFolder(environmentId: EnvironmentId | null) {
  const update = useAtomCommand(serverEnvironment.updateSettings, "Choose notes folder");
  if (!isElectron || environmentId === null) return null;
  return async () => {
    const folder = await readLocalApi()?.dialogs.pickFolder();
    if (!folder) return;
    await update({ environmentId, input: { patch: { notesVaultPath: folder } } });
  };
}

export function NotesPage() {
  const environment = usePrimaryEnvironment();
  const settings = environment?.serverConfig?.settings;
  const chooseFolder = useChooseVaultFolder(environment?.environmentId ?? null);
  const gt = useGT();
  return (
    <AppRouteModal label={gt`Notes`}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 items-center gap-1 border-b ps-5 pe-2">
          <WorkspaceBreadcrumb ariaLabel={gt`Notes breadcrumb`} className="min-w-0 flex-1">
            <WorkspaceBreadcrumbItem current>
              <h1>
                <T>Notes</T>
              </h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          {chooseFolder && settings?.notesVaultPath ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Change notes folder`}
              title={gt`Notes folder: ${{ path: settings.notesVaultPath }}`}
              onClick={() => void chooseFolder()}
            >
              <FolderOpenIcon />
            </Button>
          ) : null}
          <AppRouteModalClose />
        </header>
        {environment === null || settings === undefined ? (
          <NotesMessage title={gt`Connect an environment to see notes.`} />
        ) : settings.notesVaultPath === "" ? (
          <NotesMessage
            title={gt`No notes folder`}
            description={gt`Choose an Obsidian vault or any folder of Markdown notes on this machine.`}
            showSettings
            onChooseFolder={chooseFolder}
          />
        ) : (
          <NotesBrowser environmentId={environment.environmentId} />
        )}
      </div>
    </AppRouteModal>
  );
}

function NotesMessage({
  title,
  description,
  showSettings = false,
  onChooseFolder = null,
}: {
  title: string;
  description?: string | null;
  showSettings?: boolean;
  onChooseFolder?: (() => Promise<void>) | null;
}) {
  const navigate = useNavigate();
  return (
    <Empty size="compact">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {showSettings ? (
        <EmptyContent className="flex-row justify-center">
          {onChooseFolder ? (
            <Button onClick={() => void onChooseFolder()}>
              <FolderOpenIcon />
              <T>Choose folder</T>
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => void navigate({ to: "/settings/general" })}>
            <T>Open settings</T>
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

function NotesBrowser({ environmentId }: { environmentId: EnvironmentId }) {
  const [query, setQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const searchQuery = useDebouncedValue(query.trim(), 200);
  const gt = useGT();
  const m = useMessages();
  const list = useEnvironmentQuery(
    filesystemEnvironment.listNotes({
      environmentId,
      input: searchQuery === "" ? {} : { query: searchQuery },
    }),
  );
  const startNote = () => {
    setSelectedPath(null);
    setCreating(true);
  };

  if (list.error !== null && list.data === null) {
    return <NotesMessage title={gt`Notes unavailable`} description={list.error} showSettings />;
  }

  return (
    <div className="flex min-h-0 flex-1">
      <aside
        className={cn(
          "flex min-h-0 w-full flex-col border-e sm:w-80 sm:shrink-0",
          (selectedPath !== null || creating) && "max-sm:hidden",
        )}
      >
        <div className="flex shrink-0 items-center gap-1.5 p-3">
          <Input
            type="search"
            size="sm"
            value={query}
            onValueChange={setQuery}
            placeholder={gt`Search notes`}
            aria-label={gt`Search notes`}
            spellCheck={false}
          />
          {canWrite ? (
            <Button
              size="icon-sm"
              variant={creating ? "secondary" : "outline"}
              aria-label={gt`New note`}
              title={gt`New note`}
              onClick={startNote}
            >
              <SquarePenIcon />
            </Button>
          ) : null}
        </div>
        <ScrollArea className="min-h-0 flex-1">
          {list.data === null ? (
            <div className="space-y-2 px-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : list.data.notes.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              {searchQuery === "" ? gt`No Markdown notes in this vault.` : gt`No matching notes.`}
            </p>
          ) : (
            <ul className="flex flex-col gap-px px-1.5 pb-3">
              {list.data.notes.map((note) => {
                const folder = noteFolder(note.path);
                return (
                  <li key={note.path}>
                    <button
                      type="button"
                      onClick={() => {
                        setCreating(false);
                        setSelectedPath(note.path);
                        setEditingPath(null);
                      }}
                      aria-current={note.path === selectedPath ? "true" : undefined}
                      className="flex w-full min-w-0 flex-col gap-1 rounded-lg px-2.5 py-2 text-start hover:bg-accent aria-current:bg-accent"
                    >
                      <span className="truncate text-sm font-medium">{note.title}</span>
                      {note.snippet ? (
                        <span className="line-clamp-2 text-xs text-muted-foreground">
                          {note.snippet}
                        </span>
                      ) : null}
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {folder ? (
                          <>
                            <FolderIcon aria-hidden className="size-3 shrink-0" />
                            <span className="truncate">{folder}</span>
                            <span aria-hidden>·</span>
                          </>
                        ) : null}
                        <span className="shrink-0">
                          {formatRelativeTimeLabel(new Date(note.modifiedAt).toISOString(), m)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {list.data.truncated ? (
                <li className="px-2.5 py-2 text-xs text-muted-foreground">
                  <T>
                    Showing the <Var>{list.data.notes.length}</Var> most recent notes. Search to
                    find others.
                  </T>
                </li>
              ) : null}
            </ul>
          )}
        </ScrollArea>
      </aside>
      <section
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col",
          selectedPath === null && !creating && "max-sm:hidden",
        )}
      >
        {creating ? (
          <NewNote
            environmentId={environmentId}
            takenPaths={list.data?.notes.map((note) => note.path) ?? []}
            onCreated={(path) => {
              setCreating(false);
              setSelectedPath(path);
              setEditingPath(path);
              list.refresh();
            }}
            onCancel={() => setCreating(false)}
          />
        ) : selectedPath === null ? (
          <Empty size="compact">
            <EmptyHeader>
              <StickyNoteIcon className="mb-2 size-5 text-muted-foreground" />
              <EmptyDescription>
                <T>Select a note to read it.</T>
              </EmptyDescription>
            </EmptyHeader>
            {canWrite ? (
              <EmptyContent>
                <Button variant="outline" onClick={startNote}>
                  <SquarePenIcon />
                  <T>New note</T>
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <NoteView
            key={selectedPath}
            environmentId={environmentId}
            path={selectedPath}
            canWrite={canWrite}
            editing={editingPath === selectedPath}
            onEditingChange={(editing) => setEditingPath(editing ? selectedPath : null)}
            onSaved={list.refresh}
            onBack={() => setSelectedPath(null)}
          />
        )}
      </section>
    </div>
  );
}

/** Names a new note; the file appears once the title is set, and the body opens to write in. */
function NewNote({
  environmentId,
  takenPaths,
  onCreated,
  onCancel,
}: {
  environmentId: EnvironmentId;
  takenPaths: ReadonlyArray<string>;
  onCreated: (path: string) => void;
  onCancel: () => void;
}) {
  const writeNote = useAtomCommand(filesystemEnvironment.writeNote, "Create note");
  const gt = useGT();
  const [title, setTitle] = useState("");
  // A ref, not state: Enter submits and the blur that follows must not create a second file.
  const creating = useRef(false);

  const create = async () => {
    if (creating.current || title.trim() === "") return;
    creating.current = true;
    const result = await writeNote({
      environmentId,
      input: { path: uniqueNotePath(title, takenPaths), content: "", createOnly: true },
    });
    creating.current = false;
    if (result._tag === "Success") onCreated(result.value.path);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-8 sm:px-8">
      <span className="sm:hidden">
        <Button size="icon-sm" variant="ghost" aria-label={gt`Back to notes`} onClick={onCancel}>
          <ArrowLeftIcon />
        </Button>
      </span>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <input
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              onCancel();
            }
          }}
          onBlur={() => {
            if (title.trim() === "") onCancel();
            else void create();
          }}
          placeholder={gt`Untitled`}
          aria-label={gt`Note title`}
          spellCheck={false}
          className="w-full bg-transparent text-2xl font-semibold text-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </form>
      <p className="text-xs text-muted-foreground">
        <T>Press Enter to start writing. Use / to put it in a folder, like Ideas/Pricing.</T>
      </p>
    </div>
  );
}

/**
 * Saves `content` once typing pauses, one write at a time, and flushes on unmount so
 * switching notes or closing Notes keeps the last keystrokes.
 */
function useAutosave(save: (content: string) => Promise<unknown>) {
  const run = useStableCallback(save);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const flush = useStableCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const content = pending.current;
    pending.current = null;
    if (content !== null) chain.current = chain.current.then(() => run(content));
    return chain.current;
  });
  const schedule = (content: string) => {
    pending.current = content;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the unsaved tail when the editor unmounts, so leaving a note never drops what was typed
  useEffect(() => () => void flush(), [flush]);
  return { schedule, flush };
}

function NoteView({
  environmentId,
  path,
  canWrite,
  editing,
  onEditingChange,
  onSaved,
  onBack,
}: {
  environmentId: EnvironmentId;
  path: string;
  canWrite: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onSaved: () => void;
  onBack: () => void;
}) {
  const note = useEnvironmentQuery(
    filesystemEnvironment.readNote({ environmentId, input: { path } }),
  );
  const writeNote = useAtomCommand(filesystemEnvironment.writeNote, "Save note");
  const addComposerFiles = usePendingComposerFilesStore((state) => state.add);
  const gt = useGT();
  const m = useMessages();
  const [draft, setDraft] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "pending" | "saving" | "failed">("saved");
  const content = draft ?? note.data?.content ?? "";
  const autosave = useAutosave(async (text) => {
    setSaveState("saving");
    const result = await writeNote({ environmentId, input: { path, content: text } });
    setSaveState(result._tag === "Success" ? "saved" : "failed");
  });

  const finishEditing = async () => {
    await autosave.flush();
    onEditingChange(false);
    onSaved();
  };

  const addToChat = () => {
    const fileName = path.split("/").at(-1) ?? path;
    addComposerFiles([new File([content], fileName, { type: "text/markdown" })]);
    toastManager.add({ type: "success", title: gt`Added ${{ fileName }} to the chat` });
  };
  const folder = noteFolder(path);
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2 sm:px-6">
        <span className="sm:hidden">
          <Button size="icon-sm" variant="ghost" aria-label={gt`Back to notes`} onClick={onBack}>
            <ArrowLeftIcon />
          </Button>
        </span>
        <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs text-muted-foreground">
          {folder ? (
            <>
              <FolderIcon aria-hidden className="size-3 shrink-0" />
              <span className="truncate">{folder}</span>
              <span aria-hidden>·</span>
            </>
          ) : null}
          {editing ? (
            <span role="status" className="shrink-0">
              {saveState === "failed"
                ? gt`Not saved`
                : saveState === "saved"
                  ? gt`Saved`
                  : gt`Saving…`}
            </span>
          ) : note.data ? (
            <span className="shrink-0">
              {formatRelativeTimeLabel(new Date(note.data.modifiedAt).toISOString(), m)}
            </span>
          ) : null}
        </p>
        {editing ? (
          <Button size="sm" variant="outline" onClick={() => void finishEditing()}>
            <CheckIcon />
            <T>Done</T>
          </Button>
        ) : note.data ? (
          <>
            {canWrite ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={gt`Edit note`}
                title={gt`Edit note`}
                onClick={() => onEditingChange(true)}
              >
                <PencilIcon />
              </Button>
            ) : null}
            <DialogPrimitive.Close
              render={<Button size="sm" variant="outline" />}
              onClick={addToChat}
            >
              <MessageSquarePlusIcon />
              <T>Add to chat</T>
            </DialogPrimitive.Close>
          </>
        ) : null}
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 py-8 sm:px-8">
          <h2 className="mb-4 text-2xl font-semibold break-words text-foreground">
            {note.data?.title ?? path}
          </h2>
          {editing && note.data ? (
            <textarea
              autoFocus
              value={content}
              onChange={(event) => {
                setDraft(event.target.value);
                setSaveState("pending");
                autosave.schedule(event.target.value);
              }}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "s") {
                  event.preventDefault();
                  void autosave.flush();
                }
                if (event.key === "Escape") {
                  event.stopPropagation();
                  void finishEditing();
                }
              }}
              placeholder={gt`Start writing in Markdown…`}
              aria-label={gt`Note content`}
              className="field-sizing-content min-h-64 w-full flex-1 resize-none bg-transparent text-base leading-7 text-foreground outline-none placeholder:text-muted-foreground/60"
            />
          ) : note.data ? (
            <div
              className="min-h-32 flex-1"
              onDoubleClick={canWrite ? () => onEditingChange(true) : undefined}
            >
              {content.trim() === "" ? (
                <p className="text-sm text-muted-foreground">
                  <T>This note is empty.</T>
                </p>
              ) : (
                <ChatMarkdown text={content} cwd={undefined} environmentId={environmentId} />
              )}
            </div>
          ) : note.error ? (
            <p className="text-sm text-muted-foreground">{note.error}</p>
          ) : (
            <div className="space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          )}
        </div>
      </ScrollArea>
    </>
  );
}
