// SPDX-License-Identifier: EUPL-1.2
/**
 * The copyable setup's live status (Story 92.7, UX-DR31): it follows the
 * grant of the host the setup's snippet connects under.
 *
 * - `none` (or no watched host, or before the first read) → "Not connected
 *   yet";
 * - `pending` → "Needs your approval" plus Approve, which opens the
 *   approval-mode dialog; confirming calls `kg:settings:approveAssistant`;
 * - `enabled` → "Connected";
 * - `revoked` → "Ignored", with a hint to turn it on in Settings (no
 *   Approve: a revoked host is re-enabled there).
 *
 * The status line is one stable element (`tabIndex=-1`), so a re-read does
 * not drop its focus. A separate polite live region announces each state
 * change once: never the first read, never a re-read with the same state.
 * After a confirmed approval focus goes to the status line; a failure keeps
 * the status and focuses "Couldn't approve. Try again." instead. Cancel or
 * `Esc` writes nothing and returns focus to Approve. When the host leaves
 * `pending` (approved or Ignored elsewhere), an open confirmation closes and a
 * failure line goes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks';
import { RowActionButton, StatusMark, type StatusState } from '../setup';
import type { ApprovableHostId } from '../../ipc/operations';
import { AssistantConnectDialog } from './AssistantConnectDialog';
import { useHostGrantState, type HostGrantState } from './useHostGrantState';
import { useAssistantApprove } from './useAssistantApprove';

const STATUS_KEY = 'onboarding.assistant.copyable.status';

/** What the line shows per grant state. */
const STATUS_VIEW: Readonly<
  Record<HostGrantState, { mark: StatusState; key: string }>
> = {
  none: { mark: 'needsAttention', key: 'notConnectedYet' },
  pending: { mark: 'needsAttention', key: 'needsApproval' },
  enabled: { mark: 'done', key: 'connected' },
  revoked: { mark: 'notAvailable', key: 'ignored' },
};

export interface CopyableSetupStatusProps {
  /** The watched host, or `null` (no snippet: the status stays put). */
  hostId: ApprovableHostId | null;
  /** The assistant's display name (dialog, Approve label). */
  name: string;
  /** The ChatGPT desktop app: the dialog's Codex sentence. */
  sharesWithCodex: boolean;
  /** Other or an untested entry: the dialog's "not tested" sentence. */
  untested: boolean;
  /** After each approval call (the hidden Settings panel re-reads). */
  onSettled?: () => void;
}

/** The text announced for a state change: once per change, never the first read. */
function useAnnouncement(state: HostGrantState | null, text: string): string {
  const [announcement, setAnnouncement] = useState('');
  const previousRef = useRef<HostGrantState | null>(null);
  useEffect(() => {
    if (state === null) return;
    const previous = previousRef.current;
    previousRef.current = state;
    if (previous !== null && previous !== state) setAnnouncement(text);
  }, [state, text]);
  return announcement;
}

export const CopyableSetupStatus = ({
  hostId,
  name,
  sharesWithCodex,
  untested,
  onSettled,
}: CopyableSetupStatusProps) => {
  const { t } = useTranslation();
  const grant = useHostGrantState(hostId);
  const statusRef = useRef<HTMLDivElement>(null);
  const approveRef = useRef<HTMLButtonElement>(null);
  const failedRef = useRef<HTMLParagraphElement>(null);
  const confirmedRef = useRef(false);

  const { reload } = grant;
  const handleSettled = useCallback(() => {
    reload();
    onSettled?.();
  }, [reload, onSettled]);
  const approve = useAssistantApprove({ hostId, onSettled: handleSettled });

  const state = grant.state ?? 'none';
  const view = STATUS_VIEW[state];
  const label = t(`${STATUS_KEY}.${view.key}`);
  const announcement = useAnnouncement(grant.state, label);

  const handleConfirm = useCallback(() => {
    confirmedRef.current = true;
    approve.confirm();
  }, [approve]);

  // Approve → the status line; Cancel or `Esc` → back to Approve.
  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const confirmed = confirmedRef.current;
    confirmedRef.current = false;
    // Radix runs this a tick after the dialog closes, so a fast failure may
    // already be showing: keep focus on it rather than taking it back.
    // Approve may have gone (the host left `pending`): the status line then.
    // A failure that landed before the dialog finished closing keeps focus
    // on its line (the effect below focused it first).
    (confirmed
      ? (failedRef.current ?? statusRef.current)
      : (approveRef.current ?? statusRef.current)
    )?.focus();
  }, []);

  // The host left `pending` (approved or Ignored elsewhere): close an open
  // confirmation and drop a stale failure line.
  const { reset } = approve;
  useEffect(() => {
    if (state !== 'pending') reset();
  }, [state, reset]);

  const failed = approve.phase.kind === 'failed';
  useEffect(() => {
    if (failed) failedRef.current?.focus();
  }, [failed]);

  return (
    <div className="flex flex-col gap-[8px]">
      <div className="flex flex-wrap items-center gap-[12px]">
        <div
          ref={statusRef}
          tabIndex={-1}
          className="outline-none"
          data-testid="assistant-copyable-status"
          data-state={state}
        >
          <StatusMark state={view.mark} form="circle" size={20} label={label} />
        </div>
        {state === 'pending' && (
          <RowActionButton
            ref={approveRef}
            onClick={approve.start}
            disabled={approve.phase.kind === 'approving'}
            aria-label={t(`${STATUS_KEY}.approveLabel`, { name })}
            data-testid="assistant-copyable-approve"
          >
            {t(
              approve.phase.kind === 'approving'
                ? `${STATUS_KEY}.approving`
                : `${STATUS_KEY}.approve`
            )}
          </RowActionButton>
        )}
      </div>
      {state === 'revoked' && (
        <p
          className="m-0 text-sm text-muted-foreground"
          data-testid="assistant-copyable-ignored-hint"
        >
          {t(`${STATUS_KEY}.ignoredHint`)}
        </p>
      )}
      {failed && (
        <p
          ref={failedRef}
          tabIndex={-1}
          className="m-0 text-sm text-setup-nav-fg outline-none"
          data-testid="assistant-copyable-approve-failed"
        >
          {t(`${STATUS_KEY}.approveFailed`)}
        </p>
      )}
      <p
        className="sr-only"
        aria-live="polite"
        data-testid="assistant-copyable-status-announce"
      >
        {announcement}
      </p>
      <AssistantConnectDialog
        open={approve.phase.kind === 'confirming'}
        mode="approve"
        name={name}
        switchOff={
          approve.phase.kind === 'confirming' && approve.phase.switchOff
        }
        sharesWithCodex={sharesWithCodex}
        untested={untested}
        onConfirm={handleConfirm}
        onCancel={approve.cancel}
        onCloseAutoFocus={handleCloseAutoFocus}
      />
    </div>
  );
};
