/**
 * Window type definitions for Knowledge Graph architecture
 * Defines the complete KG API available to the renderer process.
 *
 * The KG API surface is split across sibling ambient declaration files to
 * stay within the max-lines budget without an eslint-disable:
 *   - ./kg-api-core    — ServiceResult & foundational types, entity/relation/
 *                        search/employment/interaction/workflow operations
 *   - ./kg-api-domains — intelligence, settings, user, contact/bulk,
 *                        navigation, bookmarks, data sources, Gmail, Mac
 *                        Contacts, activity operations
 *
 * This file imports those module-scoped types and wires the only truly global
 * surface — `Window` / `globalThis` — via `declare global`. No consumer
 * imports any of these names directly; they are reached through `window.kg`
 * and `globalThis.kg`.
 */

import type {
  ServiceResult,
  ServiceReadinessStatus,
  StorageStatsResult,
  UnsubscribeFunction,
  EntityOperations,
  RelationOperations,
  SearchOperations,
  EmploymentOperations,
  InteractionOperations,
  WorkflowOperations,
} from './kg-api-core';
import type {
  IntelligenceOperations,
  SettingsOperations,
  UserOperations,
  ContactOperations,
  NavigationOperations,
  BookmarkOperations,
  GmailScanOperations,
  ActivityOperations,
} from './kg-api-domains';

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
  /** Null when a phone/email lookup answered without the model (Story 91.5). */
  queryPlan: Record<string, unknown> | null;
  answeredBy: 'lookup' | 'plan';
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
  // Exposed at the top level: `system` below is the kg:system:operation fn.
  storageStats: () => Promise<ServiceResult<StorageStatsResult>>;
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

// Platform info bridge. This MUST mirror what `preload.ts` actually exposes via
// `contextBridge.exposeInMainWorld('electron', ...)` -- today that is `platform`
// and nothing else. It previously declared an `invoke` method the preload never
// exposed, which let renderer code call `window.electron.invoke(...)` and fail at
// runtime while still typechecking. All IPC goes through `window.kg`.
interface ElectronPlatformAPI {
  platform: string;
}

// Declare window interface - Pure KG-first
declare global {
  interface Window {
    kg: KGApi;
    electron: ElectronPlatformAPI;
    /** Leftover tests may assign a mock. Preload does not expose `api`. */
    api?: unknown;
    /**
     * Set to `true` by the e2e fixture's init script before app scripts run
     * (Story 87.11); never exposed by preload. Suppresses the first-run hint.
     */
    __E2E__?: boolean;
  }

  // Sonar prefers `globalThis` over `window` for the renderer-side
  // KG API references. Declaring `var kg: KGApi` at the global scope
  // is the canonical way to make `globalThis.kg` typed (otherwise TS
  // emits TS7017 "no index signature on typeof globalThis").
  var kg: KGApi;
  var electron: ElectronPlatformAPI;
}

export {};
