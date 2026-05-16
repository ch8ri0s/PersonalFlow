// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import { useToast } from './useToast';
import { useTranslation } from './useTranslation';

/**
 * Shared handler for the "Open Extension Folder" button used by both the
 * LinkedIn onboarding wizard and the settings card. Finder reveal and
 * Chrome's "Load unpacked" picker are independent flows — the resolved
 * extension path is copied to the clipboard so the user can paste it
 * into Chrome's picker (⇧⌘G on Mac, address bar on Windows).
 *
 * The caller passes a fully-qualified i18n key prefix (e.g.
 * `onboarding.linkedin.install` or `settings.linkedinExtension`) under
 * which the four keys `openFolderSuccess`, `openFolderSuccessTip`,
 * `openFolderError`, `openFolderErrorTip` must be defined.
 */
export function useOpenLinkedInExtensionFolder(
  keyPrefix: string
): () => Promise<void> {
  const { t } = useTranslation();
  const toast = useToast();

  return useCallback(async () => {
    let path: string | undefined;
    let opened = false;
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('linkedin:openExtensionFolder', {});
      const envelope = result as
        | { success?: boolean; data?: { path?: string } }
        | null
        | undefined;
      path = envelope?.data?.path;
      opened = envelope?.success === true;
    } catch {
      // IPC threw — fall through to error toast below
    }
    if (path) {
      try {
        await navigator.clipboard.writeText(path);
      } catch {
        // Clipboard rejected (focus/permission) — toast still useful
      }
    }
    if (opened) {
      toast.success(t(`${keyPrefix}.openFolderSuccess`), {
        description: t(`${keyPrefix}.openFolderSuccessTip`),
      });
    } else {
      toast.error(t(`${keyPrefix}.openFolderError`), {
        description: t(`${keyPrefix}.openFolderErrorTip`),
      });
    }
  }, [t, toast, keyPrefix]);
}
