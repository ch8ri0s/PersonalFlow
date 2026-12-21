// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings host matrix parts (Story 71.4): one host row (label, state shown
 * as text and icon, never by colour alone, its lifecycle actions and its
 * permissions) and the revoke confirmation.
 *
 * Story 92.8: the confirmation says, per host, that calls are refused at
 * once and the other assistants keep working; for a host the config writer
 * serves, that its entry and skills are removed; for `codex-cli`, that
 * ChatGPT desktop and Codex disconnect together. A row can show what the
 * revoke cleaned up (`cleanup`).
 */
import { FC, forwardRef, useState, type ReactNode, type Ref } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Ban,
  CircleDashed,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import type { AgentHostGrant } from '../../../ipc/operations';
import type {
  AgentHostGrantChanges,
  AgentHostLifecycleAction,
} from '../../../hooks/privacy/useAgentHostGrants';
import AgentHostPermissions from './AgentHostPermissions';
import { hostsKey } from './agentHostMatrixLabels';
import { hasWriterEntry } from './agentHostRevokeCleanup';

type HostState = AgentHostGrant['state'];

const STATE_ICONS: Readonly<Record<HostState, typeof CheckCircle2>> = {
  none: CircleDashed,
  pending: Clock,
  enabled: CheckCircle2,
  revoked: Ban,
};

const STATE_BADGE_VARIANT: Readonly<
  Record<HostState, 'default' | 'secondary' | 'outline' | 'destructive'>
> = {
  none: 'outline',
  pending: 'secondary',
  enabled: 'default',
  revoked: 'outline',
};

/** The lifecycle actions a state offers (Ignore = revoke on a pending host). */
const STATE_ACTIONS: Readonly<Record<HostState, AgentHostLifecycleAction[]>> = {
  // `listGrants` lists rows only, so no row is ever `none`.
  none: [],
  pending: ['enable', 'ignore'],
  enabled: ['revoke'],
  revoked: ['enable'],
};

/**
 * A host's state badge. `tabIndex=-1`: focus goes here after an approval
 * from Settings (Story 92.7), the result of that action.
 */
export const AgentHostStateBadge = forwardRef<
  HTMLSpanElement,
  { hostId: string; state: HostState }
>(function AgentHostStateBadge({ hostId, state }, ref) {
  const { tSettings } = useTranslation();
  const Icon = STATE_ICONS[state];
  // The shared Badge forwards no ref: the focus target wraps it.
  return (
    <span
      ref={ref}
      tabIndex={-1}
      className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={`agent-host-state-focus-${hostId}`}
    >
      <Badge
        variant={STATE_BADGE_VARIANT[state]}
        className="gap-1"
        data-testid={`agent-host-state-${hostId}`}
        data-state={state}
      >
        <Icon className="h-3 w-3" aria-hidden="true" />
        {tSettings(hostsKey(`state.${state}`))}
      </Badge>
    </span>
  );
});

/** The list's loading, load-failure (with Retry) and empty lines. */
export const AgentHostListStatus: FC<{
  status: 'loading' | 'ready' | 'error';
  empty: boolean;
  onRetry: () => void;
}> = ({ status, empty, onRetry }) => {
  const { tSettings } = useTranslation();
  if (status === 'error') {
    return (
      <div
        className="flex items-center gap-2"
        role="alert"
        data-testid="agent-host-error"
      >
        <p className="text-xs text-muted-foreground">
          {tSettings(hostsKey('loadFailed'))}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {tSettings(hostsKey('retry'))}
        </Button>
      </div>
    );
  }
  if (!empty) return null;
  const isLoading = status === 'loading';
  return (
    <p
      className="text-xs text-muted-foreground"
      data-testid={isLoading ? 'agent-host-loading' : 'agent-host-empty'}
    >
      {tSettings(hostsKey(isLoading ? 'loading' : 'empty'))}
    </p>
  );
};

/** The confirmation's sentences for one host, in order (Story 92.8). */
export function revokeConfirmKeys(hostId: string | null): string[] {
  const keys = ['revokeConfirm.description'];
  if (hostId && hasWriterEntry(hostId)) keys.push('revokeConfirm.removesEntry');
  if (hostId === 'codex-cli') keys.push('revokeConfirm.sharedConnection');
  return keys;
}

export const RevokeHostDialog: FC<{
  /** The host being revoked; `null` closes the dialog. */
  hostId: string | null;
  hostLabel: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ hostId, hostLabel, onCancel, onConfirm }) => {
  const { tSettings } = useTranslation();
  const host = hostLabel ?? '';
  return (
    <AlertDialog
      open={hostLabel !== null}
      onOpenChange={(open) => !open && onCancel()}
    >
      <AlertDialogContent data-testid="agent-host-revoke-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {tSettings(hostsKey('revokeConfirm.title'), { host })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {revokeConfirmKeys(hostId).map((key, index) => (
              <span key={key} data-testid={`agent-host-revoke-${key}`}>
                {index > 0 ? ' ' : ''}
                {tSettings(hostsKey(key), { host })}
              </span>
            ))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="agent-host-revoke-cancel">
            {tSettings(hostsKey('revokeConfirm.cancel'))}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            data-testid="agent-host-revoke-confirm"
          >
            {tSettings(hostsKey('revokeConfirm.confirm'))}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export interface AgentHostRowProps {
  grant: AgentHostGrant;
  hostLabel: string;
  busy: boolean;
  onLifecycle: (action: AgentHostLifecycleAction) => void;
  onUpdate: (changes: AgentHostGrantChanges) => void;
  /** Story 92.7: the state badge's ref (focused after an approval). */
  badgeRef?: Ref<HTMLSpanElement>;
  /** Story 92.8: what the last revoke cleaned up, under the row. */
  cleanup?: ReactNode;
}

export const AgentHostRow: FC<AgentHostRowProps> = ({
  grant,
  hostLabel,
  busy,
  onLifecycle,
  onUpdate,
  badgeRef,
  cleanup,
}) => {
  const { tSettings } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const hostId = grant.hostId;
  const permissionsId = `agent-host-permissions-region-${hostId}`;
  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <li
      className="rounded-md border border-border p-3"
      data-testid={`agent-host-row-${hostId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-foreground">
              {hostLabel}
            </span>
            <AgentHostStateBadge
              ref={badgeRef}
              hostId={hostId}
              state={grant.state}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {tSettings(hostsKey(`stateHint.${grant.state}`))}
          </p>
        </div>
        <div className="flex gap-2">
          {STATE_ACTIONS[grant.state].map((action) => (
            <Button
              key={action}
              type="button"
              size="sm"
              variant={action === 'enable' ? 'default' : 'outline'}
              disabled={busy}
              onClick={() => onLifecycle(action)}
              aria-label={tSettings(hostsKey(`actions.${action}Label`), {
                host: hostLabel,
              })}
              data-testid={`agent-host-${action}-${hostId}`}
            >
              {tSettings(hostsKey(`actions.${action}`))}
            </Button>
          ))}
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mt-2 gap-1 px-1"
        aria-expanded={expanded}
        aria-controls={expanded ? permissionsId : undefined}
        onClick={() => setExpanded((open) => !open)}
        data-testid={`agent-host-toggle-permissions-${hostId}`}
      >
        <Chevron className="h-4 w-4" aria-hidden="true" />
        {tSettings(
          hostsKey(
            expanded ? 'actions.hidePermissions' : 'actions.showPermissions'
          )
        )}
      </Button>
      {expanded && (
        <div
          id={permissionsId}
          role="region"
          aria-label={tSettings(hostsKey('actions.permissionsLabel'), {
            host: hostLabel,
          })}
        >
          <AgentHostPermissions
            grant={grant}
            hostLabel={hostLabel}
            disabled={busy}
            onUpdate={onUpdate}
          />
        </div>
      )}
      {cleanup}
    </li>
  );
};
