/* eslint-disable max-lines -- Window types consolidate all KG API definitions for renderer process; splitting would reduce discoverability */
/**
 * Window type definitions for Knowledge Graph architecture
 * Defines the complete KG API available to the renderer process
 */

// Service result wrapper
interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

// Service readiness status
interface ServiceReadinessStatus {
  ready: boolean;
  coreServicesReady: boolean;
  availableServices: string[];
  unavailableServices: string[];
  totalServices: number;
}

// Entity types
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type EntityType =
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag'
  | 'Email'
  | 'Phone'
  | 'SocialProfile'
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity'
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration'
  | 'VideoConferencePlatform'
  | 'EmailProvider';

// Entity operations
// NOTE: Contact entities are automatically transformed to camelCase format
// (firstName, lastName, jobTitle, etc.) by backend handlers.
// Backend stores data in snake_case, frontend receives camelCase.
/** Result from delete operation with cascade counts */
interface DeleteEntityResult {
  deleted: boolean;
  entityId: string;
  deletedAt: string;
  cascadeCounts: {
    relations: number;
    observations: number;
  };
  restoreToken?: string;
}

interface EntityOperations {
  create: (params: { type: string; data: any }) => Promise<ServiceResult>;
  get: (params: { id: string }) => Promise<ServiceResult>;
  update: (params: { id: string; updates: any }) => Promise<ServiceResult>;
  delete: (params: {
    id: string;
  }) => Promise<ServiceResult<DeleteEntityResult>>;
  getCascadeImpact: (params: {
    id: string;
  }) => Promise<
    ServiceResult<{ relationCount: number; observationCount: number }>
  >;
  restore: (params: {
    id: string;
    deletedAt: string;
  }) => Promise<ServiceResult<boolean>>;
  search: (params: { query: any }) => Promise<ServiceResult>;
  getByType: (params: {
    type: string;
    filters?: any;
    sort?: any;
    limit?: number;
    offset?: number;
    lightweight?: boolean;
  }) => Promise<ServiceResult>;
  query: (params: {
    type?: string;
    filters?: any;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult>;
  navigation: (params: { currentId: string; type?: string }) => Promise<
    ServiceResult<{
      previousId?: string;
      nextId?: string;
      currentPosition?: number;
      totalItems?: number;
    }>
  >;
  getBatch: (params: { ids: string[] }) => Promise<ServiceResult<any[]>>;
}

// Relationship operations
interface RelationOperations {
  create: (params: {
    from: string;
    to: string;
    type: string;
    properties?: any;
  }) => Promise<ServiceResult>;
  get: (id: string) => Promise<ServiceResult>;
  delete: (id: string) => Promise<ServiceResult>;
  findRelations: (params: {
    fromEntityId: string;
    relationType: string;
  }) => Promise<ServiceResult>;
  traverse: (entityId: string, options?: any) => Promise<ServiceResult>;
  network: (entityId: string, degrees?: number) => Promise<ServiceResult>;
  query: (params: {
    from_entity_id?: string | string[];
    to_entity_id?: string | string[];
    relation_type?: string;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult>;
  getBatch: (params: {
    entity_ids: string[];
    relation_types?: string[];
  }) => Promise<ServiceResult>;
}

// Company Dashboard types
interface CompanyDashboardOptions {
  search?: string;
  industry?: string;
  limit?: number;
  offset?: number;
  orderBy?: 'name' | 'contact_count' | 'created_at';
  orderDirection?: 'ASC' | 'DESC';
}

interface CompanyDashboardItem {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contact_count: number;
  created_at: string;
  updated_at: string;
}

// Semantic search options for IPC calls
// Uses snake_case to match backend schema (searchSemanticSchema)
interface SemanticSearchIPCOptions {
  entity_types?: string[];
  limit?: number;
  threshold?: number;
  use_embeddings?: boolean;
  include_relations?: boolean;
}

// Story 3-5: Path finding result type
interface PathFindingResult {
  path: string[];
  relations: Array<{
    id: string;
    from_entity_id: string;
    to_entity_id: string;
    relation_type: string;
    properties?: Record<string, any>;
  }>;
  found: boolean;
}

// Story 3-7: Find all paths result type
interface FindAllPathsResult {
  paths: Array<{
    path: string[];
    relations: Array<{
      id: string;
      from_entity_id: string;
      to_entity_id: string;
      relation_type: string;
      properties?: Record<string, any>;
    }>;
  }>;
  found: boolean;
  totalPathsFound: number;
}

// Story 3-6: Connection degree statistics
interface ConnectionDegreeStats {
  degree1: number;
  degree2: number;
  degree3: number;
}

// Story 3-6: Degree connection with via intermediary info
interface DegreeConnection {
  entity: {
    id: string;
    entity_type: string;
    properties: Record<string, any>;
  };
  degree: 1 | 2 | 3;
  viaEntities: Array<{
    id: string;
    entity_type: string;
    properties: Record<string, any>;
  }>;
  viaRelations: string[];
}

// Story 3-6: Paginated degree connection result
interface DegreeConnectionResult {
  connections: DegreeConnection[];
  total: number;
  hasMore: boolean;
}

// Search operations
interface SearchOperations {
  semantic: (
    query: string,
    options?: SemanticSearchIPCOptions
  ) => Promise<ServiceResult>;
  byEmail: (email: string) => Promise<ServiceResult>;
  byPhone: (phone: string) => Promise<ServiceResult>;
  duplicates: (entityId: string) => Promise<ServiceResult>;
  fullText: (query: string, entityTypes?: string[]) => Promise<ServiceResult>;
  companyDashboard: (
    params?: CompanyDashboardOptions
  ) => Promise<ServiceResult<CompanyDashboardItem[]>>;
  // Story 3-5: Find path between two entities in Knowledge Graph
  findPath: (
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number
  ) => Promise<ServiceResult<PathFindingResult>>;
  // Story 3-7: Find all paths between two entities (alternate paths)
  findAllPaths: (
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number,
    maxPaths?: number
  ) => Promise<ServiceResult<FindAllPathsResult>>;
  // Story 3-6: Get connection degree counts (1st, 2nd, 3rd degree)
  getConnectionDegrees: (
    entityId: string
  ) => Promise<ServiceResult<ConnectionDegreeStats>>;
  // Story 3-6: Get connections at specific degree with via info
  getConnectionsByDegree: (
    entityId: string,
    degree: 2 | 3,
    options?: { limit?: number; offset?: number }
  ) => Promise<ServiceResult<DegreeConnectionResult>>;
}

// Employment operations
interface EmploymentOperations {
  getHistory: (params: { contactId: string }) => Promise<ServiceResult>;
  getCurrent: (params: { contactId: string }) => Promise<ServiceResult>;
  getPast: (params: { contactId: string }) => Promise<ServiceResult>;
  getCompanyEmployees: (params: {
    companyId: string;
    currentOnly?: boolean;
  }) => Promise<ServiceResult>;
  create: (params: any) => Promise<ServiceResult>;
  update: (params: {
    id: string;
    data: any;
    userId?: string;
  }) => Promise<ServiceResult>;
  end: (params: { id: string; endDate: string }) => Promise<ServiceResult>;
  setAsCurrent: (params: { id: string }) => Promise<ServiceResult>;
  delete: (params: { id: string }) => Promise<ServiceResult>;
  getStats: (params: { contactId: string }) => Promise<ServiceResult>;
  searchByJobTitle: (params: {
    query: string;
    limit?: number;
  }) => Promise<ServiceResult>;
}

// Interaction operations
interface InteractionOperations {
  getContactHistory: (params: {
    contactId: string;
    limit?: number;
  }) => Promise<ServiceResult>;
  getCompanyHistory: (params: {
    companyId: string;
    limit?: number;
  }) => Promise<ServiceResult>;
  getRecent: (params?: { limit?: number }) => Promise<ServiceResult>;
  findByContact: (params: {
    contactId: string;
    options?: any;
  }) => Promise<ServiceResult>;
  findByCompany: (params: {
    companyId: string;
    options?: any;
  }) => Promise<ServiceResult>;
  findByType: (params: {
    type: string;
    options?: any;
  }) => Promise<ServiceResult>;
  findUpcoming: (params?: {
    limit?: number;
    contactId?: string;
    companyId?: string;
  }) => Promise<ServiceResult>;
  findByDateRange: (params: {
    dateFrom: string;
    dateTo: string;
    options?: any;
  }) => Promise<ServiceResult>;
  searchByContent: (params: {
    query: string;
    options?: any;
  }) => Promise<ServiceResult>;
  create: (params: any) => Promise<ServiceResult>;
  update: (params: {
    id: string;
    data: any;
    userId?: string;
  }) => Promise<ServiceResult>;
  delete: (params: { id: string }) => Promise<ServiceResult>;
  addParticipant: (params: {
    interactionId: string;
    participantId: string;
  }) => Promise<ServiceResult>;
  removeParticipant: (params: {
    interactionId: string;
    participantId: string;
  }) => Promise<ServiceResult>;
  getContactStats: (params: { contactId: string }) => Promise<ServiceResult>;
  getCompanyStats: (params: { companyId: string }) => Promise<ServiceResult>;
}

// Workflow operations
interface WorkflowOperations {
  createContact: (params: { data: any }) => Promise<ServiceResult>;
  updateContact: (params: {
    contactId: string;
    contact_data?: Record<string, any>;
    add_emails?: Array<{
      address: string;
      type?: string;
      is_primary?: boolean;
    }>;
    remove_emails?: string[];
    update_emails?: Array<{ id: string; is_primary?: boolean; type?: string }>;
    add_phones?: Array<{ number: string; type?: string; is_primary?: boolean }>;
    remove_phones?: string[];
    update_phones?: Array<{ id: string; is_primary?: boolean; type?: string }>;
    user_id?: string;
  }) => Promise<ServiceResult>;
  mergeEntities: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
  }) => Promise<ServiceResult>;
  importData: (params: { data: any; format: string }) => Promise<ServiceResult>;
  deduplicateAll: () => Promise<ServiceResult>;
}

// Extraction queue status
interface ExtractionQueueStatus {
  pending: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  maxSize: number;
}

// Extracted entity from AI
interface ExtractedEntity {
  type: string;
  name: string;
  properties: Record<string, string | undefined>;
  confidence: number;
  source_text: string;
}

// Embedding queue status
interface EmbeddingQueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  batchSize: number;
}

// Embedding result from AI
interface EmbeddingResult {
  entityId: string;
  status: 'complete' | 'failed';
  errorMessage?: string;
}

// AI Provider status
interface AIProviderDetails {
  name: string;
  available: boolean;
  active?: boolean;
  embeddingModel?: string;
  textModel?: string;
  chatModel?: string;
  embeddingDimensions?: number;
}

interface AIStatus {
  available: boolean;
  provider: string | null;
  degradedFeatures: string[];
  lastCheckedAt: string | null;
  providerDetails: Record<string, AIProviderDetails>;
}

// Intelligence operations
interface IntelligenceOperations {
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
}

// Settings operations
interface SettingsOperations {
  get: (key?: string) => Promise<ServiceResult>;
  set: (key: string, value: any) => Promise<ServiceResult>;
  getAll: () => Promise<ServiceResult>;
  update: (settings: any) => Promise<ServiceResult>;
}

// User operations
interface UserOperations {
  getCurrent: () => Promise<ServiceResult>;
  update: (data: any) => Promise<ServiceResult>;
  getPreferences: () => Promise<ServiceResult>;
  setPreference: (key: string, value: any) => Promise<ServiceResult>;
  getOnboarding: () => Promise<
    ServiceResult<{ completed: boolean; step: number }>
  >;
  updateOnboarding: (
    step: number,
    completed: boolean
  ) => Promise<ServiceResult<{ completed: boolean; step: number }>>;
}

// Bulk operation result types
interface BulkOperationItemResult {
  id: string;
  success: boolean;
  error?: string;
}

interface BulkOperationResult {
  total: number;
  successful: number;
  failed: number;
  results: BulkOperationItemResult[];
}

interface BulkDeleteResult extends BulkOperationResult {
  snapshots?: Array<{ id: string; data: any }>;
}

interface BulkExportResult {
  exportedCount: number;
  requestedCount: number;
  format: 'csv' | 'json' | 'vcard';
  headers?: string[];
  rows?: string[][];
  content?: string;
  contacts?: any[];
}

// Contact operations (detail, tags, employment, and bulk actions)
interface ContactOperations {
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
interface NavigationEntry {
  entityId: string;
  entityType: string;
  entityName: string;
  lastVisited: string;
  visitCount: number;
}

interface NavigationOperations {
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
interface SavedPathSummaryResult {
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
interface SavedPathDetailResult {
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

interface PathValidationResult {
  isValid: boolean;
  brokenEntityIds?: string[];
}

interface BookmarkOperations {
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
interface _DataSourceOperations {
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
interface GmailScanProgress {
  status: 'idle' | 'scanning' | 'completed' | 'cancelled' | 'error';
  totalEmails: number;
  scannedEmails: number;
  discoveredContacts: number;
  discoveredCompanies?: number;
  duplicatesSkipped: number;
  startedAt: string;
  estimatedRemainingSeconds?: number;
  errorMessage?: string;
  scanRatePerMinute?: number;
  /** Story 5.6: Rate limit status */
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
  /** Story 5.12: Count of senders dropped by inline classifier (noise filter) */
  noiseFiltered?: number;
}

interface GmailScanOperations {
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
interface ActivityProgressEvent {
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
}

// Mac Contacts Change Detection operations (Epic 9)
interface MacContactsOperations {
  detectChanges: () => Promise<ServiceResult>;
  getDetectedChanges: () => Promise<ServiceResult>;
  acceptChange: (params: { changeId: string }) => Promise<ServiceResult>;
  ignoreChange: (params: { changeId: string }) => Promise<ServiceResult>;
  acceptAllChanges: (params: { contactId: string }) => Promise<ServiceResult>;
  getChangeStats: () => Promise<ServiceResult>;
}

// Activity operations (Stories 15.1, 15.3)
interface ActivitySummary {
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

interface ActivityOperations {
  getActive: () => Promise<ServiceResult<ActivitySummary[]>>;
  getRecent: (params?: {
    limit?: number;
  }) => Promise<ServiceResult<ActivitySummary[]>>;
  cancel: (params: {
    activityId: string;
  }) => Promise<ServiceResult<{ cancelled: boolean }>>;
  retry: (params: {
    activityId: string;
  }) => Promise<ServiceResult<ActivitySummary>>;
  onProgress: (
    callback: (event: ActivityProgressEvent) => void
  ) => UnsubscribeFunction;
}

// System operations
// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface SystemOperations {
  getAppInfo: () => Promise<any>;
  openExternal: (url: string) => Promise<boolean>;
}

// Event unsubscribe function
type UnsubscribeFunction = () => void;

// Chat extraction result (Story 38-1)
interface ChatExtractionFields {
  firstName?: string;
  lastName?: string;
  title?: string;
  company?: string;
  email?: string;
  phone?: string;
}

interface ChatExtractionResultData {
  action: 'create' | 'link' | 'clarify';
  fields: ChatExtractionFields;
  existingEntityId?: string;
  suggestionId?: string;
  clarificationPrompt?: string;
}

// Batch confirm result (Story 38-2)
interface BatchConfirmItemResult {
  suggestionId: string;
  action: string;
  success: boolean;
  error?: string;
  entityId?: string;
}

interface BatchConfirmResultData {
  items: BatchConfirmItemResult[];
  notePath?: string;
  tagsApplied: number;
}

// Tag proposal for batch preview (Story 38-2)
interface TagProposalData {
  name: string;
  action: 'apply-existing' | 'create-new';
  existingEntityId?: string;
}

// Batch extraction result (Story 38-2)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface BatchExtractionResultData {
  contacts: ChatExtractionResultData[];
  tags: TagProposalData[];
  eventTitle?: string;
  eventDate: string;
}

// Enrichment types (Story 38-3)
interface EnrichmentFieldUpdate {
  field: string;
  currentValue?: string;
  proposedValue: string;
}

interface EnrichmentRelationProposal {
  relationType: string;
  targetEntityType: string;
  targetEntityName: string;
  targetEntityId?: string;
  action: 'create-relation' | 'update-relation';
}

interface EnrichmentResultData {
  enrichmentId: string;
  targetEntityId: string;
  targetEntityName?: string;
  updates: EnrichmentFieldUpdate[];
  relations: EnrichmentRelationProposal[];
}

// Chat session types (Story 38-3)
//
// Note: wire is snake_case. chatClient does NOT route through
// createIPCClient's camelCase transformer, so the renderer reads
// these keys verbatim. Matches backend ChatMessageData in
// src/services/kg/chat/ChatSessionService.ts.
interface ChatSessionMessage {
  id: string;
  type: string;
  content: string;
  created_at: string;
  confirmed_entity_ids?: string[];
}

interface ChatSessionOperations {
  saveMessage: (params: {
    session_id: string;
    message: {
      id: string;
      type:
        | 'user'
        | 'assistant'
        | 'preview-card'
        | 'batch-preview-card'
        | 'enrichment-preview-card';
      content: string;
      created_at?: string;
      // P-21: entity ids referenced by the message (preview/batch/
      // enrichment). Persisted so session restore can rebuild pronoun
      // resolution context.
      confirmed_entity_ids?: string[];
    };
  }) => Promise<ServiceResult>;
  loadHistory: (params: {
    session_id: string;
  }) => Promise<ServiceResult<ChatSessionMessage[]>>;
  // P-35: most recent session id for the current user, or null for
  // first-run installs.
  latest: () => Promise<ServiceResult<{ session_id: string | null }>>;
}

// NL query result types (Story 38-4)
interface NLQueryResultItemData {
  entityId: string;
  name: string;
  entityType: 'Contact' | 'Company' | 'Note' | 'Tag';
  properties: Record<string, unknown>;
  score?: number;
}

interface NLQueryResultData {
  results: NLQueryResultItemData[];
  queryPlan: Record<string, unknown>;
  total: number;
}

// Chat operations (Story 38-1, Story 38-2, Story 38-3, Story 38-4)
interface ChatOperations {
  extract: (params: {
    message: string;
  }) => Promise<ServiceResult<ChatExtractionResultData>>;
  query: (params: {
    message: string;
    session_id?: string;
  }) => Promise<ServiceResult<NLQueryResultData>>;
  confirmSuggestion: (params: {
    suggestion_id: string;
    action: 'confirm' | 'dismiss';
  }) => Promise<ServiceResult>;
  confirmBatch: (params: {
    items: Array<{
      suggestion_id: string;
      action: 'confirm' | 'dismiss';
    }>;
    tags?: Array<{
      name: string;
      action: 'apply-existing' | 'create-new' | 'dismiss';
      existing_entity_id?: string;
    }>;
    create_event_note?: boolean;
    event_title?: string;
    event_date?: string;
    contacts?: Array<{ name: string; entity_id: string }>;
  }) => Promise<ServiceResult<BatchConfirmResultData>>;
  enrich: (params: {
    message: string;
    target_entity_id: string;
    session_id: string;
  }) => Promise<ServiceResult<EnrichmentResultData>>;
  confirmEnrichment: (params: {
    enrichment_id: string;
    target_entity_id: string;
    action: 'confirm' | 'dismiss';
    session_id?: string;
  }) => Promise<ServiceResult>;
  session: ChatSessionOperations;
}

// Main KG API
interface KGApi {
  // System operations
  isServicesReady: () => Promise<ServiceResult<ServiceReadinessStatus>>;
  system: (action: string, data?: any) => Promise<ServiceResult>;

  // Generic invoke (handles all legacy API calls)
  invoke: (channel: string, params?: any) => Promise<any>;
  query: (operation: string, params?: any) => Promise<any>;

  // Entity operations
  entity: EntityOperations;

  // Relationship operations
  relation: RelationOperations;

  // Search operations
  search: SearchOperations;

  // Employment operations
  employment: EmploymentOperations;

  // Interaction operations
  interaction: InteractionOperations;

  // Workflow operations
  workflow: WorkflowOperations;

  // Intelligence operations
  intelligence: IntelligenceOperations;

  // Settings operations
  settings: SettingsOperations;

  // User operations
  user: UserOperations;

  // Contact operations (bulk actions)
  contact: ContactOperations;

  // Navigation tracking operations (Story 3.8)
  navigation: NavigationOperations;

  // Path Bookmark operations (Story 3.9)
  bookmark: BookmarkOperations;

  // Gmail scan operations (Story 5.2)
  gmailScan: GmailScanOperations;

  // Mac Contacts Change Detection (Epic 9)
  macContacts: MacContactsOperations;

  // Activity operations (Story 15.1)
  activity: ActivityOperations;

  // Chat extraction operations (Story 38-1)
  chat: ChatOperations;

  // Event subscription
  on: (channel: string, callback: (arg?: any) => void) => UnsubscribeFunction;
  off: (channel: string, callback?: (arg?: any) => void) => void;
  removeAllListeners: (channel?: string) => void;

  // Legacy API methods (forwarded via invoke)
  publicLinkedIn?: {
    searchLinkedInProfile: (query: string) => Promise<any>;
    enhanceContact: (contactData: any) => Promise<any>;
  };
  gmail?: {
    getSuggestions: (contactId: string) => Promise<any>;
  };
  'gmail:submitFeedback': (...args: any[]) => Promise<any>;

  searchEntities?: (...args: any[]) => Promise<any>;
  getEntityStats?: (...args: any[]) => Promise<any>;
  saveSettings: (...args: any[]) => Promise<any>;
  version: {
    getInfo: () => Promise<any>;
    check: () => Promise<any>;
    download: () => Promise<any>;
    install: () => Promise<any>;
    openReleases: () => Promise<any>;
  };
  duplicate: Record<string, (...args: any[]) => Promise<any>>;
  merge: Record<string, (...args: any[]) => Promise<any>>;
  provenance: {
    getByEntity: (entityId: string) => Promise<any>;
  };
  'enrichment:get-history'?: (...args: any[]) => Promise<any>;
}

// Electron API for connector operations
interface ElectronConnectorAPI {
  invoke: (channel: string, params?: any) => Promise<any>;
}

// Declare window interface - Pure KG-first
declare global {
  interface Window {
    kg: KGApi;
    electron: ElectronConnectorAPI;
  }

  // Sonar prefers `globalThis` over `window` for the renderer-side
  // KG API references. Declaring `var kg: KGApi` at the global scope
  // is the canonical way to make `globalThis.kg` typed (otherwise TS
  // emits TS7017 "no index signature on typeof globalThis").
  var kg: KGApi;
  var electron: ElectronConnectorAPI;
}

export {};
