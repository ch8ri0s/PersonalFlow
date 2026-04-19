// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { userDirectClient } from '../../ipc/clients';

export interface UserProfile {
  name: string;
  email: string;
  avatarPath: string;
}

const DEFAULT_PROFILE: UserProfile = {
  name: '',
  email: '',
  avatarPath: '',
};

/** Custom event name used to sync profile across all hook instances */
const PROFILE_UPDATED_EVENT = 'personalflow:profile-updated';

/** Module-level dedup: share a single in-flight IPC request across all hook instances */
let pendingLoad: Promise<UserProfile> | null = null;

function fetchProfile(): Promise<UserProfile> {
  if (pendingLoad) return pendingLoad;
  pendingLoad = userDirectClient
    .getCurrent()
    .then((result) => {
      const data = result.data as Record<string, string> | undefined;
      if (result.success && data) {
        // userDirectClient transforms response keys to camelCase
        return {
          name:
            data.fullName || data.full_name || data.name || data.username || '',
          email: data.email || '',
          avatarPath:
            data.avatarPath ||
            data.avatar_path ||
            data.avatarUrl ||
            data.avatar_url ||
            '',
        };
      }
      return DEFAULT_PROFILE;
    })
    .finally(() => {
      pendingLoad = null;
    });
  return pendingLoad!;
}

export function useUserProfile() {
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const loaded = await fetchProfile();
      setProfile(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load on mount + listen for cross-instance profile updates
  useEffect(() => {
    loadProfile();

    const handleProfileUpdated = (e: Event) => {
      const detail = (e as CustomEvent<UserProfile>).detail;
      if (detail) {
        setProfile(detail);
      }
    };

    window.addEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
    return () => {
      window.removeEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
    };
  }, [loadProfile]);

  const updateProfile = useCallback(async (updates: Partial<UserProfile>) => {
    try {
      setSaving(true);
      setError(null);

      const backendData: Record<string, string> = {};
      if (updates.name !== undefined) backendData.full_name = updates.name;
      if (updates.email !== undefined) backendData.email = updates.email;
      if (updates.avatarPath !== undefined)
        backendData.avatar_path = updates.avatarPath;

      // IPC schema expects { data: {...} } wrapper
      const result = await userDirectClient.update({ data: backendData });
      if (result.success) {
        setProfile((prev) => {
          const newProfile = { ...prev, ...updates };
          // Notify all other hook instances to update
          window.dispatchEvent(
            new CustomEvent(PROFILE_UPDATED_EVENT, { detail: newProfile })
          );
          return newProfile;
        });
      } else {
        setError(result.error || 'Failed to update profile');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    profile,
    loading,
    saving,
    error,
    updateProfile,
    reload: loadProfile,
  };
}
