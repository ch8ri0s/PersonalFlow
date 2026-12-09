/**
 * Knowledge Graph API — core & foundational types (renderer process)
 *
 * Split out of window.d.ts to keep each ambient declaration file under the
 * max-lines budget. These remain module-scoped types (the file is a module
 * via the trailing `export {}` style re-export); window.d.ts imports them and
 * wires the only truly global surface (`Window`/`globalThis`) in its
 * `declare global` block. No consumer imports these names directly — they are
 * consumed solely through `window.kg` / `globalThis.kg`.
 */

// Service result wrapper
export interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

// Service readiness status
export interface ServiceReadinessStatus {
  ready: boolean;
  coreServicesReady: boolean;
  availableServices: string[];
  unavailableServices: string[];
  totalServices: number;
}

/** snake_case: preload passes the `kg:system:storageStats` result through untransformed (mirrors `StorageStats`). */
export interface StorageStatsResult {
  total_db_bytes: number;
  observations_bytes: number;
  observations_ratio: number;
  observations_row_count: number;
  /** Present iff observations_ratio > 0.1 (NFR3). */
  warning?: 'NFR3_BREACH';
  message?: string;
}

// Entity types
export type EntityType =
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

// Event unsubscribe function
export type UnsubscribeFunction = () => void;

// Entity operations
// NOTE: Contact entities are automatically transformed to camelCase format
// (firstName, lastName, jobTitle, etc.) by backend handlers.
// Backend stores data in snake_case, frontend receives camelCase.
/** Result from delete operation with cascade counts */
export interface DeleteEntityResult {
  deleted: boolean;
  entityId: string;
  deletedAt: string;
  cascadeCounts: {
    relations: number;
    observations: number;
  };
  restoreToken?: string;
}

export interface EntityOperations {
  create: (params: { type: string; data: any }) => Promise<ServiceResult>;
  get: (params: { id: string }) => Promise<ServiceResult>;
  // Story 55.1: stamp last_verified_at without a field change.
  markVerified: (params: {
    id: string;
  }) => Promise<ServiceResult<{ lastVerifiedAt: string }>>;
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
export interface RelationOperations {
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
  // Point-in-time employment (Story 56.2). camelCase (preload-transformed).
  employerAsOf: (params: {
    contactId: string;
    date: string;
  }) => Promise<ServiceResult<EmploymentAsOfView[]>>;
  contactsAtCompany: (params: {
    companyId: string;
    date: string;
    periodEnd?: string;
  }) => Promise<ServiceResult<ContactAtCompanyView[]>>;
  /** Story 93.2 — the onboarding graph pane's compact read. */
  getOnboardingGraph: (params?: {
    limit?: number;
  }) => Promise<ServiceResult<OnboardingGraphView>>;
}

/** A `works_at` active on a point in time (renderer camelCase view). Story 56.2. */
export interface EmploymentAsOfView {
  relationId: string;
  companyId: string;
  companyName: string | null;
  jobTitle: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
}

/** A contact whose `works_at` was active at a company on a date (Story 56.2). */
export interface ContactAtCompanyView {
  relationId: string;
  contactId: string;
  contactName: string | null;
  jobTitle: string | null;
  startDate: string | null;
  endDate: string | null;
}

/**
 * The onboarding graph pane's snapshot (Story 93.2), camelCase. Totals are
 * true counts; the arrays are capped and in arrival order (oldest first).
 */
export interface OnboardingGraphView {
  contactTotal: number;
  organisationTotal: number;
  contacts: Array<{ id: string }>;
  organisations: Array<{ id: string; name: string }>;
  links: Array<{ contactId: string; organisationId: string }>;
}

// Company Dashboard types
export interface CompanyDashboardOptions {
  search?: string;
  industry?: string;
  limit?: number;
  offset?: number;
  orderBy?: 'name' | 'contact_count' | 'created_at';
  orderDirection?: 'ASC' | 'DESC';
}

export interface CompanyDashboardItem {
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
export interface SemanticSearchIPCOptions {
  entity_types?: string[];
  limit?: number;
  threshold?: number;
  use_embeddings?: boolean;
  include_relations?: boolean;
}

// Story 3-5: Path finding result type
export interface PathFindingResult {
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
export interface FindAllPathsResult {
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
export interface ConnectionDegreeStats {
  degree1: number;
  degree2: number;
  degree3: number;
}

// Story 3-6: Degree connection with via intermediary info
export interface DegreeConnection {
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
export interface DegreeConnectionResult {
  connections: DegreeConnection[];
  total: number;
  hasMore: boolean;
}

// Search operations
export interface SearchOperations {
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
export interface EmploymentOperations {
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
export interface InteractionOperations {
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
export interface WorkflowOperations {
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
