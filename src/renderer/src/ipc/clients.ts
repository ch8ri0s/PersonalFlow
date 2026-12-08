// SPDX-License-Identifier: EUPL-1.2
/**
 * Pre-configured IPC Clients
 *
 * Ready-to-use, type-safe IPC clients for each domain.
 * These clients provide compile-time checking for channel names and parameters.
 *
 * Usage:
 *   import { contactClient, companyClient, tagClient } from '@/ipc/clients';
 *
 *   // Type-safe call with autocomplete
 *   const result = await contactClient.getById('uuid-123');
 *   if (result.success) {
 *     console.log(result.data.firstName); // TypeScript knows this is Contact
 *   }
 *
 * Benefits over window.kg.invoke():
 * 1. Compile-time type safety for channel names
 * 2. Type-safe parameters and return values
 * 3. IDE autocomplete for all operations
 * 4. Centralized error handling
 * 5. Optional debug logging
 */

import {
  createIPCClient,
  createDirectIPCClient,
  type IPCClientConfig,
  type ServiceResult,
} from './createIPCClient';
import { createIPCEventClient } from './createIPCEventClient';
import type { UpdateEvents } from './events/updateEvents';
import type { ExportEvents } from './events/exportEvents';
import type { AppEvents } from './events/appEvents';
import type { LinkedInEvents } from './events/linkedinEvents';
import type { CompanyEvents } from './events/companyEvents';
import type { AIEvents, LocalAIStatusEvents } from './events/aiEvents';
import type { DatasourceScanEvents } from './events/datasourceEvents';
import type {
  ContactOperations,
  ContactEntityOperations,
  ContactStreamlinedOperations,
  ContactQuickOperations,
  ContactBatchOperations,
  WorkflowContactOperations,
  EntityDirectOperations,
  EntityInvokeOperations,
  SearchOperations,
  SystemOperations,
} from './operations/contactOperations';
import type {
  CompanyOperations,
  CompanyEntityOperations,
} from './operations/companyOperations';
import type { TagOperations } from './operations/tagOperations';
import type {
  DuplicateOperations,
  DuplicateDirectOperations,
} from './operations/duplicateOperations';
import type {
  MergeOperations,
  MergeDirectOperations,
} from './operations/mergeOperations';
import type {
  SettingsOperations,
  SettingsDirectOperations,
} from './operations/settingsOperations';
import type {
  IntelligenceDirectOperations,
  RelationshipIntelligenceOperations,
  AIHardwareOperations,
} from './operations/intelligenceOperations';
import type { SuggestionOperations } from './operations/suggestionOperations';
import type {
  NavigationDirectOperations,
  BookmarkDirectOperations,
  RelationDirectOperations,
} from './operations/graphOperations';
import type { RelationOperations } from './operations/relationOperations';
import type {
  VersionDirectOperations,
  UserDirectOperations,
  ActivityDirectOperations,
  PrivacyOperations,
  AnalyticsOperations,
  BulkImportOperations,
  ExportOperations,
  ConnectorOperations,
  AppOperations,
  KgChangeOperations,
} from './operations/miscOperations';
import type { AppleSyncOperations } from './operations/appleSyncOperations';
import type {
  GmailOperations,
  GmailScanOperations,
} from './operations/gmailOperations';
import type { LinkedInOperations } from './operations/linkedinOperations';
import type { OutlookOperations } from './operations/outlookOperations';
import type { SyncConflictOperations } from './operations/syncConflictOperations';
import type {
  AttributeOperations,
  AttributeOptionOperations,
  AttributeValueOperations,
  HistoryOperations,
  RecordsOperations,
  ViewOperations,
} from './operations/recordsOperations';
import type { StrengthOperations } from './operations/strengthOperations';
import type { SensitivityOperations } from './operations/sensitivityOperations';
import type { TimelineOperations } from './operations/timelineOperations';
import type { TaskOperations } from './operations/taskOperations';

/**
 * Default configuration for all clients
 * Enable debug mode in development for troubleshooting
 */
const defaultConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: true,
  transformToCamelCase: true,
};

/**
 * Mixed-key IPC schemas (connector:*, macContacts:*, gmail:*, linkedin:*).
 * Auto snake/camel transform would rewrite `integrationId` and fail Zod.
 */
const integrationConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: false,
  transformToCamelCase: false,
};

/**
 * Contact IPC Client
 *
 * Provides type-safe access to all contact operations.
 * Channel pattern: contact:${methodName}
 *
 * @example
 * ```typescript
 * // Get contact by ID
 * const result = await contactClient.getById('uuid-123');
 *
 * // Create contact
 * const newContact = await contactClient.create({
 *   firstName: 'John',
 *   lastName: 'Doe',
 *   email: 'john@example.com'
 * });
 *
 * // Search contacts
 * const searchResult = await contactClient.search({ query: 'John', limit: 10 });
 * ```
 */
export const contactClient = createIPCClient<ContactOperations>(
  'contact',
  defaultConfig
);

/**
 * Contact Entity Client (Direct API)
 *
 * Provides direct access to window.kg.entity methods for contacts.
 * Use this when you need lower-level entity operations.
 *
 * @example
 * ```typescript
 * const result = await contactEntityClient.get({ id: 'uuid-123' });
 * const contacts = await contactEntityClient.getByType({
 *   type: 'Contact',
 *   limit: 50,
 *   offset: 0
 * });
 * ```
 */
export const contactEntityClient =
  createDirectIPCClient<ContactEntityOperations>('entity', defaultConfig);

/**
 * Company IPC Client
 *
 * Provides type-safe access to all company operations.
 * Channel pattern: company:${methodName}
 *
 * @example
 * ```typescript
 * // Get company by ID
 * const result = await companyClient.getById('uuid-123');
 *
 * // Get dashboard data
 * const dashboard = await companyClient.getDashboard({
 *   search: 'tech',
 *   limit: 20
 * });
 *
 * // Get company contacts
 * const contacts = await companyClient.getContacts('company-uuid');
 * ```
 */
export const companyClient = createIPCClient<CompanyOperations>(
  'company',
  defaultConfig
);

/**
 * Company Entity Client (Direct API)
 *
 * Provides direct access to window.kg.entity methods for companies.
 */
export const companyEntityClient =
  createDirectIPCClient<CompanyEntityOperations>('entity', defaultConfig);

/**
 * Tag IPC Client
 *
 * Type-safe access to the tag channels the main process serves.
 * Channel pattern: tag:${methodName}
 *
 * @example
 * ```typescript
 * const result = await tagClient.search({ query: 'vip', limit: 10 });
 * ```
 */
export const tagClient = createIPCClient<TagOperations>('tag', defaultConfig);

/**
 * Duplicate Detection IPC Client
 *
 * Provides type-safe access to all duplicate detection operations.
 * Channel pattern: duplicate:${methodName}
 *
 * Feature: 002-dedup-merge-optimization
 *
 * @example
 * ```typescript
 * // Find all duplicate groups
 * const result = await duplicateClient.findAll({ entityType: 'Contact' });
 *
 * // Get a specific group
 * const group = await duplicateClient.getGroup('group-uuid');
 *
 * // Mark as reviewed
 * await duplicateClient.markReviewed('group-uuid', 'merge');
 * ```
 */
/**
 * Duplicate client config: outgoing camelCase params get transformed to
 * snake_case for the backend, but responses come back snake_case verbatim —
 * same rationale as `mergeDirectConfig` below. The duplicate review UI
 * (comparisonUtils member matching via `entity_id`, `field_scores` similarity
 * lookups, ComparisonHeader's `confidence_score`/`match_type`, and
 * DuplicateGroupCard's `properties.first_name` reads) is typed against the
 * snake_case contract. The auto camelCase transform was silently renaming
 * those keys, losing similarity scores and confidence in the side-by-side
 * review.
 */
const duplicateConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: true,
  transformToCamelCase: false,
};

export const duplicateClient = createIPCClient<DuplicateOperations>(
  'duplicate',
  duplicateConfig
);

/**
 * Duplicate Direct Client
 *
 * Provides direct access to window.kg.duplicate methods.
 */
export const duplicateDirectClient =
  createDirectIPCClient<DuplicateDirectOperations>(
    'duplicate',
    duplicateConfig
  );

/**
 * Duplicate Pin Client (Story 52.6)
 *
 * Direct access to `window.kg.duplicate.pinField` / `.unpinField`. This is
 * a *separate* client from `duplicateDirectClient` above because it needs
 * the opposite transform setting: `pinField`/`unpinField` accept camelCase
 * params (`{ entityId, field, value }`) directly on the preload function —
 * the same "camelCase JS signature, snake_case wire payload built
 * internally" pattern as `createManualGroup`. Routing this call through
 * `duplicateConfig` (transformToSnakeCase: true) would rewrite `entityId`
 * to `entity_id` *before* it ever reaches the preload's own destructuring,
 * silently dropping the argument — the exact class of bug already on record
 * for `findAll`'s `entityType`/`similarityThreshold` params on this same
 * shared client (see the comment above). `value` also travels verbatim:
 * for multi-value fields it can be a nested object (an email/phone entry)
 * whose keys must not be rewritten.
 */
const duplicatePinConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: false,
  transformToCamelCase: false,
};

export const duplicatePinClient = createDirectIPCClient<
  Pick<DuplicateDirectOperations, 'pinField' | 'unpinField'>
>('duplicate', duplicatePinConfig);

/**
 * Merge IPC Client
 *
 * Provides type-safe access to all merge operations.
 * Channel pattern: merge:${methodName}
 *
 * Feature: 002-dedup-merge-optimization
 *
 * @example
 * ```typescript
 * // Preview a merge
 * const preview = await mergeClient.preview({
 *   primaryEntityId: 'uuid-1',
 *   duplicateEntityIds: ['uuid-2', 'uuid-3']
 * });
 *
 * // Execute the merge
 * const result = await mergeClient.execute({
 *   primaryEntityId: 'uuid-1',
 *   duplicateEntityIds: ['uuid-2', 'uuid-3'],
 *   fieldSelections: preview.data.fieldSources
 * });
 *
 * // Undo if needed
 * await mergeClient.undo(result.data.mergeId);
 * ```
 */
export const mergeClient = createIPCClient<MergeOperations>(
  'merge',
  defaultConfig
);

/**
 * Merge client config: outgoing camelCase params get transformed to snake_case
 * for the backend, but responses come back snake_case verbatim. The merge
 * handlers (`merge:get-candidates`, `merge:execute-with-selections`, …) and
 * every consumer hook (useMergeFieldSelection, useMergeExecution, useMergeUndo,
 * useMergePreview, useMergeHistory, useMergeSnapshots, NWayMergeView,
 * Duplicates page) read snake_case keys. Auto camelCase transform was
 * silently zeroing every multi-word field — see ContractType
 * GetMergeCandidatesResponse in specs/004-merge-field-selection/.
 */
const mergeDirectConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: true,
  transformToCamelCase: false,
};

/**
 * Merge Direct Client
 *
 * Provides direct access to window.kg.merge methods.
 */
export const mergeDirectClient = createDirectIPCClient<MergeDirectOperations>(
  'merge',
  mergeDirectConfig
);

/**
 * Settings IPC Client
 *
 * Provides type-safe access to all settings operations.
 * Channel pattern: kg:settings:${methodName}
 *
 * Note: Settings channels use the `kg:settings:` prefix (not just `settings:`)
 * because they are part of the core KG namespace.
 */
/**
 * Settings client uses NO case transformation because setting keys are
 * stored verbatim (mix of snake_case and camelCase in production data).
 * Transforming would corrupt key lookups.
 */
const settingsConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: false,
  transformToCamelCase: false,
};

export const settingsClient = createIPCClient<SettingsOperations>(
  'kg:settings',
  settingsConfig
);

/**
 * Settings Direct Client
 *
 * Provides direct access to window.kg.settings methods.
 */
export const settingsDirectClient =
  createDirectIPCClient<SettingsDirectOperations>('settings', settingsConfig);

/**
 * Relation Direct Client
 *
 * Provides direct access to window.kg.relation methods.
 * Supports relationship CRUD, graph traversal, and network queries.
 */
export const relationDirectClient =
  createDirectIPCClient<RelationDirectOperations>('relation', defaultConfig);

/**
 * KG Relation Invoke Client
 *
 * Uses invoke pattern for kg:relation:* channels.
 * Used for batch and query operations not available on the direct relation API.
 */
export const kgRelationClient = createIPCClient<
  RelationOperations & {
    getBatch: (params: {
      entity_ids: string[];
      relation_types?: string[];
    }) => Promise<ServiceResult<Record<string, unknown[]>>>;
  }
>('kg:relation', defaultConfig);

/**
 * KG Entity Invoke Client
 *
 * Uses invoke pattern for kg:entity:* channels.
 * Used for batch operations via invoke (vs direct API).
 */
export const kgEntityClient = createIPCClient<{
  getBatch: (params: { ids: string[] }) => Promise<ServiceResult<any[]>>;
}>('kg:entity', defaultConfig);

/**
 * Sync Conflict Client
 *
 * Uses invoke pattern for kg:sync:conflict:* channels (Story 53.2).
 * Backs the Review Inbox's sync-conflict card: list open conflicts and
 * apply a per-field resolution.
 */
export const syncConflictClient = createIPCClient<SyncConflictOperations>(
  'kg:sync:conflict',
  defaultConfig
);

/**
 * Typed-records clients (ADR-0047 / ADR-0048, slice 1a). One client per
 * channel namespace, because the Proxy builds `${namespace}:${method}`.
 */
export const attributeClient = createIPCClient<AttributeOperations>(
  'kg:attribute',
  defaultConfig
);
export const attributeOptionClient = createIPCClient<AttributeOptionOperations>(
  'kg:attribute:option',
  defaultConfig
);
export const attributeValueClient = createIPCClient<AttributeValueOperations>(
  'kg:attribute:value',
  defaultConfig
);
export const recordsClient = createIPCClient<RecordsOperations>(
  'kg:records',
  defaultConfig
);
export const viewClient = createIPCClient<ViewOperations>(
  'kg:view',
  defaultConfig
);
export const historyClient = createIPCClient<HistoryOperations>(
  'kg:history',
  defaultConfig
);

/**
 * Relationship Strength Client (Story 11.2)
 *
 * Invoke pattern for kg:strength:* (get / recompute / list). Rides the generic
 * `window.kg.invoke` bridge, which the `kg:` allowlist prefix already covers,
 * so no dedicated preload module is needed.
 */
export const strengthClient = createIPCClient<StrengthOperations>(
  'kg:strength',
  defaultConfig
);

/**
 * Record Timeline Client
 *
 * Uses invoke pattern for kg:timeline:* channels (Story 11-3). Backs the
 * contact page's Activity tab: one merged, cursor-paginated event stream.
 */
export const timelineClient = createIPCClient<TimelineOperations>(
  'kg:timeline',
  defaultConfig
);

/**
 * Task Client
 *
 * Uses invoke pattern for kg:task:* channels (M9: tasks and reminders).
 */
export const taskClient = createIPCClient<TaskOperations>(
  'kg:task',
  defaultConfig
);

/**
 * Navigation Direct Client
 *
 * Provides direct access to window.kg.navigation methods.
 * Tracks entity visits and provides recent/frequent history.
 */
export const navigationDirectClient =
  createDirectIPCClient<NavigationDirectOperations>(
    'navigation',
    defaultConfig
  );

/**
 * Bookmark Direct Client
 *
 * Provides direct access to window.kg.bookmark methods.
 * Manages saved graph traversal paths.
 */
export const bookmarkDirectClient =
  createDirectIPCClient<BookmarkDirectOperations>('bookmark', defaultConfig);

/**
 * Search Direct Client
 *
 * Provides direct access to window.kg.search methods.
 */
export const searchDirectClient = createDirectIPCClient<{
  companyDashboard: (params: any) => Promise<any>;
}>('search', defaultConfig);

/**
 * Contact Streamlined Client
 *
 * Handles contact:streamlined:* channels (colon-separated).
 * Channel pattern: contact:streamlined:${methodName}
 */
export const contactStreamlinedClient =
  createIPCClient<ContactStreamlinedOperations>(
    'contact:streamlined',
    defaultConfig
  );

/**
 * Contact Quick Client
 *
 * Handles contact:quick:* channels.
 */
export const contactQuickClient = createIPCClient<ContactQuickOperations>(
  'contact:quick',
  defaultConfig
);

/**
 * Contact Batch Client
 *
 * Handles contact:batch:* channels.
 */
export const contactBatchClient = createIPCClient<ContactBatchOperations>(
  'contact:batch',
  defaultConfig
);

/**
 * Workflow Contact Client
 *
 * Handles kg:workflow:* channels for contact operations.
 * Channel pattern: kg:workflow:${methodName}
 */
export const workflowContactClient = createIPCClient<WorkflowContactOperations>(
  'kg:workflow',
  defaultConfig
);

/**
 * Entity Direct Client
 *
 * Provides direct access to window.kg.entity methods.
 * Used for generic entity CRUD (delete, restore, getCascadeImpact, update, getByType).
 */
export const entityDirectClient = createDirectIPCClient<EntityDirectOperations>(
  'entity',
  defaultConfig
);

/**
 * Entity Invoke Client
 *
 * Handles entity:* channels via invoke pattern.
 * Used for operations like entity:updateNote that are not in the direct API.
 */
export const entityInvokeClient = createIPCClient<EntityInvokeOperations>(
  'entity',
  defaultConfig
);

/**
 * Search Client
 *
 * Handles kg:search:* channels.
 * Channel pattern: kg:search:${methodName}
 */
export const searchClient = createIPCClient<SearchOperations>(
  'kg:search',
  defaultConfig
);

/**
 * System Client
 *
 * Handles system:* channels.
 * Channel pattern: system:${methodName}
 */
export const systemClient = createIPCClient<SystemOperations>(
  'system',
  defaultConfig
);

/**
 * Intelligence Direct Client
 *
 * Provides direct access to window.kg.intelligence methods.
 * Used for AI text generation, entity extraction, embedding generation,
 * and queue management for asynchronous AI tasks.
 *
 * @example
 * ```typescript
 * const status = await intelligenceDirectClient.getAIStatus();
 * const embedding = await intelligenceDirectClient.generateEmbedding('some text');
 * ```
 */
export const intelligenceDirectClient =
  createDirectIPCClient<IntelligenceDirectOperations>(
    'intelligence',
    defaultConfig
  );

/**
 * Relationship Intelligence Client
 *
 * Provides type-safe access to relationship intelligence operations.
 * Channel pattern: relationship:${methodName}
 *
 * @example
 * ```typescript
 * const suggestions = await relationshipClient.getEngagementSuggestions({
 *   limit: 10,
 * });
 * ```
 */
export const relationshipClient =
  createIPCClient<RelationshipIntelligenceOperations>(
    'relationship',
    defaultConfig
  );

/**
 * Suggestion Client
 *
 * Provides type-safe access to AI suggestion operations.
 * Channel pattern: suggestion:${methodName}
 *
 * @example
 * ```typescript
 * const suggestions = await suggestionClient.list({ status: 'pending', limit: 10 });
 * await suggestionClient.approve({ id: 'suggestion-uuid' });
 * await suggestionClient.bulkDismiss({ ids: ['id-1', 'id-2'] });
 * ```
 */
export const suggestionClient = createIPCClient<SuggestionOperations>(
  'suggestion',
  defaultConfig
);

/**
 * AI Hardware Client
 *
 * Provides type-safe access to AI hardware operations.
 * Channel pattern: ai:${methodName}
 *
 * @example
 * ```typescript
 * const profile = await aiClient.getHardwareProfile();
 * const localAI = await aiClient.getLocalAIStatus({ recheck: true });
 * const modelInfo = await aiClient.getLocalModelInfo();
 * ```
 */
export const aiClient = createIPCClient<AIHardwareOperations>(
  'ai',
  defaultConfig
);

/**
 * Version Direct Client
 *
 * Provides direct access to window.kg.version methods.
 * Used for update checking, downloading, and installation.
 */
export const versionDirectClient =
  createDirectIPCClient<VersionDirectOperations>('version', defaultConfig);

/**
 * User Direct Client
 *
 * Provides direct access to window.kg.user methods.
 * Used for user profile, preferences, and onboarding.
 */
export const userDirectClient = createDirectIPCClient<UserDirectOperations>(
  'user',
  defaultConfig
);

/**
 * Activity Direct Client
 *
 * Provides direct access to window.kg.activity methods.
 * Used for background activity tracking and management.
 */
export const activityDirectClient =
  createDirectIPCClient<ActivityDirectOperations>('activity', defaultConfig);

/**
 * Privacy Client
 *
 * Provides type-safe access to privacy operations.
 * Channel pattern: kg:privacy:${methodName}
 */
export const privacyClient = createIPCClient<PrivacyOperations>(
  'kg:privacy',
  defaultConfig
);

/**
 * Entity Sensitivity Client (Story 72.1)
 *
 * kg:sensitivity:* (get / set / getMany) — the "Keep private from AI
 * assistants" flag. Rides the generic `window.kg.invoke` bridge, which the
 * `kg:` allowlist prefix already covers.
 */
export const sensitivityClient = createIPCClient<SensitivityOperations>(
  'kg:sensitivity',
  defaultConfig
);

/**
 * Analytics Client
 *
 * Provides type-safe access to analytics operations.
 * Channel pattern: analytics:${methodName}
 */
export const analyticsClient = createIPCClient<AnalyticsOperations>(
  'analytics',
  defaultConfig
);

/**
 * BulkImport Client
 *
 * Provides type-safe access to bulk import operations.
 * Channel pattern: bulk-import:${methodName}
 */
export const bulkImportClient = createIPCClient<BulkImportOperations>(
  'bulk-import',
  defaultConfig
);

/**
 * Export Client
 *
 * Provides type-safe access to export operations.
 * Channel pattern: export:${methodName}
 */
export const exportClient = createIPCClient<ExportOperations>(
  'export',
  defaultConfig
);

/**
 * Connector Client
 *
 * Provides type-safe access to connector operations.
 * Channel pattern: connector:${methodName}
 */
export const connectorClient = createIPCClient<ConnectorOperations>(
  'connector',
  integrationConfig
);

/**
 * App Client
 *
 * Provides type-safe access to app-level operations.
 * Channel pattern: app:${methodName}
 */
export const appClient = createIPCClient<AppOperations>('app', defaultConfig);

/**
 * Create a custom IPC client with specific configuration
 *
 * Use this when you need a client with different settings
 * (e.g., debug mode, different namespace)
 *
 * @example
 * ```typescript
 * import { createCustomClient } from '@/ipc/clients';
 * import type { ContactOperations } from '@/ipc/operations';
 *
 * // Create a debug-enabled client
 * const debugContactClient = createCustomClient<ContactOperations>('contact', {
 *   debug: true,
 *   transformToSnakeCase: true
 * });
 * ```
 */
export function createCustomClient<TOperations extends object>(
  namespace: string,
  config?: IPCClientConfig
): TOperations {
  return createIPCClient<TOperations>(namespace, {
    ...defaultConfig,
    ...config,
  });
}

/**
 * Create a custom direct API client
 */
export function createCustomDirectClient<TOperations extends object>(
  apiPath: string,
  config?: IPCClientConfig
): TOperations {
  return createDirectIPCClient<TOperations>(apiPath, {
    ...defaultConfig,
    ...config,
  });
}

/**
 * Apple Contacts Sync Client
 *
 * Provides type-safe access to Apple Contacts sync operations.
 * Channel pattern: macContacts:${methodName}
 *
 * @example
 * ```typescript
 * const status = await appleSyncClient.getStatus();
 * const result = await appleSyncClient.import({ direction: 'from_apple', auto_deduplicate: true });
 * const health = await appleSyncClient.getSyncHealth();
 * ```
 */
export const appleSyncClient = createIPCClient<AppleSyncOperations>(
  'macContacts',
  integrationConfig
);

/**
 * Gmail Client (top-level gmail:* channels)
 *
 * Channel pattern: gmail:${methodName}
 */
export const gmailClient = createIPCClient<GmailOperations>(
  'gmail',
  integrationConfig
);

/**
 * Gmail Scan Client (gmail:scan:* channels)
 *
 * Channel pattern: gmail:scan:${methodName}
 *
 * NOTE: The `last-timestamp` channel keeps its kebab-case name — invoke it as
 * `gmailScanClient['last-timestamp']()`.
 */
export const gmailScanClient = createIPCClient<GmailScanOperations>(
  'gmail:scan',
  integrationConfig
);

/**
 * LinkedIn Client
 *
 * Channel pattern: linkedin:${methodName}
 */
export const linkedinClient = createIPCClient<LinkedInOperations>(
  'linkedin',
  integrationConfig
);

/**
 * Outlook contact-sync client (Story 54.2) — `outlook:sync`,
 * `outlook:getSyncStatus`, (Story 54.3) `outlook:getSyncHealth` and
 * `outlook:setAppRegistration`. camelCase params are sent snake_case;
 * snake_case responses arrive camelCase.
 */
export const outlookClient = createIPCClient<OutlookOperations>('outlook', {
  ...integrationConfig,
  transformToSnakeCase: true,
  transformToCamelCase: true,
});

/**
 * kg:subscribe / kg:unsubscribe — UnifiedData change-feed bookkeeping.
 */
export const kgChangeClient = createIPCClient<KgChangeOperations>(
  'kg',
  integrationConfig
);

interface PluginDisconnectOps {
  disconnect: () => Promise<ServiceResult<void>>;
}

/** Plugin-owned `*:disconnect` channels (gmail, linkedin, macContacts, …). */
export function pluginDisconnectClient(
  pluginName: string
): PluginDisconnectOps {
  return createIPCClient<PluginDisconnectOps>(pluginName, integrationConfig);
}

// =============================================================================
// Event Clients (push events from main process)
// =============================================================================

/** Update lifecycle events (top-level channels) */
export const updateEvents = createIPCEventClient<UpdateEvents>();

/** Export progress events (prefix: 'export') */
export const exportEvents = createIPCEventClient<ExportEvents>({
  channelPrefix: 'export',
});

/** App-level events (top-level channels) */
export const appEvents = createIPCEventClient<AppEvents>();

/** LinkedIn events (prefix: 'linkedin') */
export const linkedinEvents = createIPCEventClient<LinkedInEvents>({
  channelPrefix: 'linkedin',
});

/** Company events (prefix: 'company') */
export const companyEvents = createIPCEventClient<CompanyEvents>({
  channelPrefix: 'company',
});

/** AI events (prefix: 'ai') */
export const aiEvents = createIPCEventClient<AIEvents>({
  channelPrefix: 'ai',
});

/**
 * Local AI status events (prefix: 'ai', Story 91.2). camelCase payload, the
 * same shape `aiClient.getLocalAIStatus()` returns. The first status may be
 * broadcast before the window exists and be dropped: consumers read
 * `aiClient.getLocalAIStatus()` on mount and treat this event as changes only.
 */
export const localAIStatusEvents = createIPCEventClient<LocalAIStatusEvents>({
  channelPrefix: 'ai',
  transformToCamelCase: true,
});

/**
 * DataSource scan operations (invoke) for a specific sourceId.
 * Channel pattern: datasource:${sourceId}:${methodName}
 */
export interface DataSourceScanOperations {
  'scan:start': (params?: {
    incremental?: boolean;
    max_emails?: number;
  }) => Promise<ServiceResult<unknown>>;
  'scan:cancel': () => Promise<ServiceResult<void>>;
  'scan:status': () => Promise<ServiceResult<Record<string, unknown>>>;
  refresh: (params?: {
    max_emails?: number;
    force?: boolean;
  }) => Promise<ServiceResult<unknown>>;
  disconnect: () => Promise<ServiceResult<void>>;
}

/**
 * Create a typed datasource client for a specific sourceId.
 * Uses snake_case wire format (transforms disabled) to match backend schemas.
 *
 * @example
 * ```typescript
 * const gmail = createDatasourceClient('gmail');
 * await gmail['scan:start']({ incremental: true });
 * await gmail.disconnect();
 * ```
 */
export function createDatasourceClient(
  sourceId: string
): DataSourceScanOperations {
  return createIPCClient<DataSourceScanOperations>(
    `datasource:${sourceId}`,
    integrationConfig
  );
}

/**
 * Create a datasource scan event client for a specific source.
 * Dynamic prefix: `datasource:${sourceId}`
 *
 * @example
 * ```typescript
 * const gmailEvents = createDatasourceEvents('gmail');
 * gmailEvents.on('scan:progress', (data) => { ... });
 * ```
 */
export function createDatasourceEvents(sourceId: string) {
  return createIPCEventClient<DatasourceScanEvents>({
    channelPrefix: `datasource:${sourceId}`,
  });
}
