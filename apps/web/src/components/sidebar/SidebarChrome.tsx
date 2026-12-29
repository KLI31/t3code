import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChartNoAxesColumnIcon,
  SettingsIcon,
  GiftIcon,
  ListTodoIcon,
  StickyNoteIcon,
  ZapIcon,
} from "lucide-react";
import { T, useGT } from "gt-react";
import { memo } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { useAtomValue } from "@effect/atom-react";
import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { shortcutLabelForCommand } from "../../keybindings";
import {
  navigateHistory,
  useCanNavigateHistory,
  type HistoryDirection,
} from "../../navigationHistory";
import { hasMcpFailuresAtom } from "../../state/presentation";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useWrappedUnopened } from "../../state/wrappedNotice";
import { cn } from "../../lib/utils";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import { APP_BASE_NAME } from "../../branding";
import {
  resolveEnvironmentIdentificationPillLabel,
  resolveSidebarStageBackdropVariant,
  SidebarStageBackdrop,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebarMobile,
} from "../ui/sidebar";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { IssueGlyph } from "../issue/issuePresentation";
import { isSidebarUtilityPage, useNavigateToMainApp } from "./mainAppLocation";
import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";
import { SpotifyMiniPlayer } from "../../spotify/SpotifyMiniPlayer";
import { SidebarHostPressureWarning } from "./SidebarHostPressureWarning";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";
import { SidebarUpdateArchitectureWarning, SidebarUpdatePill } from "./SidebarUpdatePill";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { observeResize } from "~/lib/observeResize";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
}: {
  isElectron: boolean;
}) {
  const stageLabel = useEnvironmentStageLabel();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const gt = useGT();
  const backdropVariant = resolveSidebarStageBackdropVariant(
    stageLabel,
    environmentIdentificationMode,
  );
  const pillLabel =
    environmentIdentificationMode === "pill"
      ? resolveEnvironmentIdentificationPillLabel(stageLabel)
      : null;

  return (
    <div
      className={cn(
        "relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 pr-3",
        isElectron && "drag-region",
      )}
    >
      {backdropVariant ? <SidebarStageBackdrop variant={backdropVariant} /> : null}
      <div className="relative top-[calc(var(--workspace-controls-top)-env(safe-area-inset-top))] z-10 ml-[calc(var(--workspace-controls-left)-env(safe-area-inset-left))] flex shrink-0 items-center md:hidden">
        <SidebarTrigger
          variant={backdropVariant ? "media-navigation" : "ghost"}
          className="relative top-auto translate-y-0"
          aria-label={gt`Toggle main sidebar`}
        />
      </div>
      <div className="relative z-10 flex h-8 min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 overflow-hidden py-0.5">
        {pillLabel ? (
          <div className="ml-[var(--workspace-titlebar-content-left)] flex h-7 items-center">
            <Badge data-environment-identification="pill" size="sm" variant="secondary">
              {pillLabel}
            </Badge>
          </div>
        ) : null}
        {/* As in monocode, history sits at the rail's top-right, beside the window controls row. */}
        <div className="ml-auto hidden items-center md:flex">
          <HistoryNavigationButton direction="back" onBackdrop={backdropVariant !== null} />
          <HistoryNavigationButton direction="forward" onBackdrop={backdropVariant !== null} />
        </div>
      </div>
    </div>
  );
});

export function SidebarBrandWidthProbe({
  isElectron,
  onWidthChange,
}: {
  isElectron: boolean;
  onWidthChange: (width: number) => void;
}) {
  const observeWidth = (probe: HTMLDivElement) => {
    return observeResize(probe, ([entry]) => {
      if (entry) onWidthChange(entry.borderBoxSize[0]?.inlineSize ?? probe.offsetWidth);
    });
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none invisible fixed top-0 left-0 flex w-max border-r border-transparent pr-3"
      ref={observeWidth}
    >
      <div className="ml-[var(--workspace-titlebar-content-left)] flex gap-1">
        <SidebarBrandMark onBackdrop={false} />
        {isElectron ? <div className="w-[calc(2*var(--workspace-titlebar-control-size))]" /> : null}
      </div>
    </div>
  );
}

function HistoryNavigationButton({
  direction,
  onBackdrop,
}: {
  direction: HistoryDirection;
  onBackdrop: boolean;
}) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const enabled = useCanNavigateHistory(direction);
  const gt = useGT();
  const label = direction === "back" ? gt`Go back` : gt`Go forward`;
  const shortcutLabel = shortcutLabelForCommand(
    keybindings,
    direction === "back" ? "navigation.back" : "navigation.forward",
  );
  const Icon = direction === "back" ? ArrowLeftIcon : ArrowRightIcon;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          aria-label={label}
          className={cn(
            "[-webkit-app-region:no-drag]",
            onBackdrop && "relative top-auto translate-y-0",
          )}
          disabled={!enabled}
          onClick={() => navigateHistory(direction)}
          size="icon-sm"
          variant={onBackdrop ? "media-navigation" : "ghost"}
        />
      }
      label={
        <>
          {label}
          {shortcutLabel ? ` (${shortcutLabel})` : ""}
        </>
      }
      side="bottom"
    >
      <Icon className="size-3.5" />
    </SharedTooltipTrigger>
  );
}

function SidebarBrandMark({ onBackdrop }: { onBackdrop: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1 text-sm font-medium tracking-tight">
      <span
        className={cn(
          "truncate [text-box:trim-both_cap_alphabetic] supports-[text-box:trim-both_cap_alphabetic]:py-1",
          onBackdrop ? "text-white" : "text-foreground",
        )}
      >
        {APP_BASE_NAME}
      </span>
    </span>
  );
}

export function SidebarPrimaryNavItems() {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const pathname = useLocation({ select: (location) => location.pathname });
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const isWrappedUnopened = useWrappedUnopened();
  const [hiddenEntries] = useHiddenNavigationEntries();
  const go = (open: () => void) => {
    if (isMobile) setOpenMobile(false);
    open();
  };

  return (
    <>
      {pullRequestsSupported && !hiddenEntries.includes("pullRequests") ? (
        <SidebarMenuItem>
          <SidebarMenuButton
            type="button"
            isActive={pathname.startsWith("/pull-requests")}
            onClick={() =>
              go(
                () =>
                  void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() }),
              )
            }
          >
            <PullRequestGlyph.pullRequest />
            <span>
              <T>Pull requests</T>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ) : null}
      {issuesSupported && !hiddenEntries.includes("issues") ? (
        <SidebarMenuItem>
          <SidebarMenuButton
            type="button"
            isActive={pathname.startsWith("/issues")}
            onClick={() =>
              go(() => void navigate({ to: "/issues", search: readIssueListPreferences() }))
            }
          >
            <IssueGlyph.issue />
            <span>
              <T context="sidebar link to the list of issues">Issues</T>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ) : null}
      {!hiddenEntries.includes("usage") ? (
        <SidebarMenuItem>
          <SidebarMenuButton
            type="button"
            isActive={pathname.startsWith("/usage")}
            onClick={() => go(() => void navigate({ to: "/usage" }))}
          >
            <ChartNoAxesColumnIcon />
            <span>
              <T>Usage</T>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ) : null}
      <SidebarMenuItem>
        <SidebarMenuButton
          type="button"
          isActive={pathname.startsWith("/notes")}
          onClick={() => go(() => void navigate({ to: "/notes" }))}
        >
          <StickyNoteIcon />
          <span>
            <T>Notes</T>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          type="button"
          isActive={pathname.startsWith("/tasks")}
          onClick={() => go(() => void navigate({ to: "/tasks" }))}
        >
          <ListTodoIcon />
          <span>
            <T>Tasks</T>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          type="button"
          isActive={pathname.startsWith("/settings/scheduled-tasks")}
          onClick={() => go(() => void navigate({ to: "/settings/scheduled-tasks" }))}
        >
          <ZapIcon />
          <span>
            <T>Automations</T>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          type="button"
          isActive={pathname.startsWith("/wrapped")}
          onClick={() => go(() => void navigate({ to: "/wrapped" }))}
        >
          <GiftIcon />
          <span>{gt`Wrapped 2026`}</span>
          {isWrappedUnopened ? (
            <span
              aria-hidden
              className="absolute right-2 top-1/2 size-2 -translate-y-1/2 rounded-full bg-primary"
            />
          ) : null}
        </SidebarMenuButton>
      </SidebarMenuItem>
    </>
  );
}

const SidebarUtilityMenu = memo(function SidebarUtilityMenu() {
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const isOnUtilityPage = useLocation({
    select: (location) => isSidebarUtilityPage(location.pathname),
  });
  const hasMcpFailures = useAtomValue(hasMcpFailuresAtom);
  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const handleSettingsClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/settings" });
  };

  const handleBackClick = () => {
    closeMobileSidebar();
    void navigateToMainApp();
  };

  return (
    // Keep room for undo and updates at the minimum sidebar width.
    <SidebarMenu className="flex-row items-center">
      <SidebarMenuItem className="min-w-0 flex-1">
        {isOnUtilityPage ? (
          <SidebarMenuButton onClick={handleBackClick}>
            <ArrowLeftIcon />
            <span>
              <T>Back</T>
            </span>
          </SidebarMenuButton>
        ) : (
          <SidebarMenuButton onClick={handleSettingsClick}>
            <SettingsIcon />
            <span>
              <T>Settings</T>
            </span>
            {hasMcpFailures ? (
              <span
                aria-hidden
                className="absolute right-2 top-1/2 size-2 -translate-y-1/2 rounded-full bg-warning"
              />
            ) : null}
          </SidebarMenuButton>
        )}
      </SidebarMenuItem>
      <SidebarThreadUndoNotice />
      <SidebarHostPressureWarning />
      <SidebarUpdatePill />
    </SidebarMenu>
  );
});

export const SidebarChromeFooter = memo(function SidebarChromeFooter({
  isElectron,
}: {
  isElectron: boolean;
}) {
  return (
    <SidebarFooter className="@container">
      {/* Half the footer's gap: the icon buttons below already have space above their icons. */}
      <div className="-mb-1 flex flex-col gap-2 empty:hidden">
        <SidebarProviderUpdatePill />
        <SidebarUpdateArchitectureWarning />
        <SpotifyMiniPlayer />
      </div>
      <div className={cn(isElectron && "drag-region")}>
        <SidebarUtilityMenu />
      </div>
    </SidebarFooter>
  );
});
