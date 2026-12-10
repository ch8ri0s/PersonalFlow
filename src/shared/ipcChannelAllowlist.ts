// SPDX-License-Identifier: EUPL-1.2
/**
 * Single IPC channel allowlist for PersonalFLOW.
 *
 * Preload invoke/on, channelRegistry (CI), and the handler security
 * whitelist all derive from these lists. Adding a family means editing
 * this file once — not three copies.
 *
 * Prefix convention (existing code uses both; pick ONE for a new family):
 * - KG core: `kg:<family>:` (entity, relation, search, chat, settings, system).
 * - Plugins / review flows: `<family>:` with no `kg:` (gmail, linkedin,
 *   duplicate, merge, activity, calendar).
 * Do not register both `foo:` and `kg:foo:` for the same new family.
 */

import { LINKEDIN_TAB_KEY_FORWARDED_EVENT } from './linkedinTabKeyForwarding';

/** Invoke prefixes. A channel is allowed if it starts with any of these. */
export const IPC_CHANNEL_PREFIXES = [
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
  'outlook:',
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

/** Invoke channels matched literally (no prefix). */
export const IPC_EXACT_INVOKE_CHANNELS = [
  'enhance-contact',
  'clear-model-cache',
  'preload-log',
  'start-sync',
  'stop-sync',
  'get-sync-status',
  'services-ready',
  'log',
  'getAvailablePrompts',
] as const;

/**
 * Story 54.1 — main → renderer event fired once an Outlook loopback OAuth
 * attempt fully succeeded. One constant shared by the plugin (sender), the
 * renderer bridge (listener) and the preload event allowlist below.
 */
export const OUTLOOK_OAUTH_COMPLETED_EVENT = 'outlook:oauth:completed';

/**
 * Story 54.5 — main → renderer event around a background (interval or
 * app-focus) Outlook sync. Payload `{ phase: 'started' | 'finished',
 * trigger: 'interval' | 'focus', status?, reason? }`; the renderer refreshes
 * the Outlook card and sync health on `finished`. One constant shared by the
 * plugin (sender), the renderer listener and the preload event allowlist.
 */
export const OUTLOOK_SYNC_PROGRESS_EVENT = 'outlook:sync:progress';

/**
 * DW-201 — main → renderer event fired when a Gmail loopback OAuth attempt
 * ends without a grant (denied, consent refused, invalid state, exchange
 * error). Payload `{ integration_id, oauth_state, error, code? }`. One constant
 * shared by the plugin (sender), the renderer bridge (listener) and the
 * preload event allowlist below.
 */
export const GMAIL_OAUTH_FAILED_EVENT = 'gmail:oauth:failed';

/**
 * Story 70.6 — the tray's Agent Activity entry: main shows the window, then
 * sends this so the renderer opens Settings → Agent Activity (71.6). One
 * constant shared by main (sender), the renderer listener and the preload
 * event allowlist below.
 */
export const OPEN_AGENT_ACTIVITY_EVENT = 'app:open-agent-activity';

/**
 * Story 71.9 — a pending host's first-call notice: main shows the window,
 * then sends this so the renderer opens Settings → Integrations → AI Agent
 * Access, where the host can be approved. Shared by main (sender), the
 * renderer listener and the preload event allowlist below.
 */
export const OPEN_AGENT_ACCESS_EVENT = 'app:open-agent-access';

/**
 * Story 71.6 — main → renderer event sent after the agent call auditor wrote
 * a row (no payload). An open Agent Activity panel reloads its first page
 * while it is shown (a later page is left alone until the user navigates),
 * so a refused call shows within a second without polling.
 */
export const AGENT_ACTIVITY_RECORDED_EVENT = 'app:agent-activity-recorded';

/**
 * Story 92.7 — main → renderer event sent after every committed Assistant
 * Host grant change (no payload). An open copyable setup and the Settings
 * host matrix re-read the grants, so a first call's pending row shows live.
 */
export const AGENT_HOST_GRANTS_CHANGED_EVENT = 'app:agent-host-grants-changed';

/**
 * Story 91.2 — main → renderer event carrying the new local AI status
 * whenever its state, model or found model changes (payload: the status,
 * snake_case; the renderer's event client converts it to camelCase).
 * The startup status may fire before the window exists and is then dropped:
 * consumers read `ai:getLocalAIStatus` on mount and treat this event as
 * changes only.
 */
export const LOCAL_AI_STATUS_CHANGED_EVENT = 'ai:localAIStatusChanged';

/**
 * DW-277 — `code` of a {@link GMAIL_OAUTH_FAILED_EVENT} for an attempt that got
 * no callback before the loopback window closed (the Google tab was closed).
 * Shared by the plugin (sender) and the renderer bridge (translated copy).
 */
export const GMAIL_OAUTH_TIMEOUT_CODE = 'GMAIL_OAUTH_TIMEOUT';
/** Main-process English `error` sent with {@link GMAIL_OAUTH_TIMEOUT_CODE}. */
export const GMAIL_OAUTH_TIMEOUT_ERROR =
  'Gmail sign-in timed out. Try connecting again.';

/**
 * DW-310 — `code` of a {@link GMAIL_OAUTH_FAILED_EVENT} for an attempt that a
 * newer Gmail Connect replaced. Quiet: the renderer drops the attempt's
 * pending-consent marker and re-reads status, with no toast or error panel.
 */
export const GMAIL_OAUTH_REPLACED_CODE = 'GMAIL_OAUTH_REPLACED';
/** Main-process English `error` sent with {@link GMAIL_OAUTH_REPLACED_CODE}. */
export const GMAIL_OAUTH_REPLACED_ERROR =
  'Gmail sign-in was replaced by a newer attempt.';

/**
 * Push events the renderer may subscribe to via ipcRenderer.on().
 * Live list is what preload used to keep only in VALID_EVENT_CHANNELS.
 */
export const IPC_EVENT_CHANNELS = [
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
  'linkedin:extension-approval-required',
  'linkedin-tab:sign-in-detected',
  'linkedin-tab:navigation',
  LINKEDIN_TAB_KEY_FORWARDED_EVENT,
  'kg:change',
  'gmail:scan:progress',
  'gmail:scan:suggestionsCreated',
  'gmail:oauth:completed',
  GMAIL_OAUTH_FAILED_EVENT,
  OUTLOOK_OAUTH_COMPLETED_EVENT,
  OUTLOOK_SYNC_PROGRESS_EVENT,
  OPEN_AGENT_ACTIVITY_EVENT,
  OPEN_AGENT_ACCESS_EVENT,
  AGENT_ACTIVITY_RECORDED_EVENT,
  AGENT_HOST_GRANTS_CHANGED_EVENT,
  'export:progress',
  'app:networkStatusChanged',
  'activity:progress',
  'ai:hardware-recommendation',
  'ai:localModelDownloadProgress',
  LOCAL_AI_STATUS_CHANGED_EVENT,
  'company:bulkEnrichmentProgress',
] as const;

/** Event prefixes (subscribe), in addition to IPC_EVENT_CHANNELS. */
export const IPC_EVENT_CHANNEL_PREFIXES = ['datasource:'] as const;

/**
 * Prefixes that must NOT become `prefix*` on the handler security whitelist.
 * Story 55.2: only `relationship:getEngagementSuggestions` is live.
 */
export const IPC_SECURITY_PREFIX_EXCEPTIONS: ReadonlySet<string> = new Set([
  'relationship:',
]);

export const IPC_SECURITY_EXACT_CHANNELS = [
  'relationship:getEngagementSuggestions',
] as const;

/**
 * Security patterns that are not invoke prefixes (events, nested kg:system).
 */
export const IPC_SECURITY_EXTRA_PATTERNS = [
  'datasource:*',
  'kg:system:*',
] as const;

export type IpcChannelPrefix = (typeof IPC_CHANNEL_PREFIXES)[number];

export function isIpcInvokeChannelAllowed(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;
  for (const exact of IPC_EXACT_INVOKE_CHANNELS) {
    if (channel === exact) return true;
  }
  for (const prefix of IPC_CHANNEL_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }
  return false;
}

export function isIpcEventChannelAllowed(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;
  for (const exact of IPC_EVENT_CHANNELS) {
    if (channel === exact) return true;
  }
  for (const prefix of IPC_EVENT_CHANNEL_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }
  return false;
}

/**
 * Handler-factory security whitelist derived from the invoke prefix list.
 * `prefix:` → `prefix:*`, minus {@link IPC_SECURITY_PREFIX_EXCEPTIONS}.
 */
export function buildIpcSecurityWhitelist(): string[] {
  const patterns: string[] = [];
  for (const prefix of IPC_CHANNEL_PREFIXES) {
    if (IPC_SECURITY_PREFIX_EXCEPTIONS.has(prefix)) continue;
    patterns.push(`${prefix}*`);
  }
  for (const extra of IPC_SECURITY_EXTRA_PATTERNS) {
    patterns.push(extra);
  }
  for (const exact of IPC_SECURITY_EXACT_CHANNELS) {
    patterns.push(exact);
  }
  return patterns;
}
