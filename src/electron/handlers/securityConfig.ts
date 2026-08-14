// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Security Configuration
 * Defines security policies for IPC communication
 */

export interface IPCSecurityConfig {
  maxPayloadSize: number; // Maximum request payload size in bytes
  channelWhitelist: string[]; // Allowed IPC channel patterns
  trustedOrigins: string[]; // Allowed renderer process origins
  auditSensitiveChannels: string[]; // Channels requiring audit logs
}

/**
 * Default security configuration for IPC handlers
 */
export const defaultIPCSecurityConfig: IPCSecurityConfig = {
  // Max payload size: 10MB (prevent DoS via large payloads)
  maxPayloadSize: 10 * 1024 * 1024,

  // Allowed channel patterns (use wildcards for pattern matching)
  channelWhitelist: [
    // System channels
    'system:*',
    'app:*',
    'kg:system:*',

    // Knowledge Graph operations (all KG handlers use kg: prefix)
    'kg:*',

    // Legacy entity operations (for backward compatibility)
    'entity:*',
    'relation:*',
    'search:*',

    // Contact and company operations
    'contact:*',
    'company:*',

    // Workflow operations
    'workflow:*',
    'contact-workflow:*',
    'merge-workflow:*',
    'import-workflow:*',

    // Bulk Import operations (CSV import feature)
    'bulk-import:*',

    // Duplicate detection and merge operations
    'duplicate:*',
    'merge:*',

    // Integration channels
    'datasource:*',
    'gmail:*',
    'linkedin:*',
    'mac-contacts:*',
    'macContacts:*',
    'calendar:*',
    'analytics:*',
    'connector:*',

    // Navigation and bookmark channels (Story 3.8 & 3.9)
    'navigation:*',
    'bookmark:*',

    // Export operations (Story 6-7)
    'export:*',

    // Settings and user management
    'settings:*',
    'user:*',

    // AI/Intelligence operations
    'intelligence:*',
    'ai:*',
    'suggestion:*',

    // Relationship intelligence — exact-channel entry (Story 55.2). Kept
    // narrow rather than a broad 'relationship:*' prefix so only the one live
    // reconnect-suggestions channel is whitelisted; the other relationship:*
    // methods remain dead/unimplemented and should not be reachable yet.
    'relationship:getEngagementSuggestions',

    // Update channels
    'update:*',
    'version:*',

    // Activity and tag channels
    'activity:*',
    'tag:*',
  ],

  // Trusted renderer origins (for Electron main window)
  trustedOrigins: [
    'file://', // Local file protocol
    'http://localhost:*', // Development server
    'http://127.0.0.1:*', // Development server alternative
  ],

  // Sensitive channels that require audit logging
  auditSensitiveChannels: [
    'settings:update',
    'settings:delete',
    'user:create',
    'user:delete',
    'user:update',
    'entity:delete',
    'entity:batch-delete',
    'relation:delete',
    'datasource:gmail:disconnect',
    'gmail:startOAuth',
    'gmail:completeOAuth',
    'gmail:disconnect',
    'gmail:forceReloadCredentials',
    'suggestion:approve',
    'suggestion:bulkApprove',
    'suggestion:bulkDismiss',
    'linkedin:connect',
    'mac-contacts:sync',
    'analytics:track-event',
    'kg:privacy:grantConsent',
    'kg:privacy:revokeConsent',
    'kg:privacy:setTelemetryEnabled',
    'kg:privacy:exportAuditLog',
    'kg:settings:exportDatabase',
    'export:toVCard',
    'export:toCsv',
    'bulk-import:execute',
    'bulk-import:validate',
  ],
};

/**
 * Check if channel is whitelisted
 *
 * @param channel - IPC channel name
 * @param whitelist - Array of allowed patterns (supports wildcards)
 * @returns True if channel is allowed
 * @example
 * isChannelWhitelisted('entity:create', ['entity:*']) // true
 * isChannelWhitelisted('malicious:hack', ['entity:*']) // false
 */
// Compiled wildcard patterns, memoized by pattern string. This function runs
// on every IPC invocation across ~40 whitelist patterns; rebuilding each
// RegExp per call was measurable overhead on the hottest path in the app.
const compiledWhitelistPatterns = new Map<string, RegExp>();

function getWhitelistRegex(pattern: string): RegExp {
  let regex = compiledWhitelistPatterns.get(pattern);
  if (!regex) {
    const regexPattern = pattern
      .replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`) // Escape regex special chars
      .replaceAll('*', '.*'); // Convert * to .*
    regex = new RegExp(`^${regexPattern}$`);
    compiledWhitelistPatterns.set(pattern, regex);
  }
  return regex;
}

export function isChannelWhitelisted(
  channel: string,
  whitelist: string[]
): boolean {
  if (!channel || typeof channel !== 'string') {
    return false;
  }

  for (const pattern of whitelist) {
    if (getWhitelistRegex(pattern).test(channel)) {
      return true;
    }
  }

  return false;
}

/**
 * Check if origin is trusted
 *
 * @param origin - Request origin URL
 * @param trustedOrigins - Array of trusted origin patterns
 * @returns True if origin is trusted
 * @example
 * isOriginTrusted('http://localhost:3000', ['http://localhost:*']) // true
 */
export function isOriginTrusted(
  origin: string,
  trustedOrigins: string[]
): boolean {
  if (!origin || typeof origin !== 'string') {
    return false;
  }

  for (const pattern of trustedOrigins) {
    // Convert wildcard pattern to regex
    const regexPattern = pattern
      .replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`) // Escape regex special chars
      .replaceAll('*', '.*'); // Convert * to .*

    const regex = new RegExp(`^${regexPattern}$`);

    if (regex.test(origin)) {
      return true;
    }
  }

  return false;
}

/**
 * Calculate payload size in bytes
 *
 * @param payload - IPC request payload
 * @returns Size in bytes
 */
export function calculatePayloadSize(payload: unknown): number {
  if (payload === null || payload === undefined) {
    return 0;
  }

  try {
    // Serialize to JSON to get approximate size
    const serialized = JSON.stringify(payload);
    // Byte size in UTF-8 without materializing a second copy of the payload
    // (the previous new Blob([serialized]) duplicated up to maxPayloadSize
    // bytes on every IPC call)
    return Buffer.byteLength(serialized, 'utf8');
  } catch {
    // If serialization fails, estimate based on string representation
    return String(payload).length * 2; // Approximate UTF-8 byte size
  }
}

/**
 * Check if channel requires audit logging
 *
 * @param channel - IPC channel name
 * @param auditChannels - Array of channels requiring audit
 * @returns True if channel should be audited
 */
export function requiresAudit(
  channel: string,
  auditChannels: string[]
): boolean {
  return auditChannels.includes(channel);
}
