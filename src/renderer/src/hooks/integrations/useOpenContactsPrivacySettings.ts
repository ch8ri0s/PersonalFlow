// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1326: the "Open System Settings" action shared by the onboarding Apple
 * Contacts row and the Settings › Apple Contacts panel.
 *
 * It asks main for the Contacts privacy pane over
 * `macContacts:openPrivacySettings`; the pane address is fixed in main, so
 * the renderer never sends a URL. When the pane does not open, a toast tells
 * the user where to go by hand instead of the button doing nothing.
 */
import { useCallback } from 'react';
import { appleSyncClient } from '../../ipc/clients';
import { useToast } from '../app/useToast';
import { useTranslation } from '../app/useTranslation';
import { logger } from '../../utils/logger';

const KEY = 'settings.integrations.macContacts.privacyPane';

/** Resolves true when System Settings opened, false after telling the user. */
export function useOpenContactsPrivacySettings(): () => Promise<boolean> {
  const { t } = useTranslation();
  const toast = useToast();

  return useCallback(async () => {
    let code: unknown;
    try {
      const result = await appleSyncClient.openPrivacySettings();
      if (result?.success) return true;
      code = result?.code;
      logger.warn('Apple Contacts: could not open System Settings', {
        code,
        error: result?.error,
      });
    } catch (error) {
      // The channel is unregistered where the Apple Contacts plugin does
      // not load (any non-macOS build): the invoke rejects.
      logger.warn('Apple Contacts: could not open System Settings', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    toast.error(t(`${KEY}.failedTitle`), {
      description:
        code === 'UNSUPPORTED_PLATFORM'
          ? t(`${KEY}.unsupportedDescription`)
          : t(`${KEY}.failedDescription`),
    });
    return false;
  }, [t, toast]);
}
