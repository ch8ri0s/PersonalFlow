// SPDX-License-Identifier: EUPL-1.2
/**
 * useAgentActivity — Agent Activity's data (Story 71.6).
 *
 * - The list: `kg:privacy:getAgentActivity`, agent calls only, filtered by
 *   host and outcome on the server, offset-paged (as `useAuditLog`).
 * - The weekly counter: `kg:privacy:getAgentActivityCounter`. A failure
 *   only hides the counter; the list is unaffected.
 * - Live refresh: after the auditor writes a row, main sends
 *   `app:agent-activity-recorded`; the hook re-reads the first page while it
 *   is shown (a later page is left alone, so rows do not shift under the
 *   user, until they navigate) and the counter, throttled to one reload per
 *   second (trailing). No polling.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appEvents, privacyClient } from '../../ipc/clients';
import { useIPCEvent } from '../../ipc/hooks/useIPCEvent';
import type {
  AgentActivityEntry,
  AgentActivityWeeklyCounter,
} from '../../ipc/operations';
import { AGENT_ACTIVITY_PAGE_SIZE } from '../../../../shared/agentSurface/agentActivity';
import { AGENT_ACTIVITY_RECORDED_EVENT } from '../../../../shared/ipcChannelAllowlist';

export type AgentActivityOutcome = AgentActivityEntry['outcome'];

export interface AgentActivityFilterState {
  hostId?: string;
  outcome?: AgentActivityOutcome;
}

export type AgentActivityStatus = 'loading' | 'ready' | 'error';

export interface UseAgentActivityResult {
  entries: AgentActivityEntry[];
  total: number;
  page: number;
  totalPages: number;
  status: AgentActivityStatus;
  error: string | null;
  filters: AgentActivityFilterState;
  setFilters: (filters: AgentActivityFilterState) => void;
  setPage: (page: number) => void;
  retry: () => void;
  /** Null while loading or when the counter could not be read (hidden). */
  counter: AgentActivityWeeklyCounter | null;
  /** Re-read the counter (e.g. after a revoke changed the cloud flag). */
  reloadCounter: () => void;
  /** Bumped once per throttled burst of recorded calls. */
  liveKey: number;
}

/**
 * Trailing throttle of live reloads: at most one per second (a busy agent
 * stays under the readers' rate limit), and the first event of a burst is
 * shown within 1 s.
 */
export const LIVE_RELOAD_DELAY_MS = 1000;

function isEntry(value: unknown): value is AgentActivityEntry {
  const entry = value as Partial<AgentActivityEntry> | null;
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof entry.id === 'string' &&
    typeof entry.hostId === 'string' &&
    typeof entry.outcome === 'string' &&
    Array.isArray(entry.entityIdsReturned)
  );
}

function useWeeklyCounter(reloadKey: number) {
  const [counter, setCounter] = useState<AgentActivityWeeklyCounter | null>(
    null
  );
  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const result = await privacyClient.getAgentActivityCounter();
        if (!isMounted) return;
        setCounter(result?.success && result.data ? result.data : null);
      } catch {
        if (isMounted) setCounter(null);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [reloadKey]);
  return counter;
}

/** Live refresh: a write bumps the key at most once per window. */
function useLiveReloadKey(): number {
  const [liveKey, setLiveKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRecorded = useCallback(() => {
    if (timerRef.current) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setLiveKey((key) => key + 1);
    }, LIVE_RELOAD_DELAY_MS);
  }, []);
  useIPCEvent(appEvents, AGENT_ACTIVITY_RECORDED_EVENT, onRecorded);
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );
  return liveKey;
}

export function useAgentActivity(): UseAgentActivityResult {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<AgentActivityEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<AgentActivityStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilterState] = useState<AgentActivityFilterState>({});
  const [retryCount, setRetryCount] = useState(0);
  const liveKey = useLiveReloadKey();
  const [counterReloads, setCounterReloads] = useState(0);
  const counter = useWeeklyCounter(liveKey + retryCount + counterReloads);
  // Live reloads apply to the first page only; a later page stays put.
  const listLiveKey = page === 0 ? liveKey : -1;

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const result = await privacyClient.getAgentActivity({
          filters: { hostId: filters.hostId, outcome: filters.outcome },
          pagination: {
            limit: AGENT_ACTIVITY_PAGE_SIZE,
            offset: page * AGENT_ACTIVITY_PAGE_SIZE,
          },
        });
        if (!isMounted) return;
        if (result?.success && result.data) {
          setEntries(result.data.entries.filter(isEntry));
          setTotal(result.data.total);
          setError(null);
          setStatus('ready');
          return;
        }
        setError(result?.error || t('agentActivity.loadFailed'));
        setStatus('error');
      } catch (err) {
        if (!isMounted) return;
        setError(
          err instanceof Error ? err.message : t('agentActivity.loadFailed')
        );
        setStatus('error');
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [filters, page, listLiveKey, retryCount, t]);

  const setFilters = useCallback((next: AgentActivityFilterState) => {
    setFilterState(next);
    setPage(0);
    setStatus('loading');
  }, []);

  const changePage = useCallback((next: number) => {
    setPage(next);
    setStatus('loading');
  }, []);

  const retry = useCallback(() => {
    setStatus('loading');
    setRetryCount((count) => count + 1);
  }, []);

  const reloadCounter = useCallback(
    () => setCounterReloads((count) => count + 1),
    []
  );

  return {
    entries,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / AGENT_ACTIVITY_PAGE_SIZE)),
    status,
    error,
    filters,
    setFilters,
    setPage: changePage,
    retry,
    counter,
    reloadCounter,
    liveKey,
  };
}
