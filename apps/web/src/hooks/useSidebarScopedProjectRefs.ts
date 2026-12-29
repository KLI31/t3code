import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";

import {
  buildSidebarProjectSnapshots,
  resolveSidebarProjectScopeKeys,
} from "../sidebarProjectGrouping";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useProjects } from "../state/entities";
import { useUiStateStore } from "../uiStateStore";
import { useClientSettings } from "./useSettings";

/** The projects picked in the sidebar, across their environments, or null for all projects. */
export function useSidebarScopedProjectRefs(): ReadonlyArray<ScopedProjectRef> | null {
  const projects = useProjects();
  const scopeKeys = useUiStateStore((store) => store.sidebarProjectScopeKeys);
  const settings = useClientSettings(selectProjectGroupingSettings);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  if (scopeKeys.length === 0) return null;
  // Grouped like the sidebar, so a scoped repository covers its checkouts on every machine.
  const groups = buildSidebarProjectSnapshots({
    projects,
    groupScratchProjects: true,
    settings,
    primaryEnvironmentId,
    resolveEnvironmentLabel: () => null,
  });
  const keys = resolveSidebarProjectScopeKeys({ groups, keys: scopeKeys, settings });
  const refs = groups
    .filter((group) => !group.archived && keys.includes(group.projectKey))
    .flatMap((group) => group.memberProjectRefs);
  return refs.length === 0 ? null : refs;
}
