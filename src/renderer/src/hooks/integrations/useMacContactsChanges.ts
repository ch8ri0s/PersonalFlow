// SPDX-License-Identifier: EUPL-1.2
/**
 * Hook for Mac Contacts change detection and review (Story 9-2)
 */

import { useState, useCallback } from 'react';
import type { DetectedChange, ChangeStats } from '../../types/macContacts';
import { appleSyncClient } from '../../ipc/clients';

function transformDetectedChange(raw: any): DetectedChange {
  return {
    id: raw.id,
    syncStateId: raw.sync_state_id ?? raw.syncStateId,
    contactId: raw.contact_id ?? raw.contactId,
    contactName: raw.contact_name ?? raw.contactName,
    changeType: raw.change_type ?? raw.changeType,
    fieldDiffs: (raw.field_diffs ?? raw.fieldDiffs ?? []).map((d: any) => ({
      fieldName: d.field_name ?? d.fieldName,
      oldValue: d.old_value ?? d.oldValue,
      newValue: d.new_value ?? d.newValue,
      isCompanyChange: d.is_company_change ?? d.isCompanyChange ?? false,
    })),
    status: raw.status,
    detectedAt: raw.detected_at ?? raw.detectedAt,
    resolvedAt: raw.resolved_at ?? raw.resolvedAt,
  };
}

interface UseMacContactsChangesReturn {
  changes: DetectedChange[];
  stats: ChangeStats | null;
  loading: boolean;
  detecting: boolean;
  error: string | null;
  detectChanges: () => Promise<{
    total: number;
    changes: DetectedChange[];
  } | null>;
  refreshChanges: () => Promise<void>;
  acceptChange: (changeId: string) => Promise<boolean>;
  ignoreChange: (changeId: string) => Promise<boolean>;
  acceptAll: (contactId: string) => Promise<boolean>;
  refreshStats: () => Promise<void>;
}

export function useMacContactsChanges(): UseMacContactsChangesReturn {
  const [changes, setChanges] = useState<DetectedChange[]>([]);
  const [stats, setStats] = useState<ChangeStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detectChanges = useCallback(async () => {
    setDetecting(true);
    setError(null);
    try {
      const result = await appleSyncClient.detectChanges();
      if (result?.success && result.data) {
        // Refresh changes list after detection
        await refreshChangesInternal();
        return {
          total: result.data.total,
          changes: result.data.changes.map(transformDetectedChange),
        };
      }
      if (result?.error) {
        setError(result.error);
      }
      return null;
    } catch (err: any) {
      setError(err.message || 'Detection failed');
      return null;
    } finally {
      setDetecting(false);
    }
  }, []);

  const refreshChangesInternal = async () => {
    try {
      const result = await appleSyncClient.getDetectedChanges();
      if (result?.success && result.data) {
        setChanges(result.data.map(transformDetectedChange));
      }
    } catch {
      // Silently fail on refresh
    }
  };

  const refreshChanges = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await refreshChangesInternal();
    } catch (err: any) {
      setError(err.message || 'Failed to load changes');
    } finally {
      setLoading(false);
    }
  }, []);

  const acceptChange = useCallback(async (changeId: string) => {
    try {
      const result = await appleSyncClient.acceptChange({ changeId });
      if (result?.success) {
        setChanges((prev) => prev.filter((c) => c.id !== changeId));
        return true;
      }
      setError(result?.error || 'Failed to accept change');
      return false;
    } catch (err: any) {
      setError(err.message || 'Failed to accept change');
      return false;
    }
  }, []);

  const ignoreChange = useCallback(async (changeId: string) => {
    try {
      const result = await appleSyncClient.ignoreChange({ changeId });
      if (result?.success) {
        setChanges((prev) => prev.filter((c) => c.id !== changeId));
        return true;
      }
      setError(result?.error || 'Failed to ignore change');
      return false;
    } catch (err: any) {
      setError(err.message || 'Failed to ignore change');
      return false;
    }
  }, []);

  const acceptAll = useCallback(async (contactId: string) => {
    try {
      const result = await appleSyncClient.acceptAllChanges({
        contactId,
      });
      if (result?.success) {
        setChanges((prev) => prev.filter((c) => c.contactId !== contactId));
        return true;
      }
      setError(result?.error || 'Failed to accept all changes');
      return false;
    } catch (err: any) {
      setError(err.message || 'Failed to accept all changes');
      return false;
    }
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const result = await appleSyncClient.getChangeStats();
      if (result?.success && result.data) {
        const raw = result.data as Partial<ChangeStats> & {
          applied?: number;
        };
        setStats({
          pending: raw.pending ?? 0,
          accepted: raw.accepted ?? 0,
          ignored: raw.ignored ?? 0,
          applied: raw.applied ?? 0,
        });
      }
    } catch {
      // Silently fail on stats refresh
    }
  }, []);

  return {
    changes,
    stats,
    loading,
    detecting,
    error,
    detectChanges,
    refreshChanges,
    acceptChange,
    ignoreChange,
    acceptAll,
    refreshStats,
  };
}
