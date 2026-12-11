// SPDX-License-Identifier: EUPL-1.2
/**
 * The empty-session fallback of step 3's assistant tile (Story 93.9): with no
 * step-2 outcome this renderer session (e.g. after a relaunch), the tile and
 * the privacy line read the live grants. Returns the first `enabled` host,
 * named by its stored `displayName` or else its label. Reads
 * `kg:privacy:listAgentHostGrants` once and again on
 * `app:agent-host-grants-changed` (no polling); latest read wins, a failed
 * read keeps the last known answer. `active: false` reads nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { appEvents, privacyClient } from '../../../ipc/clients';
import { useIPCEvent } from '../../../ipc/hooks/useIPCEvent';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { agentHostLabel } from '../../../components/settings/panels/agentHostMatrixLabels';
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../../../shared/ipcChannelAllowlist';
import type { EnabledAssistantHost } from './summaryTiles';

export interface EnabledAssistantHostResult {
  host: EnabledAssistantHost | null;
  /** The first read has landed. */
  read: boolean;
}

interface GrantRow {
  hostId: string;
  state: string;
  displayName: string | null;
}

const isGrantRow = (row: unknown): row is GrantRow =>
  typeof row === 'object' &&
  row !== null &&
  typeof (row as { hostId?: unknown }).hostId === 'string' &&
  typeof (row as { state?: unknown }).state === 'string';

export function useEnabledAssistantHost(
  active: boolean
): EnabledAssistantHostResult {
  const { tSettings } = useTranslation();
  const [row, setRow] = useState<GrantRow | null>(null);
  const [read, setRead] = useState(false);
  const [readCount, setReadCount] = useState(0);
  const sequenceRef = useRef(0);

  const reload = useCallback(() => setReadCount((count) => count + 1), []);
  useIPCEvent(appEvents, AGENT_HOST_GRANTS_CHANGED_EVENT, reload, active);

  useEffect(() => {
    if (!active) return;
    const sequence = ++sequenceRef.current;
    void (async () => {
      try {
        const result = await privacyClient.listAgentHostGrants();
        if (sequence !== sequenceRef.current || !result?.success) return;
        const rows: unknown[] = Array.isArray(result.data) ? result.data : [];
        const enabled = rows.find(
          (candidate): candidate is GrantRow =>
            isGrantRow(candidate) && candidate.state === 'enabled'
        );
        setRow(enabled ?? null);
        setRead(true);
      } catch {
        // Keep the last known answer; the next event re-reads.
      }
    })();
  }, [active, readCount]);

  // An unmount drops any read still in flight.
  useEffect(
    () => () => {
      sequenceRef.current += 1;
    },
    []
  );

  const host = row
    ? {
        hostId: row.hostId,
        name: row.displayName?.trim() || agentHostLabel(row.hostId, tSettings),
      }
    : null;
  return { host: active ? host : null, read };
}
