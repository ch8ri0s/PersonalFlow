// SPDX-License-Identifier: EUPL-1.2
/**
 * Hook for iMessage contact discovery (Mobile sync Phase 1).
 *
 * Wraps the `window.kg.imessage` IPC sub-API: reports Full Disk Access status,
 * runs a discovery sync, and lists/accepts/ignores discovered-contact
 * suggestions. Transforms the backend's snake_case rows into camelCase for the
 * UI per the project's naming convention.
 */
import { useCallback, useState } from 'react';

export interface IMessageStatus {
  available: boolean;
  connected: boolean;
  reason?: string;
  pendingCount?: number;
  lastSync?: string;
}

export interface IMessageSuggestion {
  id: string;
  handle: string;
  normalizedIdentifier: string;
  identifierKind: 'phone' | 'email';
  displayName: string | null;
  messageCount: number;
  lastMessageAt: string | null;
}

function transformSuggestion(raw: any): IMessageSuggestion {
  return {
    id: raw.id,
    handle: raw.handle,
    normalizedIdentifier: raw.normalized_identifier ?? raw.normalizedIdentifier,
    identifierKind: raw.identifier_kind ?? raw.identifierKind,
    displayName: raw.display_name ?? raw.displayName ?? null,
    messageCount: raw.message_count ?? raw.messageCount ?? 0,
    lastMessageAt: raw.last_message_at ?? raw.lastMessageAt ?? null,
  };
}

interface UseIMessageSyncReturn {
  status: IMessageStatus | null;
  suggestions: IMessageSuggestion[];
  loading: boolean;
  syncing: boolean;
  error: string | null;
  refreshStatus: () => Promise<void>;
  refreshSuggestions: () => Promise<void>;
  sync: () => Promise<boolean>;
  accept: (id: string) => Promise<boolean>;
  ignore: (id: string) => Promise<boolean>;
  setAutoSync: (enabled: boolean) => Promise<boolean>;
  openSettings: () => Promise<void>;
}

export function useIMessageSync(): UseIMessageSyncReturn {
  const [status, setStatus] = useState<IMessageStatus | null>(null);
  const [suggestions, setSuggestions] = useState<IMessageSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const result = await globalThis.kg.imessage.getStatus();
      if (result?.success && result.data) {
        setStatus(result.data as IMessageStatus);
      }
    } catch {
      // Status is supplemental; ignore transient failures.
    }
  }, []);

  const refreshSuggestions = useCallback(async () => {
    setLoading(true);
    try {
      const result = await globalThis.kg.imessage.getSuggestions();
      if (result?.success && Array.isArray(result.data)) {
        setSuggestions(result.data.map(transformSuggestion));
      }
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load suggestions');
    } finally {
      setLoading(false);
    }
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    setError(null);
    try {
      const result = await globalThis.kg.imessage.sync();
      if (result?.success) {
        await refreshSuggestions();
        await refreshStatus();
        return true;
      }
      setError(result?.error ?? 'Sync failed');
      return false;
    } catch (err: any) {
      setError(err?.message ?? 'Sync failed');
      return false;
    } finally {
      setSyncing(false);
    }
  }, [refreshSuggestions, refreshStatus]);

  const accept = useCallback(async (id: string) => {
    try {
      const result = await globalThis.kg.imessage.acceptSuggestion({ id });
      if (result?.success) {
        setSuggestions((prev) => prev.filter((s) => s.id !== id));
        return true;
      }
      setError(result?.error ?? 'Failed to accept suggestion');
      return false;
    } catch (err: any) {
      setError(err?.message ?? 'Failed to accept suggestion');
      return false;
    }
  }, []);

  const ignore = useCallback(async (id: string) => {
    try {
      const result = await globalThis.kg.imessage.ignoreSuggestion({ id });
      if (result?.success) {
        setSuggestions((prev) => prev.filter((s) => s.id !== id));
        return true;
      }
      setError(result?.error ?? 'Failed to ignore suggestion');
      return false;
    } catch (err: any) {
      setError(err?.message ?? 'Failed to ignore suggestion');
      return false;
    }
  }, []);

  const setAutoSync = useCallback(async (enabled: boolean) => {
    try {
      const result = await globalThis.kg.imessage.setAutoSync({ enabled });
      return result?.success === true;
    } catch {
      return false;
    }
  }, []);

  const openSettings = useCallback(async () => {
    try {
      await globalThis.kg.imessage.openSettings();
    } catch {
      // Best-effort; nothing to surface if the pane fails to open.
    }
  }, []);

  return {
    status,
    suggestions,
    loading,
    syncing,
    error,
    refreshStatus,
    refreshSuggestions,
    sync,
    accept,
    ignore,
    setAutoSync,
    openSettings,
  };
}
