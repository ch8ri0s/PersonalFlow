// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.2: Save URL + Search Instead actions sub-hook.
 *
 * Encapsulates the chrome action state (overwrite modal, busy flags) and
 * its IPC dispatch. Extracted from the main `useLinkedInTabController`
 * to keep both functions within the project's max-lines-per-function
 * budget.
 *
 * State ownership (Decision D2 — race fix): `contactLinkedInUrl` is the
 * single source of truth, owned by the parent contact-detail container.
 * On a successful save, this hook fires `onUrlSaved(url)` so the parent
 * updates its own state synchronously. We do NOT mirror the value
 * locally — that would let a stale parent prop overwrite a fresh save
 * on the next re-render (`kg:change` broadcast is deferred system-wide).
 */
import { useCallback, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';

import { logger } from '../../../../utils/logger';
import {
  navigateLinkedInTabSearch,
  saveLinkedInUrlToContact,
} from '../../../../ipc/operations/linkedinTabOperations';
import {
  LINKEDIN_PROFILE_URL_PATTERN,
  extractProfileVanity,
} from './linkedinProfileUrlPattern';

export type SaveDisabledReason = 'notProfile' | 'alreadySaved' | null;

/**
 * Compute the Save URL button's enable/disable state from the current
 * BrowserView URL and the contact's stored linkedinUrl.
 *
 * Two-tier check:
 *  1. `alreadySaved` — fires whenever the user is anywhere on the
 *     contact's profile (same `/in/<vanity>` slug), tolerantly of
 *     LinkedIn's URL embellishments: trailing slash, query params it
 *     appends during in-app navigation (`?miniProfileUrn=…`,
 *     `?utm_source=…`), hash fragments, and sub-pages like
 *     `/in/<vanity>/details/about/`. This is the signal the chrome bar
 *     uses to collapse — "the user is already looking at the right
 *     profile, no action available here."
 *  2. `notProfile` — the strict pattern guard for the Save URL button.
 *     We only enable Save when the user is on a *canonical* profile
 *     URL (no query/hash/sub-path), since that's the only shape we'd
 *     want to persist to the contact record.
 */
export const computeSaveDisabledReason = (params: {
  currentUrl: string | null;
  contactLinkedInUrl: string | null;
}): SaveDisabledReason => {
  const { currentUrl, contactLinkedInUrl } = params;
  const currentVanity = extractProfileVanity(currentUrl);
  const savedVanity = extractProfileVanity(contactLinkedInUrl);
  if (currentVanity && savedVanity && currentVanity === savedVanity) {
    return 'alreadySaved';
  }
  if (!currentUrl || !LINKEDIN_PROFILE_URL_PATTERN.test(currentUrl)) {
    return 'notProfile';
  }
  return null;
};

export interface SaveAndSearchActions {
  showOverwriteModal: boolean;
  isSaving: boolean;
  isSearching: boolean;
  isSearchInsteadVisible: boolean;
  saveDisabledReason: SaveDisabledReason;
  handleSaveUrl: () => void;
  handleConfirmOverwrite: () => Promise<void>;
  handleCancelOverwrite: () => void;
  handleSearchInstead: () => Promise<void>;
}

export const useSaveAndSearchActions = (params: {
  contactId: string;
  currentUrl: string | null;
  contactLinkedInUrl: string | null;
  t: TFunction;
  toastSuccess: (msg: string) => void;
  toastError: (msg: string) => void;
  /**
   * Called with the freshly-saved URL after `kg:entity:update` succeeds.
   * The parent owns the canonical contact state and must apply the
   * update to its `Contact` record so the next render reflects it.
   */
  onUrlSaved?: (url: string) => void;
}): SaveAndSearchActions => {
  const {
    contactId,
    currentUrl,
    contactLinkedInUrl,
    t,
    toastSuccess,
    toastError,
    onUrlSaved,
  } = params;
  const [showOverwriteModal, setShowOverwriteModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const saveDisabledReason = useMemo(
    () =>
      computeSaveDisabledReason({
        currentUrl,
        contactLinkedInUrl,
      }),
    [currentUrl, contactLinkedInUrl]
  );

  const isSearchInsteadVisible = useMemo(() => {
    // Code-review patch P11: tightened to spec — visible only when the
    // current URL is the stored URL or a descendant of it. Previously
    // also showed on /feed, /mynetwork, and unrelated profiles.
    if (!contactLinkedInUrl) return false;
    if (!currentUrl) return true;
    if (currentUrl.includes('/search/results/people/')) return false;
    const normalize = (url: string): string => url.replace(/\/+$/, '');
    return normalize(currentUrl).startsWith(normalize(contactLinkedInUrl));
  }, [contactLinkedInUrl, currentUrl]);

  const persistSavedUrl = useCallback(async (): Promise<boolean> => {
    if (!currentUrl) return false;
    // Decision D5 — defense-in-depth: a navigation event firing between
    // the user's Save click and this handler executing could leave
    // `currentUrl` pointing at a non-profile page even though the gate
    // was satisfied at click time. Re-validate at the persistence
    // boundary so the regex is the last word before we write.
    if (!LINKEDIN_PROFILE_URL_PATTERN.test(currentUrl)) {
      logger.warn(
        'LinkedInTab: refused to save non-profile URL at persistence boundary',
        { currentUrl }
      );
      return false;
    }
    setIsSaving(true);
    try {
      const result = await saveLinkedInUrlToContact({
        contactId,
        url: currentUrl,
      });
      if (!result.success) {
        toastError(t('linkedinTab.chrome.saveUrl.toast.error'));
        logger.error('LinkedInTab: save URL failed', { error: result.error });
        return false;
      }
      onUrlSaved?.(currentUrl);
      toastSuccess(t('linkedinTab.chrome.saveUrl.toast.success'));
      return true;
    } finally {
      setIsSaving(false);
    }
  }, [contactId, currentUrl, t, toastSuccess, toastError, onUrlSaved]);

  const handleSaveUrl = useCallback((): void => {
    if (saveDisabledReason !== null) return;
    if (contactLinkedInUrl && contactLinkedInUrl !== currentUrl) {
      setShowOverwriteModal(true);
      return;
    }
    void persistSavedUrl();
  }, [saveDisabledReason, contactLinkedInUrl, currentUrl, persistSavedUrl]);

  const handleConfirmOverwrite = useCallback(async (): Promise<void> => {
    const succeeded = await persistSavedUrl();
    if (succeeded) setShowOverwriteModal(false);
  }, [persistSavedUrl]);

  const handleCancelOverwrite = useCallback((): void => {
    setShowOverwriteModal(false);
  }, []);

  const handleSearchInstead = useCallback(async (): Promise<void> => {
    setIsSearching(true);
    try {
      const result = await navigateLinkedInTabSearch({ contactId });
      if (!result.success) {
        toastError(t('linkedinTab.errors.attachFailed'));
        logger.error('LinkedInTab: navigate-search failed', {
          error: result.error,
        });
      }
    } finally {
      setIsSearching(false);
    }
  }, [contactId, t, toastError]);

  return {
    showOverwriteModal,
    isSaving,
    isSearching,
    isSearchInsteadVisible,
    saveDisabledReason,
    handleSaveUrl,
    handleConfirmOverwrite,
    handleCancelOverwrite,
    handleSearchInstead,
  };
};
