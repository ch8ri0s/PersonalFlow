// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity's list (Story 71.6): loading, error with Retry, empty
 * states, the rows (keyed on the audit entry id) and offset paging.
 */
import React, { type FC } from 'react';
import { Alert, AlertDescription, Button } from '../../../ui';
import { useTranslation } from '../../../hooks';
import type { UseAgentActivityResult } from '../../../hooks/privacy/useAgentActivity';
import { AgentActivityRow } from './AgentActivityRow';
import { agentActivityKey } from './agentActivitySentences';

const Pagination: FC<{ activity: UseAgentActivityResult }> = ({ activity }) => {
  const { t } = useTranslation();
  const { page, totalPages, setPage } = activity;
  if (totalPages <= 1) return null;
  return (
    <div
      className="flex items-center justify-between"
      data-testid="agent-activity-pagination"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setPage(page - 1)}
        disabled={page === 0}
        data-testid="agent-activity-prev"
      >
        {t(agentActivityKey('pagination.previous'))}
      </Button>
      <span className="text-sm text-muted-foreground">
        {t(agentActivityKey('pagination.page'), {
          current: page + 1,
          total: totalPages,
        })}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setPage(page + 1)}
        disabled={page >= totalPages - 1}
        data-testid="agent-activity-next"
      >
        {t(agentActivityKey('pagination.next'))}
      </Button>
    </div>
  );
};

export const AgentActivityList: FC<{
  activity: UseAgentActivityResult;
  selectedId: string | null;
  onSelect: (entryId: string) => void;
}> = ({ activity, selectedId, onSelect }) => {
  const { t } = useTranslation();
  const { status, error, entries, filters, retry } = activity;
  if (status === 'loading' && entries.length === 0) {
    return (
      <p
        className="py-8 text-center text-sm text-muted-foreground"
        data-testid="agent-activity-loading"
      >
        {t(agentActivityKey('loading'))}
      </p>
    );
  }
  if (status === 'error') {
    return (
      <Alert variant="destructive" data-testid="agent-activity-error">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{error || t(agentActivityKey('loadFailed'))}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={retry}
            data-testid="agent-activity-retry"
          >
            {t(agentActivityKey('retry'))}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (entries.length === 0) {
    const filtered = Boolean(filters.hostId || filters.outcome);
    return (
      <p
        className="py-8 text-center text-sm text-muted-foreground"
        data-testid="agent-activity-empty"
      >
        {t(agentActivityKey(filtered ? 'emptyFiltered' : 'empty'))}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <ul
        aria-label={t(agentActivityKey('listLabel'))}
        className="rounded-md border"
        data-testid="agent-activity-entries"
      >
        {entries.map((entry) => (
          <AgentActivityRow
            key={entry.id}
            entry={entry}
            selected={entry.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </ul>
      <Pagination activity={activity} />
    </div>
  );
};
