import {
  parseScopedThreadKey,
  scopedProjectKey,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { randomUUID } from "../../lib/utils";

// ponytail: one cap across projects; the bar shows a project's share. Count per project if one crowds out another.
export const MAX_TABS = 30;
const SEPARATOR = "\u001f";

/** A top-level tab: a thread, an unsent draft, or a file or terminal that belongs to a thread. */
export type WorkspaceTab =
  | { readonly kind: "thread"; readonly threadRef: ScopedThreadRef }
  | { readonly kind: "draft"; readonly draftId: string }
  | { readonly kind: "file"; readonly threadRef: ScopedThreadRef; readonly path: string }
  | { readonly kind: "terminal"; readonly threadRef: ScopedThreadRef; readonly terminalId: string };

export function fileTabKey(threadKey: string, path: string): string {
  return ["file", threadKey, path].join(SEPARATOR);
}

export function terminalTabKey(threadKey: string, terminalId: string): string {
  return ["terminal", threadKey, terminalId].join(SEPARATOR);
}

export function draftTabKey(draftId: string): string {
  return ["draft", draftId].join(SEPARATOR);
}

export function parseWorkspaceTab(key: string): WorkspaceTab | null {
  const [kind, threadKey, value] = key.split(SEPARATOR);
  if (kind === "draft" && threadKey && value === undefined) return { kind, draftId: threadKey };
  if (value === undefined) {
    const threadRef = parseScopedThreadKey(key);
    return threadRef ? { kind: "thread", threadRef } : null;
  }
  const threadRef = threadKey ? parseScopedThreadKey(threadKey) : null;
  if (!threadRef || !value) return null;
  if (kind === "file") return { kind, threadRef, path: value };
  if (kind === "terminal") return { kind, threadRef, terminalId: value };
  return null;
}

/** The projects whose tabs the bar shows. */
export interface TabProjectScope {
  readonly projectRefs: ReadonlyArray<ScopedProjectRef>;
  /** `environmentId:threadId` keys of their threads. */
  readonly threadKeys: ReadonlySet<string>;
}

/**
 * The open tabs of the scoped projects, in order, plus `keep` (the tabs on screen).
 * `draftProjectKey` places a draft, or a file or terminal of a draft not sent yet.
 */
export function scopedTabKeys(
  keys: ReadonlyArray<string>,
  scope: TabProjectScope | null,
  draftProjectKey: (tab: WorkspaceTab) => string | null,
  ...keep: ReadonlyArray<string | null>
): ReadonlyArray<string> {
  if (scope === null) return keys;
  const projectKeys = new Set(scope.projectRefs.map(scopedProjectKey));
  return keys.filter((key) => {
    if (keep.includes(key)) return true;
    const tab = parseWorkspaceTab(key);
    if (!tab) return false;
    if (tab.kind !== "draft" && scope.threadKeys.has(scopedThreadKey(tab.threadRef))) return true;
    const projectKey = draftProjectKey(tab);
    return projectKey !== null && projectKeys.has(projectKey);
  });
}

export type WorkspaceSplitDirection = "right" | "down";

/** A second pane beside (right) or under (down) the routed thread, showing another open tab. */
export interface WorkspaceSplit {
  readonly key: string;
  readonly direction: WorkspaceSplitDirection;
  /** The routed pane's share of the space, 0..1. */
  readonly ratio: number;
}

/**
 * `keys` plus `key` at the end. Past the cap the oldest unpinned tab goes, so a pinned
 * tab is never closed for room.
 */
function withTab(
  keys: ReadonlyArray<string>,
  pinned: ReadonlyArray<string>,
  key: string,
): ReadonlyArray<string> {
  if (keys.includes(key)) return keys;
  const next = [...keys, key];
  if (next.length <= MAX_TABS) return next;
  const evict = next.findIndex((open) => open !== key && !pinned.includes(open));
  if (evict !== -1) next.splice(evict, 1);
  return next;
}

export const TAB_GROUP_COLORS = [
  "blue",
  "red",
  "yellow",
  "green",
  "pink",
  "purple",
  "cyan",
  "orange",
  "grey",
] as const;
export type TabGroupColor = (typeof TAB_GROUP_COLORS)[number];

/** A named, colored run of adjacent unpinned tabs that can fold down to its label. */
export interface WorkspaceTabGroup {
  readonly id: string;
  readonly title: string;
  readonly color: TabGroupColor;
  readonly collapsed: boolean;
}

type GroupFields = Pick<WorkspaceTabsState, "keys" | "pinned" | "tabGroup" | "groups">;

/** `keys` with `key` moved to just after `anchor`. */
function placeAfter(keys: ReadonlyArray<string>, key: string, anchor: string) {
  const next = keys.filter((open) => open !== key);
  next.splice(next.indexOf(anchor) + 1, 0, key);
  return next;
}

/** Takes `key` out of its group, setting it just past the group's other tabs so the group stays one run. */
function leaveGroup(state: GroupFields, key: string): Pick<GroupFields, "keys" | "tabGroup"> {
  const groupId = state.tabGroup[key];
  if (groupId === undefined) return state;
  const { [key]: _left, ...tabGroup } = state.tabGroup;
  const last = state.keys.findLast((open) => open !== key && state.tabGroup[open] === groupId);
  return { keys: last ? placeAfter(state.keys, key, last) : state.keys, tabGroup };
}

/** Drops memberships of tabs that closed or got pinned, and groups left with no tabs. */
function pruneGroups(state: GroupFields): Pick<GroupFields, "tabGroup" | "groups"> {
  const tabGroup = Object.fromEntries(
    Object.entries(state.tabGroup).filter(
      ([key]) => state.keys.includes(key) && !state.pinned.includes(key),
    ),
  );
  const used = new Set(Object.values(tabGroup));
  const groups = state.groups.filter((group) => used.has(group.id));
  return {
    tabGroup:
      Object.keys(tabGroup).length === Object.keys(state.tabGroup).length
        ? state.tabGroup
        : tabGroup,
    groups: groups.length === state.groups.length ? state.groups : groups,
  };
}

interface WorkspaceTabsState {
  /** Tab keys, left to right, pinned ones first. Per browser: each client keeps its own open set. */
  readonly keys: ReadonlyArray<string>;
  readonly pinned: ReadonlyArray<string>;
  /** The open file or terminal tab shown over the routed thread, or null for the thread itself. */
  readonly surfaceKey: string | null;
  readonly split: WorkspaceSplit | null;
  readonly groups: ReadonlyArray<WorkspaceTabGroup>;
  /** Tab key to its group id. A group's tabs always sit next to each other in `keys`. */
  readonly tabGroup: Readonly<Record<string, string>>;
  open: (key: string) => void;
  /** Opens a file or terminal tab and shows it. */
  showSurface: (key: string) => void;
  hideSurface: () => void;
  close: (key: string) => void;
  /** Swaps `from` for `to` in place, as when a draft tab becomes its sent thread. */
  replace: (from: string, to: string) => void;
  /** Moves `from` to where `to` sits, as when a tab is dragged onto another. Pinned tabs stay first. */
  move: (from: string, to: string) => void;
  togglePin: (key: string) => void;
  openSplit: (key: string, direction: WorkspaceSplitDirection) => void;
  /** Shows `key` in the split pane, keeping its direction and size. */
  setSplitKey: (key: string) => void;
  setSplitRatio: (ratio: number) => void;
  closeSplit: () => void;
  /** Starts a group holding `key`, unpinning it first. Returns the new group's id, or null if `key` is not open. */
  createGroup: (key: string) => string | null;
  /** Moves `key` to the end of the group. */
  addToGroup: (key: string, groupId: string) => void;
  removeFromGroup: (key: string) => void;
  updateGroup: (
    groupId: string,
    patch: Partial<Pick<WorkspaceTabGroup, "title" | "color" | "collapsed">>,
  ) => void;
  /** Dissolves the group; its tabs stay open where they are. */
  ungroup: (groupId: string) => void;
  /** Moves the whole group to where `to` sits, past `to`'s own group if it has one. */
  moveGroup: (groupId: string, to: string) => void;
}

export const useWorkspaceTabsStore = create<WorkspaceTabsState>()(
  persist(
    (rawSet, get) => {
      // Every change runs through here, so a closed, evicted, or pinned tab never stays in a group.
      const set = (
        update: (state: WorkspaceTabsState) => Partial<WorkspaceTabsState> | WorkspaceTabsState,
      ) =>
        rawSet((state) => {
          const next = update(state);
          return next === state ? state : { ...next, ...pruneGroups({ ...state, ...next }) };
        });
      const unpinned = (state: GroupFields, key: string): Pick<GroupFields, "keys" | "pinned"> =>
        state.pinned.includes(key)
          ? {
              pinned: state.pinned.filter((open) => open !== key),
              keys: [
                ...state.keys.filter((open) => open !== key && state.pinned.includes(open)),
                key,
                ...state.keys.filter((open) => open !== key && !state.pinned.includes(open)),
              ],
            }
          : state;
      return {
        keys: [],
        pinned: [],
        surfaceKey: null,
        split: null,
        groups: [],
        tabGroup: {},
        open: (key) =>
          set((state) =>
            state.keys.includes(key) ? state : { keys: withTab(state.keys, state.pinned, key) },
          ),
        showSurface: (key) =>
          set((state) => ({ surfaceKey: key, keys: withTab(state.keys, state.pinned, key) })),
        hideSurface: () =>
          set((state) => (state.surfaceKey === null ? state : { surfaceKey: null })),
        close: (key) =>
          set((state) => ({
            keys: state.keys.filter((open) => open !== key),
            pinned: state.pinned.filter((open) => open !== key),
            surfaceKey: state.surfaceKey === key ? null : state.surfaceKey,
            split: state.split?.key === key ? null : state.split,
          })),
        replace: (from, to) =>
          set((state) => ({
            keys: state.keys.includes(to)
              ? state.keys.filter((open) => open !== from)
              : state.keys.map((open) => (open === from ? to : open)),
            pinned: state.pinned.includes(from)
              ? [...state.pinned.filter((open) => open !== from && open !== to), to]
              : state.pinned,
            surfaceKey: state.surfaceKey === from ? null : state.surfaceKey,
            tabGroup:
              state.tabGroup[from] === undefined || state.keys.includes(to)
                ? state.tabGroup
                : { ...state.tabGroup, [to]: state.tabGroup[from] },
          })),
        move: (from, to) =>
          set((state) => {
            const index = state.keys.indexOf(to);
            if (from === to || index === -1 || !state.keys.includes(from)) return state;
            if (state.pinned.includes(from) !== state.pinned.includes(to)) return state;
            const keys = state.keys.filter((open) => open !== from);
            keys.splice(index, 0, from);
            // The dragged tab lands beside `to` and joins its group, as in browsers.
            const { [from]: _left, ...tabGroup } = state.tabGroup;
            const target = state.tabGroup[to];
            return {
              keys,
              tabGroup: target === undefined ? tabGroup : { ...tabGroup, [from]: target },
            };
          }),
        togglePin: (key) =>
          set((state) => {
            if (!state.keys.includes(key)) return state;
            const pinned = state.pinned.includes(key)
              ? state.pinned.filter((open) => open !== key)
              : [...state.pinned, key];
            const others = state.keys.filter((open) => open !== key);
            // Either way the tab lands at the seam: last pinned, or first unpinned.
            return {
              pinned,
              keys: [
                ...others.filter((open) => pinned.includes(open)),
                key,
                ...others.filter((open) => !pinned.includes(open)),
              ],
            };
          }),
        openSplit: (key, direction) =>
          set((state) => ({
            keys: withTab(state.keys, state.pinned, key),
            split: { key, direction, ratio: state.split?.ratio ?? 0.5 },
          })),
        setSplitKey: (key) =>
          set((state) => (state.split ? { split: { ...state.split, key } } : state)),
        setSplitRatio: (ratio) =>
          set((state) =>
            state.split ? { split: { ...state.split, ratio: clampSplitRatio(ratio) } } : state,
          ),
        closeSplit: () => set(() => ({ split: null })),
        createGroup: (key) => {
          const id = randomUUID();
          set((state) => {
            if (!state.keys.includes(key)) return state;
            const used = new Set(state.groups.map((group) => group.color));
            const color = TAB_GROUP_COLORS.find((entry) => !used.has(entry)) ?? "grey";
            const left = leaveGroup({ ...state, ...unpinned(state, key) }, key);
            return {
              ...unpinned(state, key),
              keys: left.keys,
              tabGroup: { ...left.tabGroup, [key]: id },
              groups: [...state.groups, { id, title: "", color, collapsed: false }],
            };
          });
          return get().tabGroup[key] === id ? id : null;
        },
        addToGroup: (key, groupId) =>
          set((state) => {
            if (!state.keys.includes(key) || state.tabGroup[key] === groupId) return state;
            const last = state.keys.findLast((open) => state.tabGroup[open] === groupId);
            if (!last) return state;
            const free = { ...state, ...unpinned(state, key) };
            const { [key]: _left, ...tabGroup } = free.tabGroup;
            return {
              pinned: free.pinned,
              keys: placeAfter(free.keys, key, last),
              tabGroup: { ...tabGroup, [key]: groupId },
            };
          }),
        removeFromGroup: (key) => set((state) => leaveGroup(state, key)),
        updateGroup: (groupId, patch) =>
          set((state) => ({
            groups: state.groups.map((group) =>
              group.id === groupId ? { ...group, ...patch } : group,
            ),
          })),
        moveGroup: (groupId, to) =>
          set((state) => {
            const block = state.keys.filter((open) => state.tabGroup[open] === groupId);
            const first = block[0];
            if (!first || block.includes(to) || !state.keys.includes(to)) return state;
            if (state.pinned.includes(to)) return state;
            const rest = state.keys.filter((open) => state.tabGroup[open] !== groupId);
            // Landing inside another group would split it, so the block goes to that group's edge.
            const targetGroup = state.tabGroup[to];
            const anchors =
              targetGroup === undefined
                ? [to]
                : rest.filter((open) => state.tabGroup[open] === targetGroup);
            const movingRight = state.keys.indexOf(to) > state.keys.indexOf(first);
            const index = movingRight
              ? rest.indexOf(anchors.at(-1)!) + 1
              : rest.indexOf(anchors[0]!);
            rest.splice(index, 0, ...block);
            return { keys: rest };
          }),
        ungroup: (groupId) =>
          set((state) => ({
            tabGroup: Object.fromEntries(
              Object.entries(state.tabGroup).filter(([, id]) => id !== groupId),
            ),
          })),
      };
    },
    {
      name: "t3code:workspace-tabs:v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        keys: state.keys,
        pinned: state.pinned,
        split: state.split,
        groups: state.groups,
        tabGroup: state.tabGroup,
      }),
    },
  ),
);

/** The tab to show after closing `key`: its right neighbor, else its left one, or the reverse. */
export function neighborTabKey(
  keys: ReadonlyArray<string>,
  key: string,
  options?: { readonly preferPrevious?: boolean },
): string | null {
  const index = keys.indexOf(key);
  if (index === -1) return null;
  const [previous, next] = [keys[index - 1], keys[index + 1]];
  return (options?.preferPrevious ? (previous ?? next) : (next ?? previous)) ?? null;
}

const MIN_SPLIT_RATIO = 0.2;
const SPLIT_SNAPS = [1 / 3, 1 / 2, 2 / 3];
/** How close, in pixels, a dragged handle must come to a snap spot to take it. */
const SPLIT_SNAP_PX = 12;

function clampSplitRatio(ratio: number): number {
  return Math.min(1 - MIN_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

/** Where a handle dragged to `ratio` of a `sizePx` container rests: a nearby snap spot, else `ratio`. */
export function snapSplitRatio(ratio: number, sizePx: number): { ratio: number; snapped: boolean } {
  const snap = SPLIT_SNAPS.find((spot) => Math.abs(spot - ratio) * sizePx <= SPLIT_SNAP_PX);
  return snap === undefined
    ? { ratio: clampSplitRatio(ratio), snapped: false }
    : { ratio: snap, snapped: true };
}
