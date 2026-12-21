// SPDX-License-Identifier: EUPL-1.2
/**
 * The host matrix's approval flow (Story 92.7): Enable on a `pending` row
 * opens `AssistantConnectDialog` in approval mode instead of granting at
 * once. Confirming calls `approve` (→ `kg:settings:approveAssistant`: the
 * default grant, and agent access on when it was off), then the matrix
 * reloads and focus goes to that row's state badge (`tabIndex=-1`, held by
 * host id). Cancel or `Esc` writes nothing and returns focus to Enable.
 */
import { useCallback, useRef, useState } from 'react';
import type { ReactNode, RefCallback } from 'react';
import { useTranslation } from '../../../hooks';
import { AssistantConnectDialog } from '../../assistant/AssistantConnectDialog';
import { agentHostLabel } from './agentHostMatrixLabels';

export interface UseAgentHostApprovalOptions {
  /** The master switch as the panel last read it (the dialog's wording). */
  agentAccessEnabled: boolean;
  /** Runs the approval; resolves true when approved. */
  approve: (hostId: string) => Promise<boolean>;
  /** After each approval call, with its outcome (the matrix writes its note). */
  onSettled: (hostId: string, approved: boolean) => void;
}

export interface UseAgentHostApprovalResult {
  /** Opens the approval dialog for a pending host. */
  requestApproval: (hostId: string) => void;
  /** The ref callback for a row's state badge. */
  badgeRef: (hostId: string) => RefCallback<HTMLElement>;
  /** The approval-mode dialog, to render once in the matrix. */
  dialog: ReactNode;
}

export function useAgentHostApproval({
  agentAccessEnabled,
  approve,
  onSettled,
}: UseAgentHostApprovalOptions): UseAgentHostApprovalResult {
  const { tSettings } = useTranslation();
  const [hostId, setHostId] = useState<string | null>(null);
  // The last host asked about: names the dialog while it closes.
  const lastHostRef = useRef<string | null>(null);
  const confirmedRef = useRef(false);
  const badgesRef = useRef(new Map<string, HTMLElement>());
  const triggerRef = useRef<HTMLElement | null>(null);

  const requestApproval = useCallback((id: string) => {
    lastHostRef.current = id;
    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setHostId(id);
  }, []);

  const badgeRef = useCallback(
    (id: string): RefCallback<HTMLElement> =>
      (element) => {
        if (element) badgesRef.current.set(id, element);
        else badgesRef.current.delete(id);
      },
    []
  );

  const confirm = useCallback(() => {
    const id = hostId;
    if (!id) return;
    confirmedRef.current = true;
    setHostId(null);
    void approve(id).then((approved) => onSettled(id, approved));
  }, [approve, hostId, onSettled]);

  // Approve → the row's badge; Cancel or `Esc` → back to Enable.
  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const confirmed = confirmedRef.current;
    confirmedRef.current = false;
    const id = lastHostRef.current;
    const target = confirmed && id ? badgesRef.current.get(id) : null;
    (target ?? triggerRef.current)?.focus();
  }, []);

  const shownId = hostId ?? lastHostRef.current ?? '';
  const dialog = (
    <AssistantConnectDialog
      open={hostId !== null}
      mode="approve"
      name={agentHostLabel(shownId, tSettings)}
      switchOff={!agentAccessEnabled}
      sharesWithCodex={shownId === 'codex-cli'}
      untested={shownId === 'other-assistant'}
      onConfirm={confirm}
      onCancel={() => setHostId(null)}
      onCloseAutoFocus={handleCloseAutoFocus}
    />
  );

  return { requestApproval, badgeRef, dialog };
}
