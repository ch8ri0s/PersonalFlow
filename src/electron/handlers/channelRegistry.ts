// SPDX-License-Identifier: EUPL-1.2
/**
 * Channel Registry — mirrors preload allowlists for CI validation
 * without importing Electron.
 *
 * Story A2.1
 */

/**
 * All IPC channel prefixes allowed by the preload script.
 * Each prefix ends with ':'. A channel is allowed if it starts with any of these.
 */
export const PRELOAD_PREFIXES: readonly string[] = [
  'kg:',
  'entity:',
  'relation:',
  'search:',
  'contact:',
  'contactsNative:',
  'company:',
  'organization:',
  'workflow:',
  'contact-workflow:',
  'merge-workflow:',
  'import-workflow:',
  'bulk-import:',
  'duplicate:',
  'merge:',
  'gmail:',
  'linkedin:',
  'public-linkedin:',
  'mac-contacts:',
  'macContacts:',
  'imessage:',
  'calendar:',
  'analytics:',
  'settings:',
  'user:',
  'intelligence:',
  'ai:',
  'update:',
  'version:',
  'system:',
  'app:',
  'sync:',
  'migration:',
  'tag:',
  'relationship:',
  'data:',
  'connector:',
  'note:',
  'reminder:',
  'enrichment:',
  'suggestion:',
  'bookmark:',
  'navigation:',
  'export:',
  'activity:',
  'metrics:',
];

/**
 * Exact IPC channels allowed by the preload script.
 * These are matched literally (no prefix matching).
 */
export const PRELOAD_EXACT_CHANNELS: readonly string[] = [
  'enhance-contact',
  'clear-model-cache',
  'preload-log',
  'start-sync',
  'stop-sync',
  'get-sync-status',
  'services-ready',
  'log',
  'getAvailablePrompts',
];

/**
 * Event channels that the renderer may subscribe to via ipcRenderer.on().
 */
export const PRELOAD_EVENT_CHANNELS: readonly string[] = [
  'sync-progress',
  'import-progress',
  'services-ready',
  'update-available',
  'update-downloaded',
  'update-error',
  'download-progress',
  'data-changed',
  'linkedin:profileCandidates',
  'kg:change',
  'gmail:scan:progress',
  'gmail:scan:suggestionsCreated',
  'export:progress',
  'app:networkStatusChanged',
  'activity:progress',
  'linkedin:contact-imported',
];

/**
 * Returns true if the channel is allowed by the preload script —
 * either by matching a prefix in PRELOAD_PREFIXES or being listed
 * in PRELOAD_EXACT_CHANNELS.
 */
export function isChannelAllowedByPreload(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;

  for (const exactChannel of PRELOAD_EXACT_CHANNELS) {
    if (channel === exactChannel) return true;
  }

  for (const prefix of PRELOAD_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }

  return false;
}

/**
 * Returns true if the channel matches any pattern in the whitelist.
 *
 * Pattern rules:
 * - `prefix:*` matches any channel starting with `prefix:`
 * - Exact string matches otherwise (no wildcards in other positions)
 *
 * @example
 * isChannelAllowedBySecurity('system:health', ['system:*'])  // true
 * isChannelAllowedBySecurity('malicious:hack', ['kg:*'])     // false
 * isChannelAllowedBySecurity('settings:update', ['settings:update']) // true
 */
export function isChannelAllowedBySecurity(
  channel: string,
  whitelist: string[]
): boolean {
  if (!channel || typeof channel !== 'string') return false;

  for (const pattern of whitelist) {
    if (pattern.endsWith(':*')) {
      const prefix = pattern.slice(0, -1); // Remove the '*', keep the ':'
      if (channel.startsWith(prefix)) return true;
    } else {
      if (channel === pattern) return true;
    }
  }

  return false;
}
