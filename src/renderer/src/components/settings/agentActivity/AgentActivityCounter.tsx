// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity's weekly local counter (Story 71.6): questions answered,
 * proposals made and whether a cloud assistant is enabled, over the last 7
 * days. Computed on this computer from the audit log and the hosts' grants;
 * nothing is sent anywhere. Hidden when it could not be read.
 */
import React, { type FC } from 'react';
import { Cloud, CloudOff } from 'lucide-react';
import { useTranslation } from '../../../hooks';
import type { AgentActivityWeeklyCounter } from '../../../ipc/operations';
import { agentActivityKey } from './agentActivitySentences';

const Stat: FC<{ label: string; value: React.ReactNode; testId: string }> = ({
  label,
  value,
  testId,
}) => (
  <div className="flex flex-col">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-lg font-semibold" data-testid={testId}>
      {value}
    </dd>
  </div>
);

export const AgentActivityCounter: FC<{
  counter: AgentActivityWeeklyCounter | null;
}> = ({ counter }) => {
  const { t } = useTranslation();
  if (!counter) return null;
  const CloudIcon = counter.cloudHostEnabled ? Cloud : CloudOff;
  return (
    <section
      aria-label={t(agentActivityKey('counter.label'))}
      data-testid="agent-activity-counter"
      className="rounded-md border p-3 space-y-2"
    >
      <h3 className="text-sm font-medium">
        {t(agentActivityKey('counter.label'))}
      </h3>
      <dl className="flex flex-wrap gap-6">
        <Stat
          label={t(agentActivityKey('counter.questions'))}
          value={counter.questionsAnswered}
          testId="agent-activity-counter-questions"
        />
        <Stat
          label={t(agentActivityKey('counter.proposals'))}
          value={counter.proposalsMade}
          testId="agent-activity-counter-proposals"
        />
        <Stat
          label={t(agentActivityKey('counter.cloud'))}
          value={
            <span className="inline-flex items-center gap-1">
              <CloudIcon className="h-4 w-4" aria-hidden="true" />
              {counter.cloudHostEnabled
                ? t(agentActivityKey('counter.yes'))
                : t(agentActivityKey('counter.no'))}
            </span>
          }
          testId="agent-activity-counter-cloud"
        />
      </dl>
      <p className="text-xs text-muted-foreground">
        {t(agentActivityKey('counter.localNote'))}
      </p>
    </section>
  );
};
