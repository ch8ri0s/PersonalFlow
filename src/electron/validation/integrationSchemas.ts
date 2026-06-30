// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration validation schemas: analytics, LinkedIn, Gmail, and Mac Contacts.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

// ===== ANALYTICS OPERATION SCHEMAS =====
export const analyticsGetStatusSchema = z.object({});

export const analyticsPageSchema = z.object({
  page: z.string().min(1).max(256),
  properties: z
    .record(
      z.string().max(64),
      z.union([z.string().max(512), z.number(), z.boolean(), z.null()])
    )
    .optional(),
});

export const analyticsTrackSchema = z.object({
  event: z.string().min(1).max(256),
  properties: z
    .record(
      z.string().max(64),
      z.union([z.string().max(512), z.number(), z.boolean(), z.null()])
    )
    .optional(),
});

export const analyticsFlushSchema = z.object({});

// ===== LINKEDIN OPERATION SCHEMAS =====
export const linkedInGetStatusSchema = z.object({});

export const linkedInStartOAuthSchema = z.object({});

export const linkedInCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

export const linkedInDisconnectSchema = z.object({});

export const linkedInGetUserProfileSchema = z.object({});

export const linkedInGetConnectionsSchema = z.object({
  integration_id: uuidSchema.optional(),
  limit: z.number().int().positive().max(100).optional().default(50),
});

export const linkedInRefreshConnectionSchema = z.object({});

export const linkedInGetApiPortSchema = z.object({});
export const linkedInHealthCheckSchema = z.object({});
export const linkedInGetExtensionPathSchema = z.object({});
export const linkedInOpenExtensionFolderSchema = z.object({});

export const linkedInSearchWithManualSelectionSchema = z.object({
  query: z.string().min(1).max(500),
  options: z
    .object({
      debug: z.boolean().optional(),
      visible: z.boolean().optional(),
      autoSelectProfile: z.boolean().optional(),
      confidenceThreshold: z.number().min(0).max(1).optional(),
    })
    .optional(),
});

// ===== LINKEDIN TAB OPERATION SCHEMAS (Story 44.1) =====
// Embedded WebContentsView for inline LinkedIn profiles. Channels live
// under `kg:linkedin-tab:*` and are intentionally separate from the
// LinkedIn plugin's `linkedin:*` namespace (see Epic 44 Architecture
// Decision in the story spec).
const linkedInTabBoundsSchema = z
  .object({
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
  })
  .strict();

export const linkedInTabAttachSchema = z
  .object({
    contactId: z.string().min(1),
    bounds: linkedInTabBoundsSchema,
  })
  .strict();

export const linkedInTabDetachSchema = z.object({}).strict();
export const linkedInTabDestroySchema = z.object({}).strict();
export const linkedInTabStatusSchema = z.object({}).strict();
export const linkedInTabSignOutSchema = z.object({}).strict();

export const linkedInTabResizeSchema = z
  .object({
    bounds: linkedInTabBoundsSchema,
  })
  .strict();

// Story 44.2: one new channel — navigate the embedded view to a
// people-search URL pre-filled from the contact's name + current
// employment. The handler resolves the contact via injected services.
export const linkedInTabNavigateSearchSchema = z
  .object({
    contactId: z.string().min(1),
  })
  .strict();

// Story 44.3: opt-in diff against the contact's stored employment.
// `check-updates` reads the BrowserView's DOM (narrow: company +
// jobTitle only) and returns the diff payload to the renderer for the
// preview card.
export const linkedInTabCheckUpdatesSchema = z
  .object({
    contactId: z.string().min(1),
  })
  .strict();

// `enrich` (P3) — LLM-assisted rich extraction of the currently-open profile.
export const linkedInTabEnrichSchema = z
  .object({
    contactId: z.string().min(1),
  })
  .strict();

// `apply-diff` performs the user-confirmed write. Both apply fields
// optional — when both are omitted, the handler records the
// `linkedin_diff_checked_at` observation only (no-changes path).
export const linkedInTabApplyDiffSchema = z
  .object({
    contactId: z.string().min(1),
    applyCompany: z.string().min(1).optional(),
    applyJobTitle: z.string().min(1).optional(),
    // Story 44.4 — contact-entity scalars. Same `optional + min(1)`
    // semantics as the Story 44.3 relation-level fields: when omitted,
    // the field is skipped; when supplied, it's written.
    applyHeadline: z.string().min(1).optional(),
    applyLocation: z.string().min(1).optional(),
  })
  .strict();

// ===== GMAIL OPERATION SCHEMAS =====
export const gmailGetStatusSchema = z.object({});

export const gmailStartOAuthSchema = z.object({});

export const gmailCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

export const gmailDisconnectSchema = z.object({});

export const gmailGetUserProfileSchema = z.object({});

export const gmailRefreshTokenSchema = z.object({});

export const gmailForceReloadCredentialsSchema = z.object({});

export const gmailSyncSchema = z.object({
  integration_id: uuidSchema,
  full_sync: z.boolean().optional().default(false),
});

export const gmailGetContactSuggestionsSchema = z.object({
  limit: z.number().int().positive().max(100).optional().default(10),
  offset: z.number().int().nonnegative().optional().default(0),
});

export const gmailRejectSuggestionSchema = z.object({
  suggestionId: z.string().uuid(),
  reason: z.string().optional(),
});

// Story 5.2: Gmail Scan schemas
// Story 5.12: Lite scan params (since, max_unique_senders)
export const gmailScanStartSchema = z.object({
  incremental: z.boolean().optional().default(false),
  max_emails: z.number().int().positive().optional(),
  since: z.string().datetime().optional(),
  max_unique_senders: z.number().int().positive().optional(),
});

export const gmailScanProgressSchema = z.object({});

export const gmailScanCancelSchema = z.object({});

export const gmailScanStatusSchema = z.object({});

export const gmailScanCreateSuggestionsSchema = z.object({});

// Story 5.6: Gmail refresh and scan history schemas
export const gmailRefreshSchema = z.object({
  max_emails: z.number().int().positive().optional(),
  force: z.boolean().optional(),
});

export const gmailScanLastTimestampSchema = z.object({});

// Story 5.8: Gmail preview (recent emails + upcoming events)
export const gmailGetRecentEmailsSchema = z.object({
  limit: z.number().int().positive().max(10).optional().default(5),
});

export const gmailGetUpcomingEventsSchema = z.object({
  limit: z.number().int().positive().max(10).optional().default(5),
});

// ===== MAC CONTACTS OPERATION SCHEMAS =====

// SECURITY: Strict validation for Apple identifiers to prevent injection
const appleIdentifierSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9:\-_]+$/, 'Invalid Apple identifier format');

export const macContactsGetStatusSchema = z.object({});

export const macContactsGetPermissionStatusSchema = z.object({});

export const macContactsRequestPermissionSchema = z.object({});

export const macContactsDisconnectSchema = z.object({}).strict();

export const macContactsImportSchema = z
  .object({
    direction: z.enum(['to_apple', 'from_apple', 'bidirectional']).optional(),
    merge_duplicates: z.boolean().optional().default(true),
    selected_contacts: z.array(appleIdentifierSchema).optional(),
    batch_size: z.number().min(1).max(500).optional().default(50),
    conflict_resolution: z
      .enum(['prefer_local', 'prefer_apple', 'manual', 'newest'])
      .optional(),
    auto_deduplicate: z.boolean().optional().default(true),
    create_missing: z.boolean().optional().default(true),
  })
  .strict();

export const macContactsSyncSchema = z
  .object({
    direction: z
      .enum(['to_apple', 'from_apple', 'bidirectional'])
      .optional()
      .default('bidirectional'),
    conflict_resolution: z
      .enum(['prefer_local', 'prefer_apple', 'manual', 'newest'])
      .optional()
      .default('manual'),
    batch_size: z.number().min(1).max(500).optional().default(50),
    auto_deduplicate: z.boolean().optional().default(true),
    create_missing: z.boolean().optional().default(true),
  })
  .strict();

export const macContactsSyncContactToAppleSchema = z
  .object({
    contactId: uuidSchema,
  })
  .strict();

export const macContactsGetSyncStatesSchema = z
  .object({
    status: z.enum(['pending', 'synced', 'conflict', 'error']).optional(),
    direction: z.enum(['to_apple', 'from_apple', 'bidirectional']).optional(),
  })
  .strict();

export const macContactsDeleteSyncStateSchema = z
  .object({
    syncStateId: uuidSchema,
  })
  .strict();

export const macContactsResetAllImportsSchema = z.object({}).strict();

// ===== MAC CONTACTS CHANGE DETECTION SCHEMAS =====
export const macContactsDetectChangesSchema = z.object({}).strict();

export const macContactsGetDetectedChangesSchema = z.object({}).strict();

export const macContactsAcceptChangeSchema = z
  .object({
    changeId: uuidSchema,
  })
  .strict();

export const macContactsIgnoreChangeSchema = z
  .object({
    changeId: uuidSchema,
  })
  .strict();

export const macContactsAcceptAllChangesSchema = z
  .object({
    contactId: uuidSchema,
  })
  .strict();

export const macContactsGetChangeStatsSchema = z.object({}).strict();

// Write-back and conflict resolution schemas (Story 9-3)
export const macContactsGetWriteBackStatusSchema = z.object({}).strict();

export const macContactsProcessWriteBackQueueSchema = z
  .object({
    batch_size: z.number().int().min(1).max(100).optional(),
  })
  .strict();

export const macContactsGetConflictsSchema = z.object({}).strict();

export const macContactsResolveConflictSchema = z
  .object({
    syncStateId: uuidSchema,
    resolutionStrategy: z.enum([
      'prefer_local',
      'prefer_apple',
      'newest',
      'manual',
    ]),
    fieldName: z.string().optional(),
    manualValue: z
      .union([
        z.string(),
        z.number(),
        z.boolean(),
        z.array(z.string()),
        z.null(),
      ])
      .optional(),
  })
  .strict();

export const macContactsResolveAllConflictsSchema = z
  .object({
    syncStateId: uuidSchema,
    strategy: z.enum(['prefer_local', 'prefer_apple', 'newest']),
  })
  .strict();

export const macContactsRetryFailedWriteBacksSchema = z
  .object({
    maxRetries: z.number().int().min(1).max(10).optional(),
  })
  .strict();

export const analyticsSchemas = {
  getStatus: analyticsGetStatusSchema,
  page: analyticsPageSchema,
  track: analyticsTrackSchema,
  flush: analyticsFlushSchema,
};

export const linkedInSchemas = {
  getStatus: linkedInGetStatusSchema,
  startOAuth: linkedInStartOAuthSchema,
  callback: linkedInCallbackSchema,
  disconnect: linkedInDisconnectSchema,
  getUserProfile: linkedInGetUserProfileSchema,
  getConnections: linkedInGetConnectionsSchema,
  refreshConnection: linkedInRefreshConnectionSchema,
  searchWithManualSelection: linkedInSearchWithManualSelectionSchema,
  getApiPort: linkedInGetApiPortSchema,
  healthCheck: linkedInHealthCheckSchema,
  getExtensionPath: linkedInGetExtensionPathSchema,
  openExtensionFolder: linkedInOpenExtensionFolderSchema,
};

export const linkedInTabSchemas = {
  attach: linkedInTabAttachSchema,
  detach: linkedInTabDetachSchema,
  destroy: linkedInTabDestroySchema,
  status: linkedInTabStatusSchema,
  signOut: linkedInTabSignOutSchema,
  resize: linkedInTabResizeSchema,
  navigateSearch: linkedInTabNavigateSearchSchema,
  checkUpdates: linkedInTabCheckUpdatesSchema,
  enrich: linkedInTabEnrichSchema,
  applyDiff: linkedInTabApplyDiffSchema,
};

export const gmailSchemas = {
  getStatus: gmailGetStatusSchema,
  startOAuth: gmailStartOAuthSchema,
  callback: gmailCallbackSchema,
  disconnect: gmailDisconnectSchema,
  getUserProfile: gmailGetUserProfileSchema,
  refreshToken: gmailRefreshTokenSchema,
  forceReloadCredentials: gmailForceReloadCredentialsSchema,
  sync: gmailSyncSchema,
  getContactSuggestions: gmailGetContactSuggestionsSchema,
  rejectSuggestion: gmailRejectSuggestionSchema,
  scanStart: gmailScanStartSchema,
  scanProgress: gmailScanProgressSchema,
  scanCancel: gmailScanCancelSchema,
  scanStatus: gmailScanStatusSchema,
  scanCreateSuggestions: gmailScanCreateSuggestionsSchema,
  refresh: gmailRefreshSchema,
  scanLastTimestamp: gmailScanLastTimestampSchema,
  getRecentEmails: gmailGetRecentEmailsSchema,
  getUpcomingEvents: gmailGetUpcomingEventsSchema,
};

export const macContactsSchemas = {
  getStatus: macContactsGetStatusSchema,
  getPermissionStatus: macContactsGetPermissionStatusSchema,
  requestPermission: macContactsRequestPermissionSchema,
  disconnect: macContactsDisconnectSchema,
  import: macContactsImportSchema,
  sync: macContactsSyncSchema,
  syncContactToApple: macContactsSyncContactToAppleSchema,
  getSyncStates: macContactsGetSyncStatesSchema,
  deleteSyncState: macContactsDeleteSyncStateSchema,
  resetAllImports: macContactsResetAllImportsSchema,
  detectChanges: macContactsDetectChangesSchema,
  getDetectedChanges: macContactsGetDetectedChangesSchema,
  acceptChange: macContactsAcceptChangeSchema,
  ignoreChange: macContactsIgnoreChangeSchema,
  acceptAllChanges: macContactsAcceptAllChangesSchema,
  getChangeStats: macContactsGetChangeStatsSchema,
  getWriteBackStatus: macContactsGetWriteBackStatusSchema,
  processWriteBackQueue: macContactsProcessWriteBackQueueSchema,
  getConflicts: macContactsGetConflictsSchema,
  resolveConflict: macContactsResolveConflictSchema,
  resolveAllConflicts: macContactsResolveAllConflictsSchema,
  retryFailedWriteBacks: macContactsRetryFailedWriteBacksSchema,
  setAutoSync: z.object({ enabled: z.boolean() }),
};

// ===== IMESSAGE CONTACT-DISCOVERY SCHEMAS =====
// Read-only discovery of new contacts from the local macOS Messages database.
export const imessageGetStatusSchema = z.object({}).strict();
export const imessageSyncSchema = z.object({}).strict();
export const imessageGetSuggestionsSchema = z.object({}).strict();
export const imessageGetStatsSchema = z.object({}).strict();
export const imessageAcceptSuggestionSchema = z
  .object({ id: uuidSchema })
  .strict();
export const imessageIgnoreSuggestionSchema = z
  .object({ id: uuidSchema })
  .strict();
export const imessageSetAutoSyncSchema = z
  .object({ enabled: z.boolean() })
  .strict();
export const imessageOpenSettingsSchema = z.object({}).strict();

export const imessageSchemas = {
  getStatus: imessageGetStatusSchema,
  sync: imessageSyncSchema,
  getSuggestions: imessageGetSuggestionsSchema,
  getStats: imessageGetStatsSchema,
  acceptSuggestion: imessageAcceptSuggestionSchema,
  ignoreSuggestion: imessageIgnoreSuggestionSchema,
  setAutoSync: imessageSetAutoSyncSchema,
  openSettings: imessageOpenSettingsSchema,
};

// ===== CALENDAR OPERATION SCHEMAS =====
// All six channels currently take no parameters — calendar v1 reuses the
// Gmail integration entity for account scoping. Each schema is `.strict()`
// so accidental future params surface as validation errors instead of
// silently routing through the handler.
export const calendarConnectSchema = z.object({}).strict();
export const calendarDisconnectSchema = z.object({}).strict();
export const calendarGetStatusSchema = z.object({}).strict();
export const calendarSyncNowSchema = z.object({}).strict();
export const calendarListCalendarsSchema = z.object({}).strict();
export const calendarRefreshSchema = z.object({}).strict();

export const calendarSchemas = {
  connect: calendarConnectSchema,
  disconnect: calendarDisconnectSchema,
  getStatus: calendarGetStatusSchema,
  syncNow: calendarSyncNowSchema,
  listCalendars: calendarListCalendarsSchema,
  refresh: calendarRefreshSchema,
};
