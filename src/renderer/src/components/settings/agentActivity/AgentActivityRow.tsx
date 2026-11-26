// SPDX-License-Identifier: EUPL-1.2
/**
 * One agent call in Agent Activity (Story 71.6): its plain sentence, an
 * outcome badge (icon and text, never colour alone) and the time. Choosing
 * the row opens "what did the agent see".
 */
import React, { type FC } from 'react';
import { Ban, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Badge } from '../../../ui';
import { useTranslation as useI18nTranslation } from 'react-i18next';
import { useTranslation } from '../../../hooks';
import type { AgentActivityEntry } from '../../../ipc/operations';
import {
  agentActivityKey,
  agentActivitySentence,
} from './agentActivitySentences';

const OUTCOME_ICONS = {
  succeeded: CheckCircle2,
  refused: Ban,
  failed: AlertTriangle,
} as const;

const OUTCOME_VARIANTS = {
  succeeded: 'secondary',
  refused: 'outline',
  failed: 'destructive',
} as const;

export const AgentActivityOutcomeBadge: FC<{
  outcome: AgentActivityEntry['outcome'];
}> = ({ outcome }) => {
  const { t } = useTranslation();
  const Icon = OUTCOME_ICONS[outcome] ?? AlertTriangle;
  return (
    <Badge
      variant={OUTCOME_VARIANTS[outcome] ?? 'outline'}
      className="gap-1 text-xs"
      data-outcome={outcome}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(agentActivityKey(`outcome.${outcome}`))}
    </Badge>
  );
};

export const AgentActivityRow: FC<{
  entry: AgentActivityEntry;
  selected: boolean;
  onSelect: (entryId: string) => void;
}> = ({ entry, selected, onSelect }) => {
  const { t, tSettings } = useTranslation();
  // Dates in the app language, not the OS locale.
  const { i18n } = useI18nTranslation();
  return (
    <li className="border-b last:border-b-0">
      <button
        type="button"
        onClick={() => onSelect(entry.id)}
        aria-current={selected ? 'true' : undefined}
        className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary${
          selected ? ' bg-accent/50 ring-2 ring-inset ring-primary' : ''
        }`}
        data-testid={`agent-activity-entry-${entry.id}`}
      >
        <div className="min-w-0 flex-1">
          <p
            className="text-sm"
            data-testid={`agent-activity-sentence-${entry.id}`}
          >
            {agentActivitySentence(entry, t, tSettings)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {new Date(entry.at).toLocaleString(i18n.language)}
          </p>
        </div>
        <AgentActivityOutcomeBadge outcome={entry.outcome} />
      </button>
    </li>
  );
};
