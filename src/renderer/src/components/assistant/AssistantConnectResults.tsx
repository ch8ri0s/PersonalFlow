// SPDX-License-Identifier: EUPL-1.2
/**
 * The connect results (Story 92.5, UX-DR42/43), in `SetupList`/`SetupRow`:
 * "Connected" and the skills row on separate lines, or one Failed row with
 * the reason and "Try again" (when retryable) and, below it, the link to set
 * up local AI instead; then "Back to the list". No manual steps, no red tint. Focus goes to the first
 * result title when the rows appear; the outcome is announced by the
 * guide's live region.
 */
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { settingsClient } from '../../ipc/clients';
import { RowActionButton, SetupList, SetupRow, SetupTextLink } from '../setup';
import { AgentSkillDialog } from '../settings/panels/AgentSkillView';
import type {
  ConnectResultRow,
  ConnectResultView,
} from './assistantConnectResult';

export interface AssistantConnectResultsProps {
  view: ConnectResultView;
  /** The assistant's display name. */
  name: string;
  /** Id of the element that names the list (the guide title). */
  labelledBy: string;
  onRetry: () => void;
  /** Opens the local-AI setup (Settings: the AI Providers tab, D5). */
  onSetUpLocalAi: () => void;
  /** Leaves the results for the picker. */
  onBackToList: () => void;
}

export const AssistantConnectResults = ({
  view,
  name,
  labelledBy,
  onRetry,
  onSetUpLocalAi,
  onBackToList,
}: AssistantConnectResultsProps) => {
  const { t, tSettings } = useTranslation();
  const firstTitleRef = useRef<HTMLParagraphElement>(null);
  const [skillOpen, setSkillOpen] = useState(false);
  const [zipMissing, setZipMissing] = useState(false);

  const revealSkillPack = async () => {
    const result = await settingsClient.revealSkillPack();
    setZipMissing(!result.success);
  };

  useEffect(() => {
    firstTitleRef.current?.focus();
  }, [view]);

  const actionOf = (row: ConnectResultRow) => {
    if (row.action === 'retry') {
      return (
        <RowActionButton
          onClick={onRetry}
          aria-label={t('onboarding.assistant.result.tryAgainLabel', { name })}
          data-testid={`assistant-result-retry-${row.id}`}
        >
          {t('onboarding.assistant.result.tryAgain')}
        </RowActionButton>
      );
    }
    if (row.action === 'revealSkillPack') {
      return (
        <RowActionButton
          onClick={() => void revealSkillPack()}
          data-testid="assistant-result-reveal-skill-pack"
        >
          <FolderOpen aria-hidden="true" className="h-[16px] w-[16px]" />
          {t('onboarding.assistant.result.revealSkillPack')}
        </RowActionButton>
      );
    }
    if (row.action === 'skillsLink') {
      return (
        <SetupTextLink
          onClick={() => setSkillOpen(true)}
          icon={<ExternalLink className="h-[16px] w-[16px]" />}
        >
          {tSettings('integrations.mcp.skill.link')}
        </SetupTextLink>
      );
    }
    return undefined;
  };

  return (
    <div className="flex flex-col gap-[12px]" data-testid="assistant-results">
      <SetupList labelledBy={labelledBy}>
        {view.rows.map((row, index) => (
          <SetupRow
            key={row.id}
            id={`assistant-result-${row.id}`}
            state={row.state}
            stepNumber={index + 1}
            title={t(row.titleKey, { name })}
            chipLabel={row.chipKey ? t(row.chipKey) : undefined}
            detail={[
              ...row.details.map((detail) =>
                t(detail.key, { name, ...detail.values })
              ),
              ...(row.action === 'revealSkillPack' && zipMissing
                ? [t('onboarding.assistant.result.skillPackMissing', { name })]
                : []),
            ].join(' ')}
            action={actionOf(row)}
            titleRef={index === 0 ? firstTitleRef : undefined}
          />
        ))}
      </SetupList>
      {view.failed && (
        <div>
          <SetupTextLink onClick={onSetUpLocalAi}>
            {t('onboarding.assistant.result.localAi')}
          </SetupTextLink>
        </div>
      )}
      <div>
        <SetupTextLink onClick={onBackToList}>
          {t('onboarding.assistant.result.backToList')}
        </SetupTextLink>
      </div>
      <AgentSkillDialog open={skillOpen} onOpenChange={setSkillOpen} />
    </div>
  );
};
