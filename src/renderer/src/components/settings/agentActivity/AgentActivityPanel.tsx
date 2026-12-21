// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity (Story 71.6): what each assistant did, in plain sentences.
 *
 * - The list: agent calls only, newest first, filter chips by host and
 *   outcome, paged (offset, as the raw Audit Log, whose visual language it
 *   follows). Rows are keyed on the audit entry id.
 * - The header: a weekly local counter.
 * - The detail pane: "what did the agent see", plus an inline revoke for an
 *   enabled host. It takes the matrix's path (`useAgentHostGrants.revoke` →
 *   `kg:settings:revokeAssistant`: the grant, the ledger's live sessions,
 *   then the config entry and skills, Story 92.8) behind the same
 *   confirmation, so a revoke means the same thing everywhere. Its note
 *   follows the grant: done or failed.
 * - Live: the list reloads when main reports a new audit row.
 *
 * Privacy keeps the raw Audit Log.
 */
import React, { useCallback, useMemo, useState, type FC } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import type { AgentActivityEntry } from '../../../ipc/operations';
import { useAgentActivity } from '../../../hooks/privacy/useAgentActivity';
import { useAgentHostGrants } from '../../../hooks/privacy/useAgentHostGrants';
import { RevokeHostDialog } from '../panels/AgentHostMatrix.parts';
import { agentHostLabel } from '../panels/agentHostMatrixLabels';
import { AgentActivityCounter } from './AgentActivityCounter';
import {
  AgentActivityDetail,
  type AgentActivityRevokeProps,
} from './AgentActivityDetail';
import { AgentActivityFilters } from './AgentActivityFilters';
import { AgentActivityList } from './AgentActivityList';
import { agentActivityKey } from './agentActivitySentences';

type RevokeNote = AgentActivityRevokeProps['note'];

/** The inline revoke: confirmation, the 92.8 revoke and its outcome note. */
function useInlineRevoke(options: {
  /** Reloads the host list (a new host's first call adds a chip). */
  reloadKey: unknown;
  /** Called after a committed revoke (the counter's cloud flag may change). */
  onRevoked: () => void;
}) {
  const { reloadKey, onRevoked } = options;
  const { t, tSettings } = useTranslation();
  const hostGrants = useAgentHostGrants(reloadKey);
  const [confirmHostId, setConfirmHostId] = useState<string | null>(null);
  const [note, setNote] = useState<RevokeNote>(null);

  const confirm = useCallback(async () => {
    const hostId = confirmHostId;
    setConfirmHostId(null);
    if (!hostId) return;
    const host = agentHostLabel(hostId, tSettings);
    const { saved } = await hostGrants.revoke(hostId);
    if (saved) onRevoked();
    setNote({
      kind: saved ? 'done' : 'failed',
      text: t(agentActivityKey(saved ? 'revoke.done' : 'revoke.failed'), {
        host,
      }),
    });
  }, [confirmHostId, hostGrants, onRevoked, t, tSettings]);

  const isEnabled = useCallback(
    (hostId: string) =>
      hostGrants.grants.some(
        (grant) => grant.hostId === hostId && grant.state === 'enabled'
      ),
    [hostGrants.grants]
  );

  return {
    hostGrants,
    confirmHostId,
    setConfirmHostId,
    note,
    setNote,
    confirm,
    isEnabled,
  };
}

const AgentActivityPanel: FC = () => {
  const { t, tSettings } = useTranslation();
  const activity = useAgentActivity();
  const revoke = useInlineRevoke({
    reloadKey: activity.liveKey,
    onRevoked: activity.reloadCounter,
  });
  // The chosen entry itself, kept until the user closes it or picks another
  // row: a live reload or filter change may move it off the current page.
  const [selected, setSelected] = useState<AgentActivityEntry | null>(null);
  const selectedId = selected?.id ?? null;
  const { entries } = activity;
  const hostIds = useMemo(
    () => revoke.hostGrants.grants.map((grant) => grant.hostId),
    [revoke.hostGrants.grants]
  );
  const { setNote } = revoke;
  const select = useCallback(
    (entryId: string) => {
      const entry = entries.find((candidate) => candidate.id === entryId);
      if (!entry) return;
      setSelected(entry);
      setNote(null);
    },
    [entries, setNote]
  );

  return (
    <Card data-testid="agent-activity-panel">
      <CardHeader>
        <CardTitle className="text-base">
          {t(agentActivityKey('title'))}
        </CardTitle>
        <CardDescription>{t(agentActivityKey('description'))}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AgentActivityCounter counter={activity.counter} />
        <AgentActivityFilters
          hostIds={hostIds}
          filters={activity.filters}
          onChange={activity.setFilters}
        />
        <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
          <AgentActivityList
            activity={activity}
            selectedId={selectedId}
            onSelect={select}
          />
          {selected ? (
            <AgentActivityDetail
              entry={selected}
              onClose={() => setSelected(null)}
              revoke={{
                canRevoke: revoke.isEnabled(selected.hostId),
                busy: revoke.hostGrants.isHostBusy(selected.hostId),
                onRevoke: () => revoke.setConfirmHostId(selected.hostId),
                note: revoke.note,
              }}
            />
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="agent-activity-detail-placeholder"
            >
              {t(agentActivityKey('detail.placeholder'))}
            </p>
          )}
        </div>
        <RevokeHostDialog
          hostId={revoke.confirmHostId}
          hostLabel={
            revoke.confirmHostId
              ? agentHostLabel(revoke.confirmHostId, tSettings)
              : null
          }
          onCancel={() => revoke.setConfirmHostId(null)}
          onConfirm={() => void revoke.confirm()}
        />
      </CardContent>
    </Card>
  );
};

export default AgentActivityPanel;
