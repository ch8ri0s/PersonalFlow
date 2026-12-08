// SPDX-License-Identifier: EUPL-1.2
import type { GraphChangePort } from '../services/kg/graphChange';
import { OpikService } from './services';
import type { DuplicateDetectionServiceInterface } from './services';
import type { IDatabaseAccess } from './IDatabaseAccess';
import type { NavigationTrackingService } from '../services/kg/NavigationTrackingService';
// GmailScanService type previously imported from plugin — removed to avoid
// core→plugin reverse dependency. Field typed as `any` since the legacy
// Services bag maps gmailScanService to null (Story 34.2).
import type { AISuggestionRepository } from '../repositories/AISuggestionRepository';
import type { NetworkStatusService } from '../services/NetworkStatusService';
import type { OfflineQueueService } from '../services/OfflineQueueService';
import type { ActivityRegistryService } from '../services/kg/orchestration/ActivityRegistryService';
import type { NoteFileService } from '../services/kg/NoteFileService';
import type { IRelationshipInferenceService } from '../services/kg/relationship/RelationshipInferenceService.types';
import type { EntityProjectionService } from '../services/kg/EntityProjectionService';
import type { PluginRegistry } from '../plugins/core/PluginRegistry';
import type { RepositoryManager } from '../repositories/RepositoryManager';
import type { ConsentService } from '../services/kg/privacy/ConsentService';
import type { AgentHostGrantService } from '../services/kg/privacy/AgentHostGrantService';
import type { AuditLogService } from '../services/kg/privacy/AuditLogService';
import type { SecureConfigService } from '../services/kg/SecureConfigService';

/**
 * @deprecated Use typed domain containers from src/core/composition/types.ts instead.
 * This interface exists for backward compatibility with IPC handlers.
 * Owner: Epic A1. Exit condition: all handlers accept typed containers (Epic A3).
 */
export interface Services {
  // Core Infrastructure
  db: IDatabaseAccess | null;
  /**
   * Optional composition root for handler-owned repositories.
   * Absent in tests and partial bags — callers must fall back to `new` + `db`.
   */
  repositoryManager?: RepositoryManager | null;
  /**
   * AD-28: the composition root's graph-change port. Services and handler
   * groups emit committed changes through it, never broadcastKgChange.
   */
  graphChangePort?: GraphChangePort | null;
  opikService: OpikService | null; // Observability/monitoring integration

  // AI PROCESS MANAGEMENT
  llmRegistry: any | null; // LLMProviderRegistry - stateless GenerationPort delegate over AIProviderManager (AD-29)
  aiProviderManager: any | null; // AIProviderManager - the generation port (Ollama) + local embeddings (Transformers.js)

  // THE 7 CORE KNOWLEDGE GRAPH SERVICES
  kgEntityService: any | null; // EntityService - handles all entity CRUD
  kgRelationshipService: any | null; // RelationshipService - handles all relationships
  kgRelationshipInferenceService: IRelationshipInferenceService | null; // co-attendance inference (infer/promote/dismiss)
  kgSearchService: any | null; // SearchService - unified search
  kgIntelligenceService: any | null; // IntelligenceService - AI/ML features
  kgWorkflowService: any | null; // AIWorkflowService - AI workflow execution and entity extraction
  kgEntityMergeService: any | null; // EntityMergeService - entity merging workflows
  kgContactWorkflowService: any | null; // ContactWorkflowService - contact-specific workflows
  kgContactRelationService: any | null; // ContactRelationService - contact relationship management
  kgDuplicateReviewService: any | null; // DuplicateReviewService - duplicate detection and review (legacy; retire after PR 3c)
  duplicatesFacade: any | null; // DuplicatesFacade - workflow-tier facade composing detect/review/merge (PR 3a)
  kgDuplicateDetectionService: DuplicateDetectionServiceInterface | null; // DuplicateDetectionService - AI-powered duplicate detection (Story 4.1)
  contactHydrationService: any | null; // ContactHydrationService - batch hydrate contacts with emails/phones
  kgSettingsService: any | null; // SettingsService - settings as KG entities
  kgUserService: any | null; // UserService - user management as KG entities
  kgUserEmailService: any | null; // UserEmailService - user's owned emails via has_email relations

  // CSV BULK IMPORT SERVICES (Feature: 001-csv-bulk-import)
  csvParserService: any | null; // CSVParserService - CSV file parsing
  columnMappingService: any | null; // ColumnMappingService - column mapping
  validationService: any | null; // ValidationService - data validation
  duplicateDetectionService: any | null; // DuplicateDetectionService - duplicate detection
  bulkImportService: any | null; // BulkImportService - bulk import orchestration
  entityService: any | null; // EntityService shorthand (alias for kgEntityService)

  // INTEGRATION SERVICES
  appleSyncService: any | null; // AppleContactsSyncService - Apple Contacts sync
  autoSyncScheduler: any | null; // AppleContactsAutoSyncScheduler - periodic change detection (Story 9.5)
  writeBackQueueService: any | null; // WriteBackQueueService - Apple Contacts write-back queue (Story 9.3)
  postHogAnalyticsService: any | null; // PostHog analytics integration
  /**
   * Host ConsentService — single authority from ElectronAdapter.privacy.
   * Privacy IPC handlers must use this instance (no handler-local `new`).
   */
  consentService: ConsentService | null;
  /** Host AuditLogService — shared with consent + inference write paths. */
  auditLogService: AuditLogService | null;
  /** Host SecureConfigService — credentials + telemetry config. */
  secureConfigService: SecureConfigService | null;
  /** Story 71.3: the single per-host grant writer (ElectronAdapter.privacy). */
  agentHostGrantService?: AgentHostGrantService | null;
  gmailService: any | null; // Gmail integration
  gmailScanService: any | null; // GmailScanService - managed by GmailPlugin (Story 34.2)
  linkedInService: any | null; // LinkedIn - managed by LinkedInPlugin (Story 35.1)
  analyticsService: any | null; // Analytics service (general)
  connectorAnalytics: any | null; // ConnectorAnalyticsService - connector-specific analytics
  suggestionRepository: AISuggestionRepository | null; // AISuggestionRepository - AI suggestion CRUD

  // NAVIGATION TRACKING SERVICE (Story 3.8)
  navigationTrackingService: NavigationTrackingService | null;

  // NETWORK STATUS AND OFFLINE QUEUE SERVICES (Story 6-8)
  networkStatusService: NetworkStatusService | null; // NetworkStatusService - network connectivity detection
  offlineQueueService: OfflineQueueService | null; // OfflineQueueService - queues operations when offline

  // PLUGIN REGISTRY (Story 34.1)
  pluginRegistry: PluginRegistry | null; // PluginRegistry - architectural plugin isolation

  // ACTIVITY REGISTRY SERVICE (Story 15.1)
  activityRegistryService: ActivityRegistryService | null; // ActivityRegistryService - workflow activity tracking

  // NOTE FILE SERVICE (Story 17.1) — notes stored as .md files on disk
  noteFileService: NoteFileService | null;

  // ENTITY PROJECTION SERVICE (Architecture Correction Step 3)
  entityProjectionService: EntityProjectionService | null;

  // Legacy Services (still referenced in code - TODO: migrate to KG services)
  contactService: any | null; // Legacy contact service
  settingsService: any | null; // Legacy settings service (use kgSettingsService)
  userService: any | null; // Legacy user service (use kgUserService)
}

/**
 * Interface for TransformersService options
 */
export interface TransformersOptions {
  cacheDir: string;
  useLocalModels: boolean;
  modelName: string;
}

/**
 * Service initialization status type
 */
export interface ServiceInitResult {
  success: boolean;
  message: string;
  service?: string;
}
