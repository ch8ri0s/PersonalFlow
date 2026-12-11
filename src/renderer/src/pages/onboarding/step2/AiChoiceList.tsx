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
 * - Needs your approval offers Approve ("Approve {name}", an approvable host
 *   only): the approval-mode dialog, then `kg:settings:approveAssistant`.
 *   A successful approval puts focus on the row's status line; a failure
 *   keeps Needs your approval, reads "Couldn't approve. Try again.", is
 *   announced once and puts focus on Approve. Cancel or `Esc` returns focus
 *   to Approve. The host leaving `pending` elsewhere closes the dialog.
 * - The change to Needs your approval is announced once, through the frame
 *   (never on the first read of a host).
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Bot, Cpu } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { ChoiceList, ChoiceRow } from '../../../components/setup/ChoiceRow';
import { AssistantConnectDialog } from '../../../components/assistant/AssistantConnectDialog';
import { useAssistantApprove } from '../../../components/assistant/useAssistantApprove';
import type { HostGrantState } from '../../../components/assistant/useHostGrantState';
import { isApprovableHostId } from '../../../hooks/privacy/useAgentHostGrants';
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

/**
 * Announces `text` once per change of `state` to `target`, never on the
 * first read of a host (a host change starts over).
 */
function useAnnounceOnChange(options: {
  hostId: string | null;
  state: HostGrantState | null;
  target: HostGrantState;
  text: string;
}) {
  const { hostId, state, target, text } = options;
  const { announce } = useOnboardingFrame();
  const previousRef = useRef<HostGrantState | null>(null);
  const hostRef = useRef(hostId);
  useEffect(() => {
    if (hostRef.current !== hostId) {
      hostRef.current = hostId;
      previousRef.current = null;
    }
    if (state === null) return;
    const previous = previousRef.current;
    previousRef.current = state;
    if (previous !== null && previous !== state && state === target) {
      announce(text);
    }
  }, [hostId, state, target, text, announce]);
}

/** The words of an Approve that failed (shared with the copyable setup). */
const APPROVE_FAILED_KEY = 'onboarding.assistant.copyable.status.approveFailed';

/**
 * Approve for a hand-set-up host waiting at `pending`: the approval call,
 * the dialog's focus, the failure (announced once) and the dialog closing
 * when the host leaves `pending` elsewhere.
 */
function useRowApproval(options: {
  hostId: string | null;
  grant: HostGrantState | null;
  reloadGrant: () => void;
  statusRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { hostId, grant, reloadGrant, statusRef } = options;
  const { t } = useTranslation();
  const { announce } = useOnboardingFrame();
  const approveHostId = hostId && isApprovableHostId(hostId) ? hostId : null;
  // Approve opens the dialog from the focused Approve button: remember it.
  const approveOpenerRef = useRef<HTMLElement | null>(null);
  // The last approval's result, until the next Approve: the dialog's close
  // and the call can settle in either order.
  const approvedRef = useRef<boolean | null>(null);
  const focusAfterApproval = useCallback(() => {
    const opener = approveOpenerRef.current;
    if (!approvedRef.current && opener?.isConnected) opener.focus();
    else statusRef.current?.focus();
  }, [statusRef]);

  // Success → the status line; failure → back to Approve.
  const handleSettled = useCallback(
    (approved: boolean) => {
      approvedRef.current = approved;
      reloadGrant();
      focusAfterApproval();
    },
    [reloadGrant, focusAfterApproval]
  );
  const approve = useAssistantApprove({
    hostId: approveHostId,
    onSettled: handleSettled,
  });
  const failed = approve.phase.kind === 'failed';
  const { reset } = approve;
  // The host left `pending` (approved or Ignored elsewhere): an open
  // confirmation or a stale failure no longer applies. A grant not read yet
  // (`null`) changes nothing.
  useEffect(() => {
    if (grant !== null && grant !== 'pending') reset();
  }, [grant, reset]);

  // Once per failure: the text and `announce` are read through a ref, so a
  // change of either does not announce it again.
  const announceFailureRef = useRef<() => void>(() => undefined);
  announceFailureRef.current = () => announce(t(APPROVE_FAILED_KEY));
  useEffect(() => {
    if (failed) announceFailureRef.current();
  }, [failed]);

  const start = useCallback(() => {
    const active = document.activeElement;
    approveOpenerRef.current = active instanceof HTMLElement ? active : null;
    approvedRef.current = null;
    approve.start();
  }, [approve]);

  // A close returns focus to Approve (the status line if it has gone); only a
  // successful approval moves it to the status line, whichever settles first.
  const onCloseAutoFocus = useCallback(
    (event: Event) => {
      event.preventDefault();
      focusAfterApproval();
    },
    [focusAfterApproval]
  );

  return { approve, approveHostId, failed, start, onCloseAutoFocus };
}

/** The row with the failure words while an Approve failed. */
function withApproveFailure(view: AiRowView, failed: boolean): AiRowView {
  if (!failed || !view.approve || !view.status) return view;
  return {
    ...view,
    status: { ...view.status, words: { key: APPROVE_FAILED_KEY } },
  };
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
  const handSetupHostId = outcome?.kind === 'handSetup' ? outcome.hostId : null;
  const statusRef = useRef<HTMLDivElement>(null);
  const { approve, approveHostId, failed, start, onCloseAutoFocus } =
    useRowApproval({ hostId: handSetupHostId, grant, reloadGrant, statusRef });

  useAnnounceOnChange({
    hostId: handSetupHostId,
    state: handSetupHostId ? grant : null,
    target: 'pending',
    text: t('onboarding.ai.announce', { name }),
  });

  const assistantView = withApproveFailure(rows.assistant, failed);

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
          {...rowProps(assistantView)}
          notePlacement="start"
          statusRef={statusRef}
          action={
            rows.assistant.approve && approveHostId
              ? {
                  label: t('onboarding.ai.approve'),
                  accessibleName: t('onboarding.ai.approveLabel', { name }),
                  onClick: start,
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
        onConfirm={approve.confirm}
        onCancel={approve.cancel}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </>
  );
};
