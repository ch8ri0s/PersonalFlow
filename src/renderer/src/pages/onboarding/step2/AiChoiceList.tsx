// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2's two rows (Story 93.7): a `ChoiceList` of two equal `choice-row`s,
 * the assistant first (its privacy note before the primary control), then
 * Ollama. Each row's state is derived live (`deriveAiRows`) from the step-2
 * session, the one AD-29 status and, after a copyable setup, the watched
 * host's grant. Step 2 never polls: the status and the grant arrive as events.
 *
 * - Activating a row (any activatable state) opens its guide; the other row
 *   stays pickable.
 * - Needs your approval offers Approve ("Approve {name}"): the approval-mode
 *   dialog, then `kg:settings:approveAssistant`. A confirmed approval puts
 *   focus on the row's status line; Cancel or `Esc` returns it to Approve.
 * - The change to Needs your approval is announced once, through the frame.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Bot, Cpu } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { ChoiceList, ChoiceRow } from '../../../components/setup/ChoiceRow';
import { AssistantConnectDialog } from '../../../components/assistant/AssistantConnectDialog';
import { useAssistantApprove } from '../../../components/assistant/useAssistantApprove';
import type { HostGrantState } from '../../../components/assistant/useHostGrantState';
import type { ApprovableHostId } from '../../../ipc/operations';
import { useOnboardingFrame } from '../frame/onboardingFrameContext';
import type { OnboardingGuide } from '../frame/onboardingSteps';
import type { AiRowView, RowText } from './aiRowStates';
import type { AiChoices } from './useAiChoices';

const ICON_CLASS = 'size-[22px]';

export interface AiChoiceListProps {
  /** Id of the step `h1` that names the list. */
  labelledBy: string;
  /** The live inputs and derived rows (the page reads them once for the list and footer). */
  choices: AiChoices;
  onOpenGuide: (guide: OnboardingGuide) => void;
}

/** Announces `text` once per change of `state` to `target`, never on the first read. */
function useAnnounceOnChange(options: {
  state: HostGrantState | null;
  target: HostGrantState;
  text: string;
}) {
  const { state, target, text } = options;
  const { announce } = useOnboardingFrame();
  const previousRef = useRef<HostGrantState | null>(null);
  useEffect(() => {
    if (state === null) return;
    const previous = previousRef.current;
    previousRef.current = state;
    if (previous !== null && previous !== state && state === target) {
      announce(text);
    }
  }, [state, target, text, announce]);
}

export const AiChoiceList: React.FC<AiChoiceListProps> = ({
  labelledBy,
  choices,
  onOpenGuide,
}) => {
  const { t } = useTranslation();
  const { session, rows, grant, reloadGrant } = choices;
  const outcome = session.assistant;
  const name = outcome?.name ?? '';
  const approveHostId =
    outcome?.kind === 'handSetup' ? (outcome.hostId as ApprovableHostId) : null;
  const statusRef = useRef<HTMLDivElement>(null);
  const confirmedRef = useRef(false);

  const approve = useAssistantApprove({
    hostId: approveHostId,
    onSettled: reloadGrant,
  });
  const { reset } = approve;
  // The host left `pending` (approved or Ignored elsewhere): an open
  // confirmation or a stale failure no longer applies.
  useEffect(() => {
    if (grant !== 'pending') reset();
  }, [grant, reset]);

  useAnnounceOnChange({
    state: outcome?.kind === 'handSetup' ? grant : null,
    target: 'pending',
    text: t('onboarding.ai.announce', { name }),
  });

  const handleConfirm = useCallback(() => {
    confirmedRef.current = true;
    approve.confirm();
  }, [approve]);

  // Approve opens the dialog from the focused Approve button: remember it.
  const approveOpenerRef = useRef<HTMLElement | null>(null);
  const handleApprove = useCallback(() => {
    const active = document.activeElement;
    approveOpenerRef.current = active instanceof HTMLElement ? active : null;
    approve.start();
  }, [approve]);

  // Approve → the status line; Cancel or `Esc` → back to Approve (the status
  // line if Approve has gone, e.g. the host left `pending`).
  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const confirmed = confirmedRef.current;
    confirmedRef.current = false;
    const opener = approveOpenerRef.current;
    approveOpenerRef.current = null;
    (!confirmed && opener?.isConnected ? opener : statusRef.current)?.focus();
  }, []);

  const say = (text: RowText) => t(text.key, text.values);
  const rowProps = (view: AiRowView) => ({
    state: view.state,
    status: view.status
      ? { mark: view.status.mark, words: say(view.status.words) }
      : undefined,
    note: view.note ? say(view.note) : undefined,
  });

  return (
    <>
      <ChoiceList labelledBy={labelledBy}>
        <ChoiceRow
          id="ai-choice-assistant"
          title={t('onboarding.ai.rows.assistant.title')}
          detail={t('onboarding.ai.rows.assistant.detail')}
          icon={<Bot aria-hidden="true" className={ICON_CLASS} />}
          {...rowProps(rows.assistant)}
          notePlacement="start"
          statusRef={statusRef}
          action={
            rows.assistant.approve
              ? {
                  label: t('onboarding.ai.approve'),
                  accessibleName: t('onboarding.ai.approveLabel', { name }),
                  onClick: handleApprove,
                }
              : undefined
          }
          onActivate={() => onOpenGuide('assistant')}
        />
        <ChoiceRow
          id="ai-choice-local-ai"
          title={t('onboarding.ai.rows.localAi.title')}
          detail={t('onboarding.ai.rows.localAi.detail')}
          icon={<Cpu aria-hidden="true" className={ICON_CLASS} />}
          {...rowProps(rows.localAi)}
          onActivate={() => onOpenGuide('localAi')}
        />
      </ChoiceList>
      <AssistantConnectDialog
        open={approve.phase.kind === 'confirming'}
        mode="approve"
        name={name}
        switchOff={
          approve.phase.kind === 'confirming' && approve.phase.switchOff
        }
        sharesWithCodex={outcome?.sharesWithCodex === true}
        untested={outcome?.untested === true}
        onConfirm={handleConfirm}
        onCancel={approve.cancel}
        onCloseAutoFocus={handleCloseAutoFocus}
      />
    </>
  );
};
