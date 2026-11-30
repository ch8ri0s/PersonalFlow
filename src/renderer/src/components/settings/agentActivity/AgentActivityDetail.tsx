// SPDX-License-Identifier: EUPL-1.2
/**
 * "What did the agent see" (Story 71.6): the chosen call's returned records,
 * resolved to names now (never stored). A record that no longer exists
 * (deleted, or merged away) says so; a refused or failed call returned
 * nothing. A failed lookup shows its error here only; the list is
 * unaffected.
 *
 * The actions row holds the inline revoke (offered for an enabled host
 * only) and leaves room for a per-session action (79.1 "Undo this session").
 */
import React, { type FC } from 'react';
import { X } from 'lucide-react';
import { Button } from '../../../ui';
import { useTranslation as useI18nTranslation } from 'react-i18next';
import { useTranslation } from '../../../hooks';
import type { AgentActivityEntry } from '../../../ipc/operations';
import {
  useAgentActivitySeen,
  type AgentActivitySeenState,
} from '../../../hooks/privacy/useAgentActivitySeen';
import {
  agentHostLabel,
  agentToolLabel,
} from '../panels/agentHostMatrixLabels';
import {
  agentActivityKey,
  agentActivitySentence,
} from './agentActivitySentences';
import { AgentActivityOutcomeBadge } from './AgentActivityRow';

export interface AgentActivityRevokeProps {
  /** True when the call's host is enabled now (revoke is offered). */
  canRevoke: boolean;
  busy: boolean;
  onRevoke: () => void;
  /** Result of the last revoke from this pane, if any. */
  note: { kind: 'done' | 'failed'; text: string } | null;
}

const SeenList: FC<{ state: AgentActivitySeenState }> = ({ state }) => {
  const { t } = useTranslation();
  if (state.status === 'loading') {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="agent-activity-seen-loading"
      >
        {t(agentActivityKey('detail.loading'))}
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <p
        role="alert"
        className="text-sm text-destructive"
        data-testid="agent-activity-seen-error"
      >
        {t(agentActivityKey('detail.loadFailed'))}
      </p>
    );
  }
  if (state.status !== 'ready') return null;
  if (state.entities.length === 0) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="agent-activity-seen-none"
      >
        {t(agentActivityKey('detail.noRecords'))}
      </p>
    );
  }
  return (
    <ul className="space-y-1 text-sm" data-testid="agent-activity-seen-list">
      {state.entities.map((entity) => (
        <li key={entity.id} data-testid={`agent-activity-seen-${entity.id}`}>
          {entity.exists ? (
            (entity.name ?? t(agentActivityKey('detail.unnamed')))
          ) : (
            <span className="italic text-muted-foreground">
              {t(agentActivityKey('detail.noLongerExists'))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};

export const AgentActivityDetail: FC<{
  entry: AgentActivityEntry;
  onClose: () => void;
  revoke: AgentActivityRevokeProps;
}> = ({ entry, onClose, revoke }) => {
  const { t, tSettings } = useTranslation();
  // Dates in the app language, not the OS locale.
  const { i18n } = useI18nTranslation();
  const returned =
    entry.outcome === 'succeeded' ? entry.entityIdsReturned : null;
  const seen = useAgentActivitySeen(entry.id, returned);
  const host = agentHostLabel(entry.hostId, tSettings);
  return (
    <section
      aria-labelledby="agent-activity-detail-title"
      className="rounded-md border p-4 space-y-3"
      data-testid="agent-activity-detail"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id="agent-activity-detail-title" className="text-sm font-medium">
          {t(agentActivityKey('detail.title'))}
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          aria-label={t(agentActivityKey('detail.close'))}
          data-testid="agent-activity-detail-close"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <p className="text-sm">{agentActivitySentence(entry, t, tSettings)}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">
          {t(agentActivityKey('detail.when'))}
        </dt>
        <dd>{new Date(entry.at).toLocaleString(i18n.language)}</dd>
        {entry.tool && (
          <>
            <dt className="text-muted-foreground">
              {t(agentActivityKey('detail.tool'))}
            </dt>
            <dd>{agentToolLabel(entry.tool, tSettings)}</dd>
          </>
        )}
        <dt className="text-muted-foreground">
          {t(agentActivityKey('detail.outcome'))}
        </dt>
        <dd>
          <AgentActivityOutcomeBadge outcome={entry.outcome} />
        </dd>
      </dl>
      {returned === null ? (
        <p
          className="text-sm text-muted-foreground"
          data-testid="agent-activity-seen-nothing"
        >
          {t(agentActivityKey('detail.nothingReturned'))}
        </p>
      ) : (
        <SeenList state={seen} />
      )}
      <div
        className="flex flex-wrap items-center gap-2"
        data-testid="agent-activity-detail-actions"
      >
        {revoke.canRevoke && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={revoke.onRevoke}
            disabled={revoke.busy}
            data-testid="agent-activity-revoke"
          >
            {t(agentActivityKey('revoke.action'), { host })}
          </Button>
        )}
      </div>
      {revoke.note && (
        <p
          role={revoke.note.kind === 'failed' ? 'alert' : 'status'}
          className={`text-sm ${revoke.note.kind === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}
          data-testid="agent-activity-revoke-note"
        >
          {revoke.note.text}
        </p>
      )}
    </section>
  );
};
