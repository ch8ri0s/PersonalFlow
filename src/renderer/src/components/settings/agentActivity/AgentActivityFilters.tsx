// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity's filter chips (Story 71.6): one group by host, one by
 * outcome, each single-choice with "All". The chosen chip is shown by its
 * pressed state and a check mark, not by colour alone. Filtering runs on
 * the server.
 */
import React, { type FC } from 'react';
import { Check } from 'lucide-react';
import { Button } from '../../../ui';
import { useTranslation } from '../../../hooks';
import type {
  AgentActivityFilterState,
  AgentActivityOutcome,
} from '../../../hooks/privacy/useAgentActivity';
import { agentHostLabel } from '../panels/agentHostMatrixLabels';
import { agentActivityKey } from './agentActivitySentences';

const OUTCOMES: AgentActivityOutcome[] = ['succeeded', 'refused', 'failed'];

const Chip: FC<{
  pressed: boolean;
  onClick: () => void;
  testId: string;
  children: React.ReactNode;
}> = ({ pressed, onClick, testId, children }) => (
  <Button
    type="button"
    size="sm"
    variant={pressed ? 'secondary' : 'outline'}
    aria-pressed={pressed}
    onClick={onClick}
    className="h-7 rounded-full px-3 text-xs"
    data-testid={testId}
  >
    {pressed && <Check className="mr-1 h-3 w-3" aria-hidden="true" />}
    {children}
  </Button>
);

export const AgentActivityFilters: FC<{
  hostIds: string[];
  filters: AgentActivityFilterState;
  onChange: (filters: AgentActivityFilterState) => void;
}> = ({ hostIds, filters, onChange }) => {
  const { t, tSettings } = useTranslation();
  return (
    <div className="space-y-2" data-testid="agent-activity-filters">
      <div
        role="group"
        aria-label={t(agentActivityKey('filters.hosts'))}
        className="flex flex-wrap items-center gap-2"
      >
        <span className="text-xs text-muted-foreground">
          {t(agentActivityKey('filters.hosts'))}
        </span>
        <Chip
          pressed={!filters.hostId}
          onClick={() => onChange({ ...filters, hostId: undefined })}
          testId="agent-activity-chip-host-all"
        >
          {t(agentActivityKey('filters.all'))}
        </Chip>
        {hostIds.map((hostId) => (
          <Chip
            key={hostId}
            pressed={filters.hostId === hostId}
            onClick={() => onChange({ ...filters, hostId })}
            testId={`agent-activity-chip-host-${hostId}`}
          >
            {agentHostLabel(hostId, tSettings)}
          </Chip>
        ))}
      </div>
      <div
        role="group"
        aria-label={t(agentActivityKey('filters.outcomes'))}
        className="flex flex-wrap items-center gap-2"
      >
        <span className="text-xs text-muted-foreground">
          {t(agentActivityKey('filters.outcomes'))}
        </span>
        <Chip
          pressed={!filters.outcome}
          onClick={() => onChange({ ...filters, outcome: undefined })}
          testId="agent-activity-chip-outcome-all"
        >
          {t(agentActivityKey('filters.all'))}
        </Chip>
        {OUTCOMES.map((outcome) => (
          <Chip
            key={outcome}
            pressed={filters.outcome === outcome}
            onClick={() => onChange({ ...filters, outcome })}
            testId={`agent-activity-chip-outcome-${outcome}`}
          >
            {t(agentActivityKey(`outcome.${outcome}`))}
          </Chip>
        ))}
      </div>
    </div>
  );
};
