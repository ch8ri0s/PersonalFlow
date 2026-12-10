// SPDX-License-Identifier: EUPL-1.2
/**
 * The plugins the app ships, in registration order. This is the one list:
 * the composition root (`integration-services.ts`) registers exactly these
 * with the `PluginRegistry`, and the IPC contract guard boots the same list
 * through a real registry, so a new plugin's channels reach the guard
 * without anyone remembering to add them.
 *
 * AD-31: a plugin on `HIDDEN_SOURCES` is still listed here; the registry
 * skips its `onLoad`.
 */
import type { Plugin } from '../../plugins/core/types';
import { GmailPlugin } from '../../plugins/gmail/index';
import { LinkedInPlugin } from '../../plugins/linkedin/index';
import { AppleContactsPlugin } from '../../plugins/apple-contacts/index';
import { CalendarPlugin } from '../../plugins/calendar/index';
import { OutlookPlugin } from '../../plugins/outlook/index';

export function createBuiltinPlugins(): Plugin[] {
  return [
    new GmailPlugin(),
    new LinkedInPlugin(),
    new AppleContactsPlugin(),
    new CalendarPlugin(),
    new OutlookPlugin(),
  ];
}
