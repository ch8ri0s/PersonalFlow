/*
 * EUPL-1.2 License
 *
 * Copyright (c) 2024 PersonalFLOW Contributors
 *
 * Licensed under the EUPL, Version 1.2 or – as soon they will be approved
 * by the European Commission – subsequent versions of the EUPL (the "Licence");
 * You may not use this work except in compliance with the Licence.
 * You may obtain a copy of the Licence at:
 * https://joinup.ec.europa.eu/software/page/eupl
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the Licence is distributed on an "AS IS" basis,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the Licence for the specific language governing permissions and
 * limitations under the Licence.
 */

/**
 * Typed domain container interfaces for the PersonalFLOW composition root.
 *
 * Replaces the monolithic Services bag (~40 `any | null` properties) with
 * strongly-typed, domain-grouped containers that make dependency flow explicit.
 */

import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type { GraphChangePort } from '../../services/kg/graphChange';
import type { ValidationService } from '../../services/kg/ValidationService';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import type { HTMLParserService } from '../../services/kg/HTMLParserService';
import type { StructuredOutputValidator } from '../../services/kg/StructuredOutputValidator';

import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';

import type { SettingsService } from '../../services/kg/SettingsService';
import type { UserService } from '../../services/kg/UserService';
import type { UserEmailService } from '../../services/kg/users/UserEmailService';
import type { AIWorkflowService } from '../../services/kg/AIWorkflowService';

import type { EntityMergeService } from '../../services/kg/workflows/EntityMergeService';
import type { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';
import type { ContactRelationService } from '../../services/kg/workflows/ContactRelationService';
import type { DuplicateReviewService } from '../../services/kg/workflows/DuplicateReviewService';
import type { DuplicatesFacade } from '../../services/kg/workflows/duplicates';
import type { ContactHydrationService } from '../../services/kg/contacts/ContactHydrationService';
import type { DeduplicationService } from '../../services/kg/workflows/deduplication/DeduplicationService';

import type { IntelligenceServiceFacade } from '../../services/kg/IntelligenceServiceFacade';
import type { TransformersService } from '../../services/kg/TransformersService';
import type { AIProviderManager } from '../../services/ai/AIProviderManager';
import type { EntityEmbeddingService } from '../../services/kg/EntityEmbeddingService';
import type { LLMProviderRegistry } from '../../services/ai/LLMProviderRegistry';

// LinkedInService removed — now managed by LinkedInPlugin (Story 35.1)
// Apple Contacts services removed — now managed by AppleContactsPlugin (Story 36.1)
import type { OpikService } from '../../services/kg/integrations/OpikService';
import type { PostHogService } from '../../services/kg/integrations/PostHogService';
import type { NavigationTrackingService } from '../../services/kg/NavigationTrackingService';
import type { NetworkStatusService } from '../../services/NetworkStatusService';
import type { OfflineQueueService } from '../../services/OfflineQueueService';

import type { CSVParserService } from '../../services/kg/workflows/CSVParserService';
import type { ColumnMappingService } from '../../services/kg/workflows/ColumnMappingService';
import type { DuplicateDetectionService } from '../../services/kg/workflows/DuplicateDetectionService';
import type { BulkImportService } from '../../services/kg/workflows/BulkImportService';

import type { NoteFileService } from '../../services/kg/NoteFileService';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type { ConnectorAnalyticsService } from '../../services/kg/integrations/connectors/ConnectorAnalyticsService';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { PluginRegistry } from '../../plugins/core/PluginRegistry';
import type { ConsentService } from '../../services/kg/privacy/ConsentService';
import type { AgentHostGrantService } from '../../services/kg/privacy/AgentHostGrantService';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import type { SecureConfigService } from '../../services/kg/SecureConfigService';

// ---------------------------------------------------------------------------
// Phase 1: Infrastructure layer
// ---------------------------------------------------------------------------

/** Phase 1: Database and infrastructure — required by everything. */
export interface InfrastructureServices {
  db: MainDatabaseService;
  transactionManager: TransactionManager;
  /**
   * AD-28 (Story 80.1): the outward channel services emit committed graph
   * changes through. Electron injects the coalescing `kg:change` adapter;
   * every other composition gets `NOOP_GRAPH_CHANGE_PORT`.
   */
  graphChangePort: GraphChangePort;
  validationService: ValidationService;
  repositoryManager: RepositoryManager;
  htmlParserService: HTMLParserService;
  structuredOutputValidator: StructuredOutputValidator;
}

// ---------------------------------------------------------------------------
// Phase 2: Knowledge-Graph core layer
// ---------------------------------------------------------------------------

/** Phase 2: Core KG services — the shared foundation. */
export interface KGCoreServices {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
}

// ---------------------------------------------------------------------------
// Phase 3: Workflow layer (no AI dependency)
// ---------------------------------------------------------------------------

/**
 * Phase 3: Shared workflow services — NO AI dependencies, available in all runtimes.
 *
 * The existing initializeWorkflowServices() in workflow-services.ts requires
 * IntelligenceService and OpikService (Electron-only). The shared registry builds
 * this common subset; ElectronAdapter creates AIWorkflowService and merges it in.
 */
export interface WorkflowServices {
  entityMergeService: EntityMergeService;
  contactWorkflowService: ContactWorkflowService;
  contactRelationService: ContactRelationService;
  duplicateReviewService: DuplicateReviewService;
  contactHydrationService: ContactHydrationService;
  deduplicationService: DeduplicationService;
}

/**
 * Electron-only workflow services: extends base workflows with the AI-backed
 * AIWorkflowService (requires local LLM / Ollama) and the duplicates facade.
 *
 * `duplicatesFacade` is the canonical workflow-tier entry point for duplicate
 * handling — composes detection/review/merge into one surface so handlers
 * and MCP can wire one dependency instead of three. Lives only on the
 * Electron interface because `DuplicateDetectionService` (the `detect`
 * namespace) is initialized in CSV-import services which are Electron-only.
 */
export interface ElectronWorkflowServices extends WorkflowServices {
  workflowService: AIWorkflowService;
  duplicatesFacade: DuplicatesFacade;
}

// ---------------------------------------------------------------------------
// Phase 4: User / settings layer
// ---------------------------------------------------------------------------

/** Phase 4: User and settings — depends on KG core. */
export interface UserSettingsServices {
  settingsService: SettingsService;
  userService: UserService;
  userEmailService: UserEmailService;
}

// ---------------------------------------------------------------------------
// Phase 5: Intelligence (AI) layer — Electron-only
// ---------------------------------------------------------------------------

/** Phase 5: Intelligence — Electron-only, depends on KG core. */
export interface IntelligenceServices {
  intelligenceService: IntelligenceServiceFacade;
  transformersService: TransformersService;
  aiProviderManager: AIProviderManager;
  entityEmbeddingService: EntityEmbeddingService;
  /** Multi-tier LLM provider registry (Story 29.1). Null when init fails or not yet ready. */
  llmRegistry: LLMProviderRegistry | null;
}

// ---------------------------------------------------------------------------
// Phase 6: Integration layer — Electron-only
// ---------------------------------------------------------------------------

/** Phase 6: Integrations — Electron-only, depends on KG core + settings. */
export interface IntegrationServices {
  // Gmail is managed by GmailPlugin via PluginRegistry (Story 34.2)
  // LinkedIn is managed by LinkedInPlugin via PluginRegistry (Story 35.1)
  // Apple Contacts is managed by AppleContactsPlugin via PluginRegistry (Story 36.1)
  opikService: OpikService;
  postHogService: PostHogService;
  navigationTrackingService: NavigationTrackingService;
  networkStatusService: NetworkStatusService;
  offlineQueueService: OfflineQueueService;
  pluginRegistry: PluginRegistry;
}

// ---------------------------------------------------------------------------
// Phase 7: CSV import layer — Electron-only
// ---------------------------------------------------------------------------

/** Phase 7: CSV import — Electron-only, depends on KG core. */
export interface CSVImportServices {
  csvParserService: CSVParserService;
  columnMappingService: ColumnMappingService;
  duplicateDetectionService: DuplicateDetectionService;
  bulkImportService: BulkImportService;
}

// ---------------------------------------------------------------------------
// Composed service containers
// ---------------------------------------------------------------------------

/** Shared services available in ALL runtimes (Electron + MCP). */
export interface SharedServices {
  infrastructure: InfrastructureServices;
  kgCore: KGCoreServices;
  workflows: WorkflowServices;
  userSettings: UserSettingsServices;
}

/**
 * Host privacy/security services — constructed once in ElectronAdapter and
 * injected into handlers/plugins (no second `new ConsentService` in handlers).
 */
export interface PrivacyHostServices {
  consentService: ConsentService;
  auditLogService: AuditLogService;
  secureConfigService: SecureConfigService;
  /**
   * Story 71.3: the single writer of per-host grants, given to the privacy
   * and settings handlers and the dispatcher install.
   */
  agentHostGrantService: AgentHostGrantService;
}

/** Full Electron service set — overrides workflows with extended version. */
export interface ElectronServices extends Omit<SharedServices, 'workflows'> {
  workflows: ElectronWorkflowServices;
  intelligence: IntelligenceServices;
  integrations: IntegrationServices;
  csvImport: CSVImportServices;
  privacy: PrivacyHostServices;
  noteFileService: NoteFileService;
  activityRegistryService: ActivityRegistryService;
  connectorAnalytics: ConnectorAnalyticsService | null;
  suggestionRepository: AISuggestionRepository;
}

/** MCP service set — shared core + headless extras. */
export interface McpServices extends SharedServices {
  noteFileService: NoteFileService;
}

// ---------------------------------------------------------------------------
// Bootstrap options
// ---------------------------------------------------------------------------

/** Options for CoreServiceRegistry.bootstrap(). */
export interface CoreBootstrapOptions {
  dbPath: string;
  busyTimeout?: number;
  /**
   * Pre-initialized database instance to reuse instead of creating a new one.
   * When provided, CoreServiceRegistry will NOT close the DB on shutdown
   * (the caller retains ownership).
   */
  db?: MainDatabaseService;
  /**
   * Skip building shared workflow services during bootstrap.
   * Use this when the caller's adapter (e.g. ElectronAdapter) will construct
   * its own workflow instances with additional AI dependencies, making the
   * shared set redundant. The returned SharedServices.workflows will be an
   * empty object cast to WorkflowServices — the adapter must overwrite it.
   */
  skipSharedWorkflows?: boolean;
  /**
   * AD-28 (Story 80.1): port services emit graph changes through. Omitted →
   * `NOOP_GRAPH_CHANGE_PORT` (MCP headless, CLI, scripts, tests).
   */
  graphChangePort?: GraphChangePort;
}
