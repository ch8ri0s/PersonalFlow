// SPDX-License-Identifier: EUPL-1.2
/**
 * useAgentHostGrants — the settings host matrix's data (Story 71.4).
 *
 * Lists every known Assistant Host's grant (`kg:privacy:listAgentHostGrants`)
 * and writes through the privacy client only, so every change reaches the
 * single writer, `AgentHostGrantService`, in the main process:
 * - Enable → `grantConsent({ integrationType: 'agent_host', hostId })`;
 * - Revoke and Ignore → `revokeConsent(...)` (Ignore = revoke, 2026-11-25);
 * - tool modes, merge line, redaction, Summaries Only → `updateAgentHostGrant`.
 *
 * A successful write replaces that host's row with the grant the main
 * process returns; the other rows are left as they are. The list is
 * reloaded whenever `reloadKey` changes (the panel passes the master
 * agent-access switch, so turning access on shows the legacy grant).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { privacyClient } from '../../ipc/clients';
import type { AgentHostGrant } from '../../ipc/operations';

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
      runWrite(hostId, () =>
        action === 'enable'
          ? privacyClient.grantConsent({
              integrationType: 'agent_host',
              hostId,
            })
          : privacyClient.revokeConsent({
              integrationType: 'agent_host',
              hostId,
            })
      ),
    [runWrite]
  );

  const changeGrant = useCallback(
    (hostId: string, changes: AgentHostGrantChanges) =>
      runWrite(hostId, () =>
        privacyClient.updateAgentHostGrant({ hostId, ...changes })
      ),
    [runWrite]
  );

  const isHostBusy = useCallback(
    (hostId: string) => busyHostIds.has(hostId),
    [busyHostIds]
  );

  return { grants, status, isHostBusy, reload, changeLifecycle, changeGrant };
}
