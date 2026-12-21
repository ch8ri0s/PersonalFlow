// SPDX-License-Identifier: EUPL-1.2
/**
 * The Outlook auto-sync switch (Story 54.5).
 *
 * The setting is `plugin.outlook.autoSync`, stored as the string `'true'` or
 * `'false'` (the Apple `macContacts.autoSyncEnabled` pattern). Default-on:
 * only an explicit false disables. The main-process scheduler reads it on
 * every trigger, so a write takes effect on the next tick with no toggle IPC.
 * A failed write keeps the previous value and raises an error toast.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { settingsClient } from '../../../../ipc/clients';
import { useToast } from '../../../../hooks/app/useToast';

export const OUTLOOK_AUTO_SYNC_SETTING_KEY = 'plugin.outlook.autoSync';
export const OUTLOOK_AUTO_SYNC_WRITE_FAILED_KEY =
  'settings.integrationServices.outlook.autoSyncUpdateFailed';

/** Default-on: only an explicit false (string or boolean) disables. */
export function readOutlookAutoSync(value: unknown): boolean {
  return value !== 'false' && value !== false;
}

export interface UseOutlookAutoSyncReturn {
  enabled: boolean;
  saving: boolean;
  toggle: () => Promise<void>;
}

export function useOutlookAutoSync(): UseOutlookAutoSyncReturn {
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  const toast = useToast();
  const { t } = useTranslation();

  useEffect(() => {
    mounted.current = true;
    void settingsClient
      .get({ key: OUTLOOK_AUTO_SYNC_SETTING_KEY })
      .then((result) => {
        if (mounted.current && result.success) {
          setEnabled(readOutlookAutoSync(result.data));
        }
      })
      .catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, []);

  const toggle = useCallback(async () => {
    const next = !enabled;
    setSaving(true);
    let ok = false;
    try {
      const result = await settingsClient.update({
        key: OUTLOOK_AUTO_SYNC_SETTING_KEY,
        value: next ? 'true' : 'false',
      });
      ok = result.success;
    } catch {
      ok = false;
    }
    if (!ok) toast.error(t(OUTLOOK_AUTO_SYNC_WRITE_FAILED_KEY));
    if (!mounted.current) return;
    if (ok) setEnabled(next);
    setSaving(false);
  }, [enabled, toast, t]);

  return { enabled, saving, toggle };
}
