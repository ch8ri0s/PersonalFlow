// SPDX-License-Identifier: EUPL-1.2
/**
 * The approval flow of the copyable setup (Story 92.7): idle → confirming →
 * approving → idle (approved) or failed.
 *
 * - `start()`: reads `mcp_enabled` first, the way the connect flow does
 *   (wording only: the dialog's global-switch sentence), then opens the
 *   approval-mode dialog. Ignored while a read or a call is pending.
 * - `confirm()`: one `kg:settings:approveAssistant` call (grant → switch in
 *   main; no config write). It counts as approved only when the grant was
 *   written and the switch did not fail; otherwise the phase is `failed`
 *   (logged at warn) and the status stays as main reports it.
 * - `cancel()`: back to idle, nothing written.
 *
 * `onSettled(approved)` runs after each call, so the caller re-reads the
 * grant and the hidden Settings panel re-reads `mcp_enabled` (a stale Off
 * switch must not later create the `legacy-unnamed` grant).
 */
import { useCallback, useRef, useState } from 'react';
import { settingsClient } from '../../ipc/clients';
import type { ApprovableHostId } from '../../ipc/operations';
import { isAssistantApproved } from '../../hooks/privacy/useAgentHostGrants';
import { logger } from '../../utils/logger';
import { readSwitchOff } from './useAssistantConnect';

export type AssistantApprovePhase =
  | { kind: 'idle' }
  | { kind: 'confirming'; switchOff: boolean }
  | { kind: 'approving' }
  | { kind: 'failed' };

export interface UseAssistantApproveResult {
  phase: AssistantApprovePhase;
  start: () => void;
  confirm: () => void;
  cancel: () => void;
}

async function callApprove(hostId: ApprovableHostId): Promise<boolean> {
  try {
    const result = await settingsClient.approveAssistant({ host_id: hostId });
    if (isAssistantApproved(result ?? null)) return true;
    logger.warn('Assistant approval failed', {
      hostId,
      consent: result?.data?.consent?.status,
      access: result?.data?.access?.status,
    });
    return false;
  } catch (error) {
    logger.warn('Assistant approval failed', {
      hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return false;
  }
}

export function useAssistantApprove(options: {
  hostId: ApprovableHostId | null;
  onSettled?: (approved: boolean) => void;
}): UseAssistantApproveResult {
  const { hostId, onSettled } = options;
  const [phase, setPhase] = useState<AssistantApprovePhase>({ kind: 'idle' });
  const busyRef = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const start = useCallback(() => {
    if (!hostId || busyRef.current) return;
    busyRef.current = true;
    void readSwitchOff().then((switchOff) => {
      busyRef.current = false;
      setPhase({ kind: 'confirming', switchOff });
    });
  }, [hostId]);

  const confirm = useCallback(() => {
    if (!hostId || busyRef.current) return;
    if (phaseRef.current.kind !== 'confirming') return;
    busyRef.current = true;
    setPhase({ kind: 'approving' });
    void callApprove(hostId).then((approved) => {
      busyRef.current = false;
      setPhase(approved ? { kind: 'idle' } : { kind: 'failed' });
      onSettled?.(approved);
    });
  }, [hostId, onSettled]);

  // The dialog also reports a close after Approve: only a pending
  // confirmation is cancelled.
  const cancel = useCallback(() => {
    setPhase((current) =>
      current.kind === 'confirming' ? { kind: 'idle' } : current
    );
  }, []);

  return { phase, start, confirm, cancel };
}
