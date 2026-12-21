// SPDX-License-Identifier: EUPL-1.2
/**
 * One host's grant state, live (Story 92.7): the copyable setup watches the
 * host its snippet connects under. Reads `kg:privacy:listAgentHostGrants`
 * and re-reads on `app:agent-host-grants-changed` (main sends it after every
 * committed grant change: a first call's pending row, an approval, an
 * Ignore) and on `reload()`. A host without a row is `none`. Latest read
 * wins; a failed read keeps the last known state (`null` until the first
 * read lands, and again after a host change until that host's first read).
 * Read-only.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { appEvents, privacyClient } from '../../ipc/clients';
import { useIPCEvent } from '../../ipc/hooks/useIPCEvent';
import type { AgentHostGrant } from '../../ipc/operations';
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../../shared/ipcChannelAllowlist';

export type HostGrantState = AgentHostGrant['state'];

export interface UseHostGrantStateResult {
  /** The watched host's state, or `null` before the first read lands. */
  state: HostGrantState | null;
  /** Re-read now (after a write this view made). */
  reload: () => void;
}

const GRANT_STATES: readonly HostGrantState[] = [
  'none',
  'pending',
  'enabled',
  'revoked',
];

function stateOf(rows: unknown, hostId: string): HostGrantState | null {
  if (!Array.isArray(rows)) return null;
  const row = rows.find(
    (candidate: unknown) =>
      typeof candidate === 'object' &&
      candidate !== null &&
      (candidate as { hostId?: unknown }).hostId === hostId
  ) as { state?: unknown } | undefined;
  if (!row) return 'none';
  return GRANT_STATES.find((state) => state === row.state) ?? null;
}

export function useHostGrantState(
  hostId: string | null
): UseHostGrantStateResult {
  // Keyed by host: another host's state never shows for this one (a host
  // change reads `null` until its own first read lands).
  const [read, setRead] = useState<{
    hostId: string;
    state: HostGrantState;
  } | null>(null);
  const [readCount, setReadCount] = useState(0);
  const sequenceRef = useRef(0);

  const reload = useCallback(() => setReadCount((count) => count + 1), []);
  useIPCEvent(appEvents, AGENT_HOST_GRANTS_CHANGED_EVENT, reload, !!hostId);

  useEffect(() => {
    if (!hostId) return;
    const sequence = ++sequenceRef.current;
    void (async () => {
      try {
        const result = await privacyClient.listAgentHostGrants();
        if (sequence !== sequenceRef.current || !result?.success) return;
        const next = stateOf(result.data, hostId);
        if (next) setRead({ hostId, state: next });
      } catch {
        // Keep the last known state; the next event or reload re-reads.
      }
    })();
  }, [hostId, readCount]);

  // An unmount or a host change drops any read still in flight.
  useEffect(
    () => () => {
      sequenceRef.current += 1;
    },
    [hostId]
  );

  return {
    state: hostId && read?.hostId === hostId ? read.state : null,
    reload,
  };
}
