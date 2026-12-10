// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { userDirectClient } from '../../ipc/clients';
import { setRendererDefaultCountryOverride } from '../../utils/phoneFormatter';
import type { CountryCode } from 'libphonenumber-js';

export interface UserEmail {
  id: string;
  address: string;
  type: 'work' | 'personal' | 'other';
  isPrimary: boolean;
}

export interface UserProfile {
  name: string;
  /** Primary email (convenience — always mirrors the is_primary has_email entry). */
  email: string;
  avatarPath: string;
  /** All emails owned by the user, via has_email relations. */
  emails: UserEmail[];
  /** ISO-3166 alpha-2 country. Empty string means "use system default". */
  region: string;
}

const DEFAULT_PROFILE: UserProfile = {
  name: '',
  email: '',
  avatarPath: '',
  emails: [],
  region: '',
};

/** Custom event name used to sync profile across all hook instances */
const PROFILE_UPDATED_EVENT = 'personalflow:profile-updated';

/** Module-level dedup: share a single in-flight IPC request across all hook instances */
let pendingLoad: Promise<UserProfile> | null = null;

async function fetchProfile(): Promise<UserProfile> {
  if (pendingLoad) return pendingLoad;
  pendingLoad = (async () => {
    try {
      const [currentRes, prefsRes, emailsRes] = await Promise.all([
        userDirectClient.getCurrent(),
        userDirectClient.getPreferences(),
        userDirectClient.getEmails(),
      ]);

      // getCurrent returns the User entity (camelCased by the client): the
      // display name is the `name` column (kept equal to
      // `properties.fullName` by kg:user:update); the avatar and email live
      // under `properties`.
      const data = currentRes.data as
        | {
            name?: string | null;
            properties?: Record<string, string | undefined> | null;
          }
        | undefined;
      const props = data?.properties ?? {};
      // Preferences come back grouped by category from the backend:
      // { user: { region: "CH", ... }, contacts: { ... }, ui: { ... } }.
      // We store our region preference under category 'user', so read
      // from the user sub-object — falling back to a flat lookup just
      // in case any older callers wrote it at the top level.
      const prefsRaw =
        (prefsRes.data as Record<string, unknown> | undefined) ?? {};
      const userPrefs =
        (prefsRaw.user as Record<string, unknown> | undefined) ??
        prefsRaw ??
        {};
      // The IPC client transforms response keys to camelCase, so what
      // arrives here is `isPrimary`, not `is_primary`. We accept both
      // shapes defensively in case the client ever stops transforming
      // (or a caller bypasses it).
      const emailsData = (emailsRes.data ?? []) as Array<{
        id: string;
        address: string;
        type: 'work' | 'personal' | 'other';
        isPrimary?: boolean;
        is_primary?: boolean;
      }>;

      const emails: UserEmail[] = emailsData.map((e) => ({
        id: e.id,
        address: e.address,
        type: e.type,
        isPrimary: !!(e.isPrimary ?? e.is_primary),
      }));
      const primary = emails.find((e) => e.isPrimary) || emails[0];

      return {
        name: props.fullName || data?.name || props.username || '',
        email: primary?.address || props.email || '',
        avatarPath: props.avatarUrl || '',
        emails,
        region: (userPrefs.region as string) || '',
      };
    } finally {
      pendingLoad = null;
    }
  })();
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

  // Push the user's region preference into the phone formatter so every
  // PhoneRow / formatter helper uses it as the parse fallback instead
  // of the raw system locale. Empty string means "inherit system".
  useEffect(() => {
    if (profile.region && /^[A-Z]{2}$/.test(profile.region)) {
      setRendererDefaultCountryOverride(profile.region as CountryCode);
    } else {
      setRendererDefaultCountryOverride(null);
    }
  }, [profile.region]);

  const broadcast = useCallback((next: UserProfile) => {
    window.dispatchEvent(
      new CustomEvent(PROFILE_UPDATED_EVENT, { detail: next })
    );
  }, []);

  const updateProfile = useCallback(
    async (updates: Partial<Pick<UserProfile, 'name' | 'avatarPath'>>) => {
      try {
        setSaving(true);
        setError(null);

        // Keys of userUpdateSchema (strict): anything else is rejected.
        const backendData: { name?: string; avatarUrl?: string } = {};
        if (updates.name !== undefined) backendData.name = updates.name;
        if (updates.avatarPath !== undefined)
          backendData.avatarUrl = updates.avatarPath;

        const result = await userDirectClient.update({ data: backendData });
        if (result.success) {
          setProfile((prev) => {
            const next = { ...prev, ...updates };
            broadcast(next);
            return next;
          });
        } else {
          setError(result.error || 'Failed to update profile');
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to update profile'
        );
      } finally {
        setSaving(false);
      }
    },
    [broadcast]
  );

  const updateRegion = useCallback(
    async (region: string) => {
      try {
        setSaving(true);
        setError(null);
        const result = await userDirectClient.setPreference('region', region);
        if (result.success) {
          setProfile((prev) => {
            const next = { ...prev, region };
            broadcast(next);
            return next;
          });
        } else {
          setError(result.error || 'Failed to update region');
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to update region'
        );
      } finally {
        setSaving(false);
      }
    },
    [broadcast]
  );

  const refreshEmails = useCallback(async () => {
    const res = await userDirectClient.getEmails();
    const emailsData = (res.data ?? []) as Array<{
      id: string;
      address: string;
      type: 'work' | 'personal' | 'other';
      isPrimary?: boolean;
      is_primary?: boolean;
    }>;
    const emails: UserEmail[] = emailsData.map((e) => ({
      id: e.id,
      address: e.address,
      type: e.type,
      isPrimary: !!(e.isPrimary ?? e.is_primary),
    }));
    const primary = emails.find((e) => e.isPrimary) || emails[0];
    setProfile((prev) => {
      const next = {
        ...prev,
        emails,
        email: primary?.address || prev.email,
      };
      broadcast(next);
      return next;
    });
  }, [broadcast]);

  const addEmail = useCallback(
    async (params: {
      address: string;
      type?: UserEmail['type'];
      isPrimary?: boolean;
    }) => {
      try {
        setSaving(true);
        setError(null);
        const res = await userDirectClient.addEmail({
          address: params.address,
          type: params.type,
          is_primary: params.isPrimary,
        });
        if (!res.success) {
          setError(res.error || 'Failed to add email');
          return;
        }
        await refreshEmails();
      } finally {
        setSaving(false);
      }
    },
    [refreshEmails]
  );

  const updateEmail = useCallback(
    async (params: {
      id: string;
      address?: string;
      type?: UserEmail['type'];
      isPrimary?: boolean;
    }) => {
      try {
        setSaving(true);
        setError(null);
        const res = await userDirectClient.updateEmail({
          email_id: params.id,
          address: params.address,
          type: params.type,
          is_primary: params.isPrimary,
        });
        if (!res.success) {
          setError(res.error || 'Failed to update email');
          return;
        }
        await refreshEmails();
      } finally {
        setSaving(false);
      }
    },
    [refreshEmails]
  );

  const removeEmail = useCallback(
    async (emailId: string) => {
      try {
        setSaving(true);
        setError(null);
        const res = await userDirectClient.removeEmail({ email_id: emailId });
        if (!res.success) {
          setError(res.error || 'Failed to remove email');
          return;
        }
        await refreshEmails();
      } finally {
        setSaving(false);
      }
    },
    [refreshEmails]
  );

  return {
    profile,
    loading,
    saving,
    error,
    updateProfile,
    updateRegion,
    addEmail,
    updateEmail,
    removeEmail,
    reload: loadProfile,
  };
}
