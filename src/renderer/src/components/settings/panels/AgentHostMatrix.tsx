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
 */
import { FC, useCallback, useState } from 'react';
import { Button } from '../../../ui';
import { useTranslation } from '../../../hooks';
import {
  useAgentHostGrants,
  type AgentHostGrantChanges,
  type AgentHostLifecycleAction,
} from '../../../hooks/privacy/useAgentHostGrants';
import { AgentHostRow, RevokeHostDialog } from './AgentHostMatrix.parts';
import { agentHostLabel, hostsKey } from './agentHostMatrixLabels';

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
}

const AgentHostMatrix: FC<AgentHostMatrixProps> = ({
  agentAccessEnabled,
  reloadRequest = 0,
}) => {
  const { tSettings } = useTranslation();
  const { grants, status, isHostBusy, reload, changeLifecycle, changeGrant } =
    useAgentHostGrants(`${agentAccessEnabled}:${reloadRequest}`);
  const [note, setNote] = useState<string | null>(null);
  const [revokeHostId, setRevokeHostId] = useState<string | null>(null);

  const labelOf = useCallback(
    (hostId: string) => agentHostLabel(hostId, tSettings),
    [tSettings]
  );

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

  const handleLifecycle = useCallback(
    (hostId: string, action: AgentHostLifecycleAction) => {
      // Revoking an enabled host asks first; Enable and Ignore are undoable.
      if (action === 'revoke') {
        setRevokeHostId(hostId);
        return;
      }
      void runLifecycle(hostId, action);
    },
    [runLifecycle]
  );

  const confirmRevoke = useCallback(() => {
    const hostId = revokeHostId;
    setRevokeHostId(null);
    if (hostId) void runLifecycle(hostId, 'revoke');
  }, [revokeHostId, runLifecycle]);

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

      {status === 'loading' && grants.length === 0 && (
        <p
          className="text-xs text-muted-foreground"
          data-testid="agent-host-loading"
        >
          {tSettings(hostsKey('loading'))}
        </p>
      )}
      {status === 'error' && (
        <div
          className="flex items-center gap-2"
          role="alert"
          data-testid="agent-host-error"
        >
          <p className="text-xs text-muted-foreground">
            {tSettings(hostsKey('loadFailed'))}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            {tSettings(hostsKey('retry'))}
          </Button>
        </div>
      )}
      {status === 'ready' && grants.length === 0 && (
        <p
          className="text-xs text-muted-foreground"
          data-testid="agent-host-empty"
        >
          {tSettings(hostsKey('empty'))}
        </p>
      )}
      {status !== 'error' && grants.length > 0 && (
        <ul className="space-y-2" aria-label={tSettings(hostsKey('title'))}>
          {grants.map((grant) => (
            <AgentHostRow
              key={grant.hostId}
              grant={grant}
              hostLabel={labelOf(grant.hostId)}
              busy={isHostBusy(grant.hostId)}
              onLifecycle={(action) => handleLifecycle(grant.hostId, action)}
              onUpdate={(changes) => void handleUpdate(grant.hostId, changes)}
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
        hostLabel={revokeHostId ? labelOf(revokeHostId) : null}
        onCancel={() => setRevokeHostId(null)}
        onConfirm={confirmRevoke}
      />
    </section>
  );
};

export default AgentHostMatrix;
