// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC channel allowlists shared by the preload composition root and the
 * invoke/event sub-APIs. Inlined for Electron sandbox compatibility — preload
 * cannot import from packages outside the bundled preload graph.
 */

export const ALLOWED_CHANNEL_PREFIXES = [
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
] as const;

export const ALLOWED_EXACT_CHANNELS = new Set<string>([
  'enhance-contact',
  'clear-model-cache',
  'preload-log',
  'start-sync',
  'stop-sync',
  'get-sync-status',
  'services-ready',
  'log',
  'getAvailablePrompts',
]);

export const VALID_EVENT_CHANNELS = new Set<string>([
  'sync-progress',
  'import-progress',
  'services-ready',
  'update-available',
  'update-downloaded',
  'update-error',
  'download-progress',
  'data-changed',
  'linkedin:profileCandidates',
  'linkedin:progress',
  'linkedin:debug',
  'linkedin:contact-imported',
  // Emitted by linkedinApiServer when an extension origin other than the
  // pinned one requests an auth token. Without this entry the renderer cannot
  // subscribe, so a refused extension would fail silently with no user-visible
  // explanation.
  'linkedin:extension-approval-required',
  'linkedin-tab:sign-in-detected',
  'linkedin-tab:navigation',
  'kg:change',
  'gmail:scan:progress',
  'gmail:scan:suggestionsCreated',
  'gmail:oauth:completed',
  'export:progress',
  'app:networkStatusChanged',
  'activity:progress',
  'ai:hardware-recommendation',
  'ai:localModelDownloadProgress',
  'company:bulkEnrichmentProgress',
]);

export const VALID_EVENT_CHANNEL_PREFIXES = ['datasource:'] as const;

export function isAllowedChannel(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;
  if (ALLOWED_EXACT_CHANNELS.has(channel)) return true;
  for (const prefix of ALLOWED_CHANNEL_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }
  return false;
}

export function isValidEventChannel(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;
  if (VALID_EVENT_CHANNELS.has(channel)) return true;
  for (const prefix of VALID_EVENT_CHANNEL_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }
  return false;
}
