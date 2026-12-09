// SPDX-License-Identifier: EUPL-1.2
/**
 * useCaptureDiagnostics — reads the latest LinkedIn capture-diagnostics
 * snapshot the Chrome extension pushed to the app (Story 57.2).
 *
 * Read-only: this hook never writes settings, never mutates the KG, and
 * never triggers a sync.
 *
 * Absence and failure are DISTINCT states:
 * - `data: null` with no `error` → the extension has never reported (or the
 *   stored blob no longer validates, which the main process reports as
 *   absent). This is a normal state, not a problem.
 * - `error` set → the IPC read itself failed. The panel shows an error
 *   state rather than pretending there are no captures.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { linkedinClient } from '../../ipc/clients';
import type { CaptureDiagnostics } from '../../ipc/operations/linkedinOperations';

export interface UseCaptureDiagnosticsReturn {
  /** Latest snapshot, or `null` when nothing has ever been reported. */
  data: CaptureDiagnostics | null;
  loading: boolean;
  /** Non-null only when the read itself failed. */
  error: string | null;
  refresh: () => Promise<void>;
}

export interface UseCaptureDiagnosticsOptions {
  /**
   * `false` while the LinkedIn source is hidden (Story 89.2, AD-31): no read
   * is made, `refresh` does nothing and the state stays empty, not loading.
   */
  enabled?: boolean;
}

export function useCaptureDiagnostics({
  enabled = true,
}: UseCaptureDiagnosticsOptions = {}): UseCaptureDiagnosticsReturn {
  const [data, setData] = useState<CaptureDiagnostics | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const result = await linkedinClient.getCaptureDiagnostics();
      if (!mountedRef.current) return;
      if (result.success) {
        setData(result.data ?? null);
        setError(null);
      } else {
        // A failed read is NOT "no captures" — keep the two apart.
        setError(result.error || 'diagnostics-unavailable');
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  return { data, loading, error, refresh };
}

export default useCaptureDiagnostics;
