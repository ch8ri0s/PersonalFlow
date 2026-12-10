// SPDX-License-Identifier: EUPL-1.2
/**
 * AgentHostMatrix — "What assistants may do", the per-host matrix of the AI
 * Agent Access panel (Story 71.4; replaces the 69.9 D3 interim switches).
 *
 * One row per known host from `agent_host_grants`: its state (text and icon),
 * Enable / Revoke (pending hosts: Enable / Ignore, where Ignore = revoke),
 * and its permissions (per-tool mode, merge line, redacted fields, Summaries
 * Only). Every change goes through the privacy client to the single grant
 * writer and applies from that host's next call; a revoke also reaches the
 * host's live sessions. The other hosts are not touched.
 *
 * Story 92.7: Enable on a pending host opens the approval dialog
 * (`useAgentHostApproval`), and the list re-reads on
 * `app:agent-host-grants-changed`, so a first call shows live.
 *
 * Story 92.8: a confirmed Revoke goes through `kg:settings:revokeAssistant`
 * (the grant, then main removes the host's config entry and skills). The
 * row then shows what was removed, what to remove by hand, or a leftover
 * with Try again (`useRevokeCleanup`).
 *
 * Story 92.9: the rows also show what the launch repair did, read from main
 * on mount, on each reload and on `app:agent-host-grants-changed`
 * (`useMatrixRepairs`, inside `useMatrixRevoke`): an enabled row's "repaired, restart" or "could
 * not repair" line, and a revoked row's leftover with Try again.
 */
import { FC, useCallback, useState } from 'react';
import { useTranslation } from '../../../hooks';
import { useAgentHostApproval } from './useAgentHostApproval';
import {
  isApprovableHostId,
  useAgentHostGrants,
  type AgentHostGrantChanges,
  type AgentHostLifecycleAction,
} from '../../../hooks/privacy/useAgentHostGrants';
import type { AgentHostGrant } from '../../../ipc/operations';
import {
  AgentHostListStatus,
  AgentHostRow,
  RevokeHostDialog,
} from './AgentHostMatrix.parts';
import { agentHostLabel, hostsKey } from './agentHostMatrixLabels';
import { useMatrixRevoke } from './agentHostRevokeCleanup';

const LIFECYCLE_NOTE: Readonly<Record<AgentHostLifecycleAction, string>> = {
  enable: 'notes.enabled',
  revoke: 'notes.revoked',
  ignore: 'notes.ignored',
};

export interface AgentHostMatrixProps {
  /** The master `mcp_enabled` switch; a flip reloads the list. */
  agentAccessEnabled: boolean;
  /** Story 92.5: each new value reloads the list (a guided connect). */
  reloadRequest?: number;
  /** Story 92.7: an approval turned agent access on (the panel re-reads). */
  onAgentAccessOn?: () => void;
}

const AgentHostMatrix: FC<AgentHostMatrixProps> = ({
  agentAccessEnabled,
  reloadRequest = 0,
  onAgentAccessOn,
}) => {
  const { tSettings } = useTranslation();
  const {
    grants,
    status,
    isHostBusy,
    reload,
    changeLifecycle,
    approve,
    revoke,
    changeGrant,
  } = useAgentHostGrants(`${agentAccessEnabled}:${reloadRequest}`);
  const [note, setNote] = useState<string | null>(null);
  const [revokeHostId, setRevokeHostId] = useState<string | null>(null);

  const labelOf = useCallback(
    (hostId: string) => agentHostLabel(hostId, tSettings),
    [tSettings]
  );
  const { runRevoke, renderCleanup } = useMatrixRevoke({
    grants,
    revoke,
    isHostBusy,
    labelOf,
    setNote,
    // Story 92.9: one `app:agent-host-grants-changed` subscription reloads
    // the grants and the launch-repair outcomes.
    reloadGrants: reload,
    reloadKey: `${agentAccessEnabled}:${reloadRequest}`,
  });

  const runLifecycle = useCallback(
    async (hostId: string, action: AgentHostLifecycleAction) => {
      setNote(null);
      const saved = await changeLifecycle(hostId, action);
      setNote(
        tSettings(
          hostsKey(saved ? LIFECYCLE_NOTE[action] : 'notes.updateFailed'),
          { host: labelOf(hostId) }
        )
      );
    },
    [changeLifecycle, labelOf, tSettings]
  );

  const approval = useAgentHostApproval({
    agentAccessEnabled,
    approve,
    onSettled: useCallback(
      (hostId: string, approved: boolean) => {
        setNote(
          tSettings(
            hostsKey(approved ? LIFECYCLE_NOTE.enable : 'notes.updateFailed'),
            { host: labelOf(hostId) }
          )
        );
        if (approved) onAgentAccessOn?.();
      },
      [labelOf, onAgentAccessOn, tSettings]
    ),
  });
  const { requestApproval } = approval;

  const handleLifecycle = useCallback(
    (grant: AgentHostGrant, action: AgentHostLifecycleAction) => {
      // Revoking an enabled host asks first; enabling a pending one asks
      // for approval (92.7). Ignore and re-enabling a revoked host are direct.
      if (action === 'revoke') {
        setRevokeHostId(grant.hostId);
        return;
      }
      if (
        action === 'enable' &&
        grant.state === 'pending' &&
        isApprovableHostId(grant.hostId)
      ) {
        setNote(null);
        requestApproval(grant.hostId);
        return;
      }
      void runLifecycle(grant.hostId, action);
    },
    [requestApproval, runLifecycle]
  );

  const confirmRevoke = useCallback(() => {
    const hostId = revokeHostId;
    setRevokeHostId(null);
    if (hostId) void runRevoke(hostId);
  }, [revokeHostId, runRevoke]);

  const handleUpdate = useCallback(
    async (hostId: string, changes: AgentHostGrantChanges) => {
      setNote(null);
      const saved = await changeGrant(hostId, changes);
      setNote(
        tSettings(hostsKey(saved ? 'notes.saved' : 'notes.updateFailed'), {
          host: labelOf(hostId),
        })
      );
    },
    [labelOf, tSettings, changeGrant]
  );

  return (
    <section className="space-y-3" data-testid="agent-host-matrix">
      <div>
        <h4 className="text-sm font-medium text-foreground">
          {tSettings(hostsKey('title'))}
        </h4>
        <p className="text-xs text-muted-foreground">
          {tSettings(hostsKey('description'))}
        </p>
      </div>

      <AgentHostListStatus
        status={status}
        empty={grants.length === 0}
        onRetry={reload}
      />
      {status !== 'error' && grants.length > 0 && (
        <ul className="space-y-2" aria-label={tSettings(hostsKey('title'))}>
          {grants.map((grant) => (
            <AgentHostRow
              key={grant.hostId}
              grant={grant}
              hostLabel={labelOf(grant.hostId)}
              busy={isHostBusy(grant.hostId)}
              onLifecycle={(action) => handleLifecycle(grant, action)}
              badgeRef={approval.badgeRef(grant.hostId)}
              onUpdate={(changes) => void handleUpdate(grant.hostId, changes)}
              cleanup={renderCleanup(grant)}
            />
          ))}
        </ul>
      )}

      <p
        role="status"
        aria-live="polite"
        className={
          note
            ? 'text-xs text-muted-foreground bg-muted p-2 rounded'
            : 'sr-only'
        }
        data-testid="agent-host-note"
      >
        {note}
      </p>

      <RevokeHostDialog
        hostId={revokeHostId}
        hostLabel={revokeHostId ? labelOf(revokeHostId) : null}
        onCancel={() => setRevokeHostId(null)}
        onConfirm={confirmRevoke}
      />
      {approval.dialog}
    </section>
  );
};

export default AgentHostMatrix;
