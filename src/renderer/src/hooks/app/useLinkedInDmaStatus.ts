// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useEffect, useRef } from 'react';
import { logger } from '../../utils/logger';

export interface LinkedInDmaConsent {
  granted: boolean;
  granted_at: string | Date;
  expires_at: string | Date;
  expired: boolean;
  expiring_soon: boolean;
}

export type LinkedInDmaConnectionStatus =
  | 'disconnected'
  | 'connected'
  | 'expired';

export interface LinkedInDmaStatus {
  connected: boolean;
  status: LinkedInDmaConnectionStatus;
  eligible: boolean;
  attested: boolean;
  timezone_hint: boolean;
  consent: LinkedInDmaConsent | null;
  integration_id?: string;
}

interface InvokeResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface UseLinkedInDmaStatusReturn {
  status: LinkedInDmaStatus | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setAttestation: (attested: boolean) => Promise<boolean>;
  startOAuth: () => Promise<boolean>;
  disconnect: (deleteSourceRecords: boolean) => Promise<boolean>;
}

const errorMessage = (err: unknown): string => {
  return err instanceof Error ? err.message : String(err);
};

interface MutationHelpers {
  refresh: () => Promise<void>;
  setError: (message: string | null) => void;
  label: string;
}

/**
 * Invokes a `linkedin:dma*` mutation channel, refreshing status on success
 * and reporting `error` (via `helpers.setError`) on either a `{ success:
 * false }` response or a thrown error. Shared by setAttestation/startOAuth/
 * disconnect below so each one stays a thin one-liner.
 */
async function invokeDmaMutation<TParams, TResult>(
  channel: string,
  params: TParams,
  helpers: MutationHelpers
): Promise<boolean> {
  try {
    const result: InvokeResult<TResult> = await globalThis.kg.invoke(
      channel,
      params
    );
    if (result?.success) {
      helpers.setError(null);
      await helpers.refresh();
      return true;
    }
    helpers.setError(result?.error ?? null);
    return false;
  } catch (err) {
    logger.error(`Failed to ${helpers.label}:`, { error: errorMessage(err) });
    helpers.setError(errorMessage(err));
    return false;
  }
}

/**
 * Status + mutations for the LinkedIn Data Portability (DMA) connection —
 * an opt-in, EEA/Switzerland-gated cloud connection independent of the
 * LinkedIn Chrome extension capture flow (see useLinkedInExtensionConnected).
 *
 * Polls once on mount and refreshes after every mutation. The attestation
 * checkbox this hook backs must only ever change via explicit user action —
 * this hook never infers or sets `attested` on its own (e.g. from
 * `timezone_hint`); it only reflects whatever the backend reports.
 */
export function useLinkedInDmaStatus(): UseLinkedInDmaStatusReturn {
  const [status, setStatus] = useState<LinkedInDmaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const result: InvokeResult<LinkedInDmaStatus> =
        await globalThis.kg.invoke('linkedin:dmaGetStatus', {});
      if (!mountedRef.current) return;
      if (result?.success && result.data) {
        setStatus(result.data);
        setError(null);
      } else {
        setError(result?.error ?? null);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      logger.error('LinkedIn DMA status not available:', {
        error: errorMessage(err),
      });
      setError(errorMessage(err));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => {
      /* handled inside refresh */
    });
  }, [refresh]);

  const setAttestation = useCallback(
    (attested: boolean) =>
      invokeDmaMutation(
        'linkedin:dmaSetAttestation',
        { attested },
        {
          refresh,
          setError,
          label: 'update LinkedIn DMA attestation',
        }
      ),
    [refresh]
  );

  const startOAuth = useCallback(
    () =>
      invokeDmaMutation(
        'linkedin:dmaStartOAuth',
        {},
        { refresh, setError, label: 'start LinkedIn DMA OAuth flow' }
      ),
    [refresh]
  );

  const disconnect = useCallback(
    (deleteSourceRecords: boolean) =>
      invokeDmaMutation(
        'linkedin:dmaDisconnect',
        { delete_source_records: deleteSourceRecords },
        { refresh, setError, label: 'disconnect LinkedIn DMA' }
      ),
    [refresh]
  );

  return {
    status,
    loading,
    error,
    refresh,
    setAttestation,
    startOAuth,
    disconnect,
  };
}
