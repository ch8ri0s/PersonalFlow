// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { settingsClient } from '../ipc/clients';

export interface EncryptionInfo {
  isEncrypted: boolean;
  encryptionMethod: string | null;
  cipherVersion: string | null;
  enabledDate: string | null;
}

export interface UseEncryptionReturn {
  encryptionInfo: EncryptionInfo | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

function formatCamelCase(data: {
  is_encrypted: boolean;
  encryption_method: string | null;
  cipher_version: string | null;
  enabled_date: string | null;
}): EncryptionInfo {
  return {
    isEncrypted: data.is_encrypted,
    encryptionMethod: data.encryption_method,
    cipherVersion: data.cipher_version,
    enabledDate: data.enabled_date,
  };
}

export function useEncryption(): UseEncryptionReturn {
  const [encryptionInfo, setEncryptionInfo] = useState<EncryptionInfo | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEncryptionStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await settingsClient['get-encryption-status']();
      if (result?.success && result.data) {
        setEncryptionInfo(formatCamelCase(result.data as any));
      } else {
        setError(result?.error || 'Failed to get encryption status');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEncryptionStatus();
    // Safe: fetchEncryptionStatus is memoized with useCallback and has no dependencies
    // so it's stable across renders and won't cause infinite loops
  }, [fetchEncryptionStatus]);

  return {
    encryptionInfo,
    isLoading,
    error,
    refresh: fetchEncryptionStatus,
  };
}
