// Channel allowlist utilities for preload boundary

const allowedChannelPrefixes = [
  'contact:',
  'contactsNative:',
  'note:',
  'reminder:',
  'organization:',
  'ai:',
  'settings:',
  'sync:',
  'user:',
  'linkedin:',
  'public-linkedin:',
  'analytics:',
  'opik:',
  'posthog:',
  'gmail:',
  'migration:',
  'system:',
  'company:',
  'enrichment:',
  'kg:',
  'database:',
  'app:',
  'keychain:',
  'macContacts:',
];

const allowedExactChannels = new Set<string>([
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

export function isAllowedChannel(channel: string): boolean {
  if (allowedExactChannels.has(channel)) return true;
  return allowedChannelPrefixes.some((p) => channel.startsWith(p));
}
