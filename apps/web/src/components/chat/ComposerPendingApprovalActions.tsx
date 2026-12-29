import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type {
  ProviderApprovalDecision,
  ProviderApprovalOption,
} from "@t3tools/contracts/providerPolicy";
import { PROJECT_APPROVAL_LABEL } from "@t3tools/client-runtime/state/thread-requests";
import { msg, useGT, useMessages } from "gt-react";
import { memo } from "react";
import {
  CheckCheckIcon,
  CheckIcon,
  EllipsisIcon,
  type LucideIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { composerFloatingLayerProps } from "./composerEventScope";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { Unresolved } from "~/i18n/messages";
import { useEnvironmentScope } from "../../state/session";

interface ComposerPendingApprovalActionsProps {
  environmentId: EnvironmentId;
  requestId: RuntimeRequestId;
  isResponding: boolean;
  canRespond: boolean;
  disabled?: boolean;
  options?: ReadonlyArray<ProviderApprovalOption> | undefined;
  onRespondToApproval: (
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision,
  ) => Promise<unknown>;
}

const DEFAULT_APPROVAL_OPTIONS = [
  {
    decision: "cancel",
    label: msg({ context: "verb, response to an approval request" })`Cancel`,
  },
  {
    decision: "decline",
    label: msg({ context: "verb, response to an approval request" })`Decline`,
  },
  { decision: "acceptForSession", label: msg("Always allow this session") },
  {
    decision: "accept",
    label: msg({ context: "verb, response to an approval request" })`Approve`,
  },
] satisfies ReadonlyArray<Unresolved<ProviderApprovalOption>>;

// Approve first, then the standing grants, then Decline; anything else (Cancel) waits in the menu.
const BUTTON_ORDER: ReadonlyArray<ProviderApprovalDecision> = [
  "accept",
  "acceptForSession",
  "acceptAlways",
  "decline",
];

const DECISION_ICON: Record<ProviderApprovalDecision, LucideIcon> = {
  accept: CheckIcon,
  acceptForSession: CheckCheckIcon,
  acceptAlways: CheckCheckIcon,
  decline: XIcon,
  cancel: XIcon,
};

export const ComposerPendingApprovalActions = memo(function ComposerPendingApprovalActions({
  environmentId,
  requestId,
  isResponding,
  canRespond,
  disabled = false,
  options: providerOptions,
  onRespondToApproval,
}: ComposerPendingApprovalActionsProps) {
  const gt = useGT();
  const m = useMessages();
  const canRememberApproval = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  // Provider options carry server-authored labels; only the built-in defaults are translated.
  const allOptions: ReadonlyArray<ProviderApprovalOption> =
    providerOptions ??
    DEFAULT_APPROVAL_OPTIONS.map((option) => ({ ...option, label: m(option.label) }));
  const options = allOptions.filter((option) => option.scope !== "project" || canRememberApproval);
  const blocked = disabled || isResponding || !canRespond;
  const respond = (decision: ProviderApprovalDecision) => {
    if (!blocked) void onRespondToApproval(requestId, decision);
  };
  const buttonOptions = BUTTON_ORDER.flatMap((decision) =>
    options.filter((option) => option.decision === decision),
  );
  const moreOptions = options.filter((option) => !BUTTON_ORDER.includes(option.decision));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {buttonOptions.map((option) => {
        const Icon = option.warning ? TriangleAlertIcon : DECISION_ICON[option.decision];
        const button = (
          <Button
            key={option.decision}
            size="xs"
            variant={option.decision === "accept" ? "default" : "outline"}
            disabled={blocked}
            aria-description={option.warning}
            onClick={() => respond(option.decision)}
          >
            <Icon aria-hidden />
            <span className="max-w-56 truncate">{option.label}</span>
          </Button>
        );
        return option.warning ? (
          <SharedTooltipTrigger key={option.decision} render={button} label={option.warning} />
        ) : (
          button
        );
      })}
      {moreOptions.length > 0 ? (
        <Menu>
          <MenuTrigger
            disabled={blocked}
            render={
              <Button size="icon-xs" variant="ghost" aria-label={gt`More approval options`} />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup {...composerFloatingLayerProps} side="top" align="end" width="content">
            {moreOptions.map((option) => {
              const item = (
                <MenuItem
                  key={option.decision}
                  disabled={blocked}
                  aria-description={option.warning}
                  onClick={() => respond(option.decision)}
                >
                  {option.warning ? <TriangleAlertIcon className="size-3 text-warning" /> : null}
                  <span className="min-w-0 whitespace-normal wrap-break-word">
                    {option.scope === "project" ? m(PROJECT_APPROVAL_LABEL) : option.label}
                  </span>
                </MenuItem>
              );
              return option.warning ? (
                <SharedTooltipTrigger key={option.decision} render={item} label={option.warning} />
              ) : (
                item
              );
            })}
          </MenuPopup>
        </Menu>
      ) : null}
    </div>
  );
});
