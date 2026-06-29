// SPDX-License-Identifier: EUPL-1.2
/**
 * Aggregate Services interface wiring all available application services.
 */
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { IntelligenceService } from '../../services/kg/IntelligenceService.types';
import type { BaseService } from './base.types';
import type { DatabaseService } from './database.types';
import type { OpikService } from './ai.types';
import type { SettingsService } from './settings.types';
import type { UserService } from './user.types';
import type { GmailService } from './integration.types';
import type {
  AnalyticsService,
  PostHogAnalyticsService,
} from './analytics.types';
import type {
  DuplicateDetectionServiceInterface,
  DuplicateReviewServiceInterface,
  EntityMergeServiceInterface,
} from './duplicates.types';

/**
 * Interface defining all available services in the application
 * Knowledge Graph-first architecture with 7 core KG services
 */
export interface Services {
  // Core Infrastructure
  db: DatabaseService | null;
  opikService: OpikService | null; // Observability/monitoring integration

  // THE 7 CORE KNOWLEDGE GRAPH SERVICES
  kgEntityService: EntityService | null; // EntityService - handles all entity CRUD
  kgRelationshipService: RelationshipService | null; // RelationshipService - handles all relationships
  kgSearchService: SearchService | null; // SearchService - unified search
  kgIntelligenceService: IntelligenceService | null; // IntelligenceService - AI/ML features
  kgWorkflowService: BaseService | null; // AIWorkflowService - AI workflow execution and entity extraction
  kgEntityMergeService: EntityMergeServiceInterface | null; // EntityMergeService - entity merging workflows
  kgContactWorkflowService: BaseService | null; // ContactWorkflowService - contact-specific workflows
  kgDuplicateReviewService: DuplicateReviewServiceInterface | null; // DuplicateReviewService - duplicate detection and review (legacy; retire after PR 3c)
  duplicatesFacade:
    | import('../../services/kg/workflows/duplicates').DuplicatesFacade
    | null; // DuplicatesFacade - workflow-tier facade composing detect/review/merge (PR 3a)
  kgDuplicateDetectionService: DuplicateDetectionServiceInterface | null; // DuplicateDetectionService - AI-powered duplicate detection (Story 4.1)
  kgSettingsService: SettingsService | null; // SettingsService - settings as KG entities
  kgUserService: UserService | null; // UserService - user management as KG entities

  // Integration Services (still in use)
  postHogAnalyticsService: PostHogAnalyticsService | null; // PostHog analytics integration
  gmailService: GmailService | null; // Gmail integration
  analyticsService: AnalyticsService | null; // Analytics service

  // Legacy Services (still referenced in code - TODO: migrate to KG services)
  settingsService: SettingsService | null; // Legacy settings service (use kgSettingsService)
  userService: UserService | null; // Legacy user service (use kgUserService)
}
