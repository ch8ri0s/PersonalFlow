// SPDX-License-Identifier: EUPL-1.2
/**
 * Approve for an assistant set up by hand (Story 93.7, moved out of
 * `AiChoiceList` for step 3's assistant tile, Story 93.9): the approval call
 * (`useAssistantApprove`), where focus goes after it (success → the status
 * line, failure or cancel → back to Approve), the failure words (announced
 * once through the frame) and the dialog closing when the host leaves
 * `pending` elsewhere. Shared by step 2's row and step 3's tile.
 */
import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { useAssistantApprove } from '../../../components/assistant/useAssistantApprove';
import type { HostGrantState } from '../../../components/assistant/useHostGrantState';
import { isApprovableHostId } from '../../../hooks/privacy/useAgentHostGrants';
import { useOnboardingFrame } from '../frame/onboardingFrameContext';

/** The words of an Approve that failed (shared with the copyable setup). */
export const APPROVE_FAILED_KEY =
  'onboarding.assistant.copyable.status.approveFailed';

/**
 * Approve for a hand-set-up host waiting at `pending`: the approval call,
 * the dialog's focus, the failure (announced once) and the dialog closing
 * when the host leaves `pending` elsewhere.
 */
export function useRowApproval(options: {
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
