// SPDX-License-Identifier: EUPL-1.2
/**
 * useAgentHostGrants — the settings host matrix's data (Story 71.4).
 *
 * Lists every known Assistant Host's grant (`kg:privacy:listAgentHostGrants`)
 * and writes through the privacy client only, so every change reaches the
 * single writer, `AgentHostGrantService`, in the main process:
 * - Enable → `grantConsent({ integrationType: 'agent_host', hostId })`;
 * - Ignore → `revokeConsent(...)` (Ignore = revoke, 2026-11-25);
 * - Revoke (Story 92.8) → the settings client's `revokeAssistant`: the
 *   grant, then main removes the host's config entry and copied skills. It
 *   answers codes (shown by the matrix), so the list is reloaded;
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
  AssistantRevokeResult,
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

/**
 * One `kg:settings:revokeAssistant` call (Story 92.8). Resolves the result,
 * or `null` when the channel refused or rejected (logged at warn).
 */
async function requestAssistantRevoke(
  hostId: string,
  retryRemoval: boolean
): Promise<AssistantRevokeResult | null> {
  if (!isAssistantHostId(hostId)) return null;
  try {
    const result = await settingsClient.revokeAssistant({
      host_id: hostId,
      ...(retryRemoval ? { retry_removal: true } : {}),
    });
    if (result?.success && result.data) return result.data;
    logger.warn('Assistant revoke failed', { hostId, code: result?.code });
    return null;
  } catch (error) {
    logger.warn('Assistant revoke failed', {
      hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}

/** What {@link UseAgentHostGrantsResult.revoke} resolves. */
export interface AgentHostRevokeOutcome {
  /** The grant is revoked (now, or already for a retry). */
  saved: boolean;
  /** Main's answer, removal included; `null` when the call itself failed. */
  result: AssistantRevokeResult | null;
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
  /**
   * Revoke a host, then remove its config entry and copied skills (Story
   * 92.8). `retryRemoval` repeats only the removal of a revoked host.
   */
  revoke: (
    hostId: string,
    options?: { retryRemoval?: boolean }
  ) => Promise<AgentHostRevokeOutcome>;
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

type RunWrite = (
  hostId: string,
  write: () => Promise<{ success: boolean; data?: unknown } | undefined>
) => Promise<boolean>;

/** The revoke write (Story 92.8), keeping main's answer for the caller. */
function useRevokeWrite(
  runWrite: RunWrite
): UseAgentHostGrantsResult['revoke'] {
  return useCallback(
    async (hostId, options = {}) => {
      const answer: { result: AssistantRevokeResult | null } = {
        result: null,
      };
      const saved = await runWrite(hostId, async () => {
        answer.result = await requestAssistantRevoke(
          hostId,
          options.retryRemoval === true
        );
        // A refused revoke still answers success: only a revoked grant saved.
        return { success: answer.result?.consent.status === 'revoked' };
      });
      return { saved, result: answer.result };
    },
    [runWrite]
  );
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

  const runWrite = useCallback<RunWrite>(
    async (hostId, write) => {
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

  const revoke = useRevokeWrite(runWrite);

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
    revoke,
    changeGrant,
  };
}
