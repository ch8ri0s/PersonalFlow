/**
 * Knowledge Graph API — per-domain operation types (renderer process)
 *
 * Split out of window.d.ts: intelligence, settings, user, bulk/contact,
 * navigation, bookmarks, data sources, Gmail scan, Mac Contacts and activity.
 * Module-scoped types consumed only through `window.kg` / `globalThis.kg`;
 * window.d.ts imports them for its `KGApi` surface.
 */

import type { ServiceResult, UnsubscribeFunction } from './kg-api-core';
import type {
  CareerBackfillResult,
  GapType,
} from '../ipc/operations/intelligenceOperations';
import type { OnboardingStatusResult } from '../ipc/operations/miscOperations';

// Extraction queue status
export interface ExtractionQueueStatus {
  pending: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  maxSize: number;
}

// Extracted entity from AI
export interface ExtractedEntity {
  type: string;
  name: string;
  properties: Record<string, string | undefined>;
  confidence: number;
  source_text: string;
}

// Embedding queue status
export interface EmbeddingQueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  batchSize: number;
}

// Embedding result from AI
export interface EmbeddingResult {
  entityId: string;
  status: 'complete' | 'failed';
  errorMessage?: string;
}

// AI Provider status
export interface AIProviderDetails {
  name: string;
  available: boolean;
  active?: boolean;
  embeddingModel?: string;
  textModel?: string;
  chatModel?: string;
  embeddingDimensions?: number;
}

export interface AIStatus {
  available: boolean;
  provider: string | null;
  degradedFeatures: string[];
  lastCheckedAt: string | null;
  providerDetails: Record<string, AIProviderDetails>;
  /** Per-capability serveability (additive, Story 51.2). Optional so older payloads keep validating. */
  capabilities?: { chat: boolean; generate: boolean; embed: boolean };
}

// Intelligence operations
export interface IntelligenceOperations {
  generateText: (prompt: string, options?: any) => Promise<ServiceResult>;
  enrichEntity: (entityId: string, options?: any) => Promise<ServiceResult>;
  extractEntities: (text: string, options?: any) => Promise<ServiceResult>;
  generateEmbedding: (text: string) => Promise<ServiceResult>;

  // Extraction queue operations
  extractionQueueStatus: () => Promise<ServiceResult<ExtractionQueueStatus>>;
  extractionEnqueue: (params: {
    text: string;
    entity_types?: string[];
    context?: string;
    priority?: number;
  }) => Promise<ServiceResult<string>>;
  extractionCancel: (params: {
    request_id: string;
  }) => Promise<ServiceResult<boolean>>;
  extractionResult: (params: {
    request_id: string;
  }) => Promise<ServiceResult<ExtractedEntity[]>>;

  // Embedding queue operations
  embeddingQueueStatus: () => Promise<ServiceResult<EmbeddingQueueStatus>>;
  embeddingEnqueue: (params: {
    entity_id: string;
    priority?: number;
  }) => Promise<ServiceResult<string>>;
  embeddingCancel: (params: {
    request_id: string;
  }) => Promise<ServiceResult<boolean>>;
  embeddingResult: (params: {
    request_id: string;
  }) => Promise<ServiceResult<EmbeddingResult>>;
  embeddingCoverage: (params?: {
    entity_types?: string[];
  }) => Promise<ServiceResult>;
  embeddingBackfill: (params?: {
    entity_types?: string[];
    batch_size?: number;
    max_total?: number;
    priority?: number;
  }) => Promise<ServiceResult>;

  // AI provider status
  getAIStatus: () => Promise<ServiceResult<AIStatus>>;

  // Natural language KG query (Story 29.3)
  nlQuery: (query: string) => Promise<ServiceResult>;

  // Story 49.3 — per-contact gap analysis (snake_case GapSignal[] payload;
  // renderer code goes through intelligenceDirectClient for camelCase).
  gapAnalysis: (params: {
    entity_id: string;
    include_dismissed?: boolean;
  }) => Promise<ServiceResult>;

  // Story 49.5 — one page of the "What to Fix" list (snake_case payload;
  // renderer code goes through intelligenceDirectClient).
  gapReview: (params: {
    page?: number;
    page_size?: number;
    focus_entity_ids?: string[];
  }) => Promise<ServiceResult>;

  // Story 49.4 — dismiss / snooze / clear one gap (snake_case payload;
  // renderer code goes through intelligenceDirectClient).
  gapDisposition: (params: {
    entity_id: string;
    gap_type: GapType;
    action: 'dismiss' | 'snooze' | 'clear';
    snooze_days?: number;
    reason?: string;
  }) => Promise<ServiceResult>;

  // Story 56.3 — persist a rich-profile's experiences[] as dated works_at history.
  backfillCareerHistory: (params: {
    contact_id: string;
    experiences: Array<{
      company: string;
      title?: string;
      start_date?: string;
      end_date?: string;
      is_current?: boolean;
      location?: string;
    }>;
    source?: string;
    confidence?: number;
  }) => Promise<ServiceResult<CareerBackfillResult>>;
}

// Settings operations
export interface SettingsOperations {
  get: (key?: string) => Promise<ServiceResult>;
  set: (key: string, value: any) => Promise<ServiceResult>;
  getAll: () => Promise<ServiceResult>;
  update: (settings: any) => Promise<ServiceResult>;
}

// User operations
export interface UserOperations {
  getCurrent: () => Promise<ServiceResult>;
  update: (data: any) => Promise<ServiceResult>;
  getPreferences: () => Promise<ServiceResult>;
  setPreference: (key: string, value: any) => Promise<ServiceResult>;
  getOnboarding: () => Promise<ServiceResult<OnboardingStatusResult>>;
  updateOnboarding: (
    step: number,
    completed: boolean
  ) => Promise<ServiceResult<OnboardingStatusResult>>;
}

// Bulk operation result types
export interface BulkOperationItemResult {
  id: string;
  success: boolean;
  error?: string;
}

export interface BulkOperationResult {
  total: number;
  successful: number;
  failed: number;
  results: BulkOperationItemResult[];
}

export interface BulkDeleteResult extends BulkOperationResult {
  snapshots?: Array<{ id: string; data: any }>;
}

export interface BulkExportResult {
  exportedCount: number;
  requestedCount: number;
  format: 'csv' | 'json' | 'vcard';
  headers?: string[];
  rows?: string[][];
  content?: string;
  contacts?: any[];
}

// Contact operations (detail, tags, employment, and bulk actions)
export interface ContactOperations {
  // Contact detail
  getDetail: (params: {
    id: string;
    includeEmployment?: boolean;
    includeNotes?: boolean;
    includeLastInteraction?: boolean; // Story 3-4
  }) => Promise<ServiceResult>;

  // Tag operations
  updateTags: (params: {
    contactId: string;
    tags: string[];
    operation: 'add' | 'remove' | 'set';
  }) => Promise<ServiceResult>;
  getAvailableTags: (params?: {
    search?: string;
    limit?: number;
  }) => Promise<ServiceResult>;

  // Employment operations
  updateEmployment: (params: {
    contactId: string;
    relationId: string;
    jobTitle?: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
  }) => Promise<ServiceResult>;

  // Story 3-4, Task 4: Batch fetch last interactions for contact list
  batchLastInteractions: (params: { contactIds: string[] }) => Promise<
    ServiceResult<
      Record<
        string,
        {
          date: string | null;
          type: 'Note' | 'Meeting' | 'Call' | null;
          summary?: string;
        }
      >
    >
  >;

  // Change company — closes previous employment
  changeCompany: (params: {
    contactId: string;
    companyId?: string;
    companyName?: string;
    jobTitle?: string;
  }) => Promise<ServiceResult<{ relationId: string; companyId: string }>>;

  // Bulk operations
  bulkDelete: (params: {
    contactIds: string[];
  }) => Promise<ServiceResult<BulkDeleteResult>>;
  bulkUpdateTags: (params: {
    contactIds: string[];
    tags: string[];
    operation: 'add' | 'remove' | 'set';
  }) => Promise<ServiceResult<BulkOperationResult>>;
  bulkExport: (params: {
    contactIds: string[];
    format?: 'csv' | 'json' | 'vcard';
  }) => Promise<ServiceResult<BulkExportResult>>;
  bulkRestore: (params: {
    snapshots: Array<{ id: string; data: any }>;
  }) => Promise<ServiceResult<BulkOperationResult>>;
}

// Navigation tracking operations (Story 3.8)
export interface NavigationEntry {
  entityId: string;
  entityType: string;
  entityName: string;
  lastVisited: string;
  visitCount: number;
}

export interface NavigationOperations {
  trackVisit: (params: {
    entityId: string;
    entityType: 'Contact' | 'Company';
    entityName?: string;
  }) => Promise<ServiceResult<void>>;
  getRecent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => Promise<ServiceResult<NavigationEntry[]>>;
  getFrequent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => Promise<ServiceResult<NavigationEntry[]>>;
  clearHistory: () => Promise<ServiceResult<void>>;
  removeEntry: (params: { entityId: string }) => Promise<ServiceResult<void>>;
}

// Path Bookmark operations (Story 3.9)
// Saved path summary for list display (matches SavedPathSummary from domain types)
export interface SavedPathSummaryResult {
  id: string;
  name?: string;
  pathLength: number;
  startEntityName: string;
  startEntityType: string;
  endEntityName: string;
  endEntityType: string;
  savedAt: string;
  isValid: boolean;
}

// Full saved path detail (matches SavedPath from domain types)
export interface SavedPathDetailResult {
  id: string;
  name?: string;
  path: string[];
  pathLength: number;
  startEntity: {
    id: string;
    type: string;
    name: string;
  };
  endEntity: {
    id: string;
    type: string;
    name: string;
  };
  savedAt: string;
  notes?: string;
  isValid: boolean;
  brokenEntityIds?: string[];
}

export interface PathValidationResult {
  isValid: boolean;
  brokenEntityIds?: string[];
}

export interface BookmarkOperations {
  savePath: (params: {
    path: string[];
    name?: string;
    notes?: string;
  }) => Promise<ServiceResult<SavedPathDetailResult>>;
  getPaths: () => Promise<ServiceResult<SavedPathSummaryResult[]>>;
  getPath: (params: {
    pathId: string;
  }) => Promise<ServiceResult<SavedPathDetailResult>>;
  deletePath: (params: { pathId: string }) => Promise<ServiceResult<void>>;
  validatePath: (params: {
    pathId: string;
  }) => Promise<ServiceResult<PathValidationResult>>;
  updatePath: (params: {
    pathId: string;
    name?: string;
    notes?: string;
  }) => Promise<ServiceResult<SavedPathDetailResult>>;
}

// Generic Data Source operations (Story 5.10)
// Uses dynamic IPC channel construction — no preload bridge changes needed for new sources
export interface _DataSourceOperations {
  scan: {
    start: (params?: {
      incremental?: boolean;
      max_emails?: number;
    }) => Promise<ServiceResult<void>>;
    cancel: () => Promise<ServiceResult<void>>;
    progress: () => Promise<ServiceResult>;
    status: () => Promise<ServiceResult>;
  };
  refresh: (params?: {
    max_emails?: number;
    force?: boolean;
  }) => Promise<ServiceResult<void>>;
  disconnect: () => Promise<
    ServiceResult<{
      disconnected: boolean;
      source_id: string;
      suggestions_cleared: number;
    }>
  >;
}

// Gmail scan types (Story 5.2, enhanced Story 5.6, extended Story 5.12)
export interface GmailScanProgress {
  status: 'idle' | 'scanning' | 'completed' | 'cancelled' | 'error';
  totalEmails: number;
  scannedEmails: number;
  discoveredContacts: number;
  discoveredCompanies?: number;
  duplicatesSkipped: number;
  startedAt: string;
  estimatedRemainingSeconds?: number;
  errorMessage?: string;
  /** DW-202: consent refusal code (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`) when consent stopped the scan. */
  errorCode?: string;
  scanRatePerMinute?: number;
  /** Story 5.6: Rate limit status */
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
  /** Story 5.12: Count of senders dropped by inline classifier (noise filter) */
  noiseFiltered?: number;
}

export interface GmailScanOperations {
  start: (params?: {
    incremental?: boolean;
    max_emails?: number; // snake_case matches backend IPC schema
    /** Story 5.12: ISO datetime — only scan messages after this point */
    since?: string;
    /** Story 5.12: Stop scanning once this many unique senders have been discovered */
    max_unique_senders?: number;
  }) => Promise<ServiceResult<void>>;
  getProgress: () => Promise<ServiceResult<GmailScanProgress>>;
  cancel: () => Promise<ServiceResult<void>>;
  getStatus: () => Promise<ServiceResult<GmailScanProgress>>;
  createSuggestions: () => Promise<
    ServiceResult<{ total_discovered: number; suggestions_created: number }> // snake_case: raw IPC response
  >;
  getContactSuggestions: (params?: {
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<any[]>>;
  rejectSuggestion: (params: {
    suggestionId: string;
    reason?: string;
  }) => Promise<ServiceResult<{ rejected: boolean }>>;
  onProgress: (
    callback: (progress: GmailScanProgress) => void
  ) => UnsubscribeFunction;
}

// Activity progress event (Stories 15.1, 15.3)
export interface ActivityProgressEvent {
  activityId: string;
  workflowType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  title: string;
  notificationTier: 'silent' | 'toast' | 'persistent';
  currentStage: string | null;
  totalStages: number;
  completedStages: number;
  progressPercent: number;
  itemsTotal: number;
  itemsProcessed: number;
  estimatedRemainingSeconds: number | null;
  errorMessage: string | null;
  /** DW-280 — machine failure code (e.g. `CONSENT_REQUIRED`), when one exists. */
  errorCode?: string | null;
}

// Activity operations (Stories 15.1, 15.3)
export interface ActivitySummary {
  id: string;
  workflowType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  title: string;
  notificationTier: 'silent' | 'toast' | 'persistent';
  currentStage: string | null;
  totalStages: number;
  completedStages: number;
  progressPercent: number;
  itemsTotal: number;
  itemsProcessed: number;
  startedAt: string | null;
  completedAt: string | null;
  estimatedRemainingSeconds: number | null;
  errorMessage: string | null;
  retryCount: number;
  context: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityOperations {
  getActive: () => Promise<ServiceResult<ActivitySummary[]>>;
  getRecent: (params?: {
    limit?: number;
  }) => Promise<ServiceResult<ActivitySummary[]>>;
  // Raw preload shape: activityDirectClient snake-cases `activityId` on the way in.
  cancel: (params: {
    activity_id: string;
  }) => Promise<ServiceResult<{ cancelled: boolean }>>;
  retry: (params: {
    activity_id: string;
  }) => Promise<ServiceResult<ActivitySummary>>;
  onProgress: (
    callback: (event: ActivityProgressEvent) => void
  ) => UnsubscribeFunction;
}

// System operations
export interface SystemOperations {
  getAppInfo: () => Promise<any>;
  openExternal: (url: string) => Promise<boolean>;
}
