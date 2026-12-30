// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-1326: open macOS System Settings › Privacy & Security › Contacts.
 *
 * The address is fixed here, in main. The renderer only asks for "the
 * Contacts privacy pane"; it never sends a URL, so `system:openExternal`
 * and the shared external-URL policy (http/https only) stay as strict as
 * they are.
 *
 * `com.apple.preference.security` is the System Preferences pane id and
 * `Privacy_Contacts` the anchor for the Contacts (kTCCServiceAddressBook)
 * list. Checked against the macOS 27.3 bundles: System Settings registers
 * the `x-apple.systempreferences` scheme, its Privacy & Security extension
 * declares this id as `legacyBundleIdentifier`, and its TCC service list
 * uses `Privacy_Contacts` as the reveal anchor. Older releases were not
 * inspected. A resolved `openExternal` means macOS accepted the URL, not
 * that the Contacts list is on screen.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { logger } from '../../../utils/logger';

export const CONTACTS_PRIVACY_PANE_URL =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts';

export interface OpenContactsPrivacySettingsDeps {
  platform: NodeJS.Platform;
  /** Opens a system URL (`shell.openExternal` via the plugin context). */
  openExternal?: (url: string) => Promise<void>;
}

export async function openContactsPrivacySettings(
  deps: OpenContactsPrivacySettingsDeps
): Promise<ServiceResult<void>> {
  if (deps.platform !== 'darwin') {
    return {
      success: false,
      error: 'System Settings is only available on macOS',
      code: 'UNSUPPORTED_PLATFORM',
    };
  }
  if (!deps.openExternal) {
    logger.warn('[AppleContacts] no system URL opener wired');
    return openFailed();
  }
  try {
    await deps.openExternal(CONTACTS_PRIVACY_PANE_URL);
    return { success: true };
  } catch (error) {
    logger.warn('[AppleContacts] could not open the Contacts privacy pane', {
      error: error instanceof Error ? error.message : String(error),
    });
    return openFailed();
  }
}

function openFailed(): ServiceResult<void> {
  return {
    success: false,
    error: 'Could not open System Settings',
    code: 'OPEN_FAILED',
  };
}
