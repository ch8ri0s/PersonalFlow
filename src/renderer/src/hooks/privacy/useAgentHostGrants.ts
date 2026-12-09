// SPDX-License-Identifier: EUPL-1.2
/**
 * useAgentHostGrants — the settings host matrix's data (Story 71.4).
 *
 * Lists every known Assistant Host's grant (`kg:privacy:listAgentHostGrants`)
 * and writes through the privacy client only, so every change reaches the
 * single writer, `AgentHostGrantService`, in the main process:
 * - Enable → `grantConsent({ integrationType: 'agent_host', hostId })`;
 * - Revoke and Ignore → `revokeConsent(...)` (Ignore = revoke, 2026-11-25);
 * - tool modes, merge line, redaction, Summaries Only → `updateAgentHostGrant`;
 * - Approve (Enable on a pending host, Story 92.7) → the settings client's
 *   `approveAssistant` (grant, then the global switch when off; main writes
 *   both). It answers codes, not a grant, so the list is reloaded.
 *
 * A successful write replaces that host's row with the grant the main
 * process returns; the other rows are left as they are. The list is
 * reloaded whenever `reloadKey` changes (the panel passes the master
 * agent-access switch, so turning access on shows the legacy grant).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { privacyClient, settingsClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import type {
  AgentHostGrant,
  ApprovableHostId,
  AssistantApproveResult,
} from '../../ipc/operations';
import { isAssistantHostId } from '../../../../shared/agentSurface/agentSurfaceTypes';

/**
 * Whether a `kg:settings:approveAssistant` answer counts as approved: the
 * grant was written and the switch did not fail (Story 92.7).
 */
export function isAssistantApproved(
  result: { success: boolean; data?: AssistantApproveResult } | null
): boolean {
  const data = result?.success ? result.data : undefined;
  return (
    data?.consent?.status === 'granted' && data.access?.status !== 'failed'
  );
}

/** A host id `approveAssistant` accepts (never `legacy-unnamed` or `chatgpt-desktop`). */
export function isApprovableHostId(hostId: string): hostId is ApprovableHostId {
  return (
    isAssistantHostId(hostId) &&
    hostId !== 'legacy-unnamed' &&
    hostId !== 'chatgpt-desktop'
  );
}

/**
 * One `kg:settings:approveAssistant` call (Story 92.7), shared by the
 * copyable setup and the Settings matrix. Resolves true when approved;
 * a refusal or a rejected channel is logged at warn and resolves false.
 */
export async function requestAssistantApproval(
  hostId: string
): Promise<boolean> {
  if (!isApprovableHostId(hostId)) return false;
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

export type AgentHostGrantsStatus = 'loading' | 'ready' | 'error';

/** A grant change the matrix can make (camelCase; tool modes as an array). */
export interface AgentHostGrantChanges {
  toolModes?: { tool: string; mode: string }[];
  mergeMode?: 'off' | 'propose';
  redactedFields?: string[];
  summariesOnly?: boolean;
}

export type AgentHostLifecycleAction = 'enable' | 'revoke' | 'ignore';

export interface UseAgentHostGrantsResult {
  grants: AgentHostGrant[];
  status: AgentHostGrantsStatus;
  /** True while a write for `hostId` is in flight (tracked per host). */
  isHostBusy: (hostId: string) => boolean;
  reload: () => void;
  /** Enable, revoke or ignore a host. Resolves true when it was saved. */
  changeLifecycle: (
    hostId: string,
    action: AgentHostLifecycleAction
  ) => Promise<boolean>;
  /**
   * Approve a pending host (Story 92.7): its default grant, and agent access
   * on. Resolves true when it was approved; the list is reloaded.
   */
  approve: (hostId: string) => Promise<boolean>;
  /** Change a host's configuration. Resolves true when it was saved. */
  changeGrant: (
    hostId: string,
    changes: AgentHostGrantChanges
  ) => Promise<boolean>;
}

function isGrant(value: unknown): value is AgentHostGrant {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { hostId?: unknown }).hostId === 'string' &&
    typeof (value as { state?: unknown }).state === 'string' &&
    Array.isArray((value as { toolModes?: unknown }).toolModes)
  );
}

/** Enable → grantConsent; Revoke and Ignore → revokeConsent. */
function lifecycleWrite(hostId: string, action: AgentHostLifecycleAction) {
  return action === 'enable'
    ? privacyClient.grantConsent({ integrationType: 'agent_host', hostId })
    : privacyClient.revokeConsent({ integrationType: 'agent_host', hostId });
}

/** The approval write; codes, not a grant, so `data` stays empty (reload). */
async function approveWrite(hostId: string): Promise<{ success: boolean }> {
  return { success: await requestAssistantApproval(hostId) };
}

export function useAgentHostGrants(
  reloadKey: unknown
): UseAgentHostGrantsResult {
  const [grants, setGrants] = useState<AgentHostGrant[]>([]);
  const [status, setStatus] = useState<AgentHostGrantsStatus>('loading');
  const [busyHostIds, setBusyHostIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [reloadCount, setReloadCount] = useState(0);
  // The list as last rendered, so a write can tell whether its host is in it.
  const grantsRef = useRef(grants);
  grantsRef.current = grants;

  useEffect(() => {
    let isMounted = true;
    setStatus('loading');
    void (async () => {
      try {
        const result = await privacyClient.listAgentHostGrants();
        if (!isMounted) return;
        if (result?.success && Array.isArray(result.data)) {
          setGrants(result.data.filter(isGrant));
          setStatus('ready');
          return;
        }
        setStatus('error');
      } catch {
        if (isMounted) setStatus('error');
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [reloadKey, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);

  /** False when `next` is not a grant or its host is not listed (reload). */
  const replaceGrant = useCallback((next: unknown): boolean => {
    if (!isGrant(next)) return false;
    if (!grantsRef.current.some((grant) => grant.hostId === next.hostId)) {
      return false;
    }
    setGrants((current) =>
      current.map((grant) => (grant.hostId === next.hostId ? next : grant))
    );
    return true;
  }, []);

  const runWrite = useCallback(
    async (
      hostId: string,
      write: () => Promise<{ success: boolean; data?: unknown } | undefined>
    ): Promise<boolean> => {
      setBusyHostIds((current) => new Set(current).add(hostId));
      try {
        const result = await write();
        if (!result?.success) return false;
        // A write that answers without a listed grant still committed: reload.
        if (!replaceGrant(result.data)) reload();
        return true;
      } catch {
        return false;
      } finally {
        setBusyHostIds((current) => {
          const next = new Set(current);
          next.delete(hostId);
          return next;
        });
      }
    },
    [reload, replaceGrant]
  );

  const changeLifecycle = useCallback(
    (hostId: string, action: AgentHostLifecycleAction) =>
      runWrite(hostId, () => lifecycleWrite(hostId, action)),
    [runWrite]
  );

  const changeGrant = useCallback(
    (hostId: string, changes: AgentHostGrantChanges) =>
      runWrite(hostId, () =>
        privacyClient.updateAgentHostGrant({ hostId, ...changes })
      ),
    [runWrite]
  );

  const approve = useCallback(
    (hostId: string) => runWrite(hostId, () => approveWrite(hostId)),
    [runWrite]
  );

  const isHostBusy = useCallback(
    (hostId: string) => busyHostIds.has(hostId),
    [busyHostIds]
  );

  return {
    grants,
    status,
    isHostBusy,
    reload,
    changeLifecycle,
    approve,
    changeGrant,
  };
}
