// SPDX-License-Identifier: EUPL-1.2
/**
 * CoreServiceRegistry — shared bootstrap orchestrator.
 *
 * Assembles the common service subset that both Electron and MCP runtimes
 * need: Infrastructure → KG Core → User/Settings + Shared Workflows (parallel).
 *
 * Electron-specific services (AI, integrations) are NOT initialized here —
 * that's ElectronAdapter's job.
 *
 * Epic A1 — Story A1.1
 */

import { logger } from '../../utils/logger';

import type {
  CoreBootstrapOptions,
  SharedServices,
  InfrastructureServices,
  KGCoreServices,
  UserSettingsServices,
  WorkflowServices,
} from './types';

// Infrastructure
import { MainDatabaseService } from '../../main/db/MainDatabaseService';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { NOOP_GRAPH_CHANGE_PORT } from '../../services/kg/graphChange';
import { ValidationService } from '../../services/kg/ValidationService';
import { RepositoryManager } from '../../repositories/RepositoryManager';
import { HTMLParserService } from '../../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../../services/kg/StructuredOutputValidator';

// KG Core (delegated)
import { initializeCoreKgServices } from '../../electron/initialization/core-services';
import type { EntityRepository } from '../../repositories/EntityRepository';

// User / Settings
import { SettingsService } from '../../services/kg/SettingsService';
import { UserService } from '../../services/kg/UserService';
import { UserEmailService } from '../../services/kg/users/UserEmailService';

// Workflows
import { EntityMergeService } from '../../services/kg/workflows/EntityMergeService';
import { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../services/kg/workflows/ContactRelationService';
import { DuplicateReviewService } from '../../services/kg/workflows/DuplicateReviewService';
import { ContactHydrationService } from '../../services/kg/contacts/ContactHydrationService';
import { DeduplicationService } from '../../services/kg/workflows/deduplication/DeduplicationService';
import { UnifiedDedupMatcher } from '../../services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { AggregationRuleService } from '../../services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../../services/kg/workflows/deduplication/AggregateRecomputeService';

// Repositories
import { DuplicateGroupRepository } from '../../repositories/DuplicateGroupRepository';
import { AggregationRuleRepository } from '../../repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { MergeHistoryRepository } from '../../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../repositories/FieldProvenanceRepository';
import { createStoredStateBlockingKeyService } from '../../services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';

// Type-only (used for cast)
import type { EntityServiceFacade } from '../../services/kg/EntityServiceFacade';

/**
 * Shared bootstrap orchestrator for PersonalFLOW.
 *
 * Usage:
 * ```ts
 * const registry = new CoreServiceRegistry();
 * const shared = await registry.bootstrap({ dbPath });
 * // ... later
 * await registry.shutdown();
 * ```
 */
export class CoreServiceRegistry {
  private _infrastructure: InfrastructureServices | null = null;
  private _kgCore: KGCoreServices | null = null;
  private _workflows: WorkflowServices | null = null;
  private _userSettings: UserSettingsServices | null = null;
  /** Whether we own the DB instance (and should close it on shutdown). */
  private _dbOwned = true;

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Bootstrap all shared services in dependency order.
   * Returns the assembled SharedServices container.
   */
  async bootstrap(options: CoreBootstrapOptions): Promise<SharedServices> {
    if (this._infrastructure !== null) {
      throw new Error(
        'CoreServiceRegistry is already bootstrapped — call shutdown() first'
      );
    }

    // Validate busyTimeout early — before opening the DB — so nothing needs cleanup.
    if (options.busyTimeout != null) {
      const timeout = Math.floor(Number(options.busyTimeout));
      if (!Number.isFinite(timeout) || timeout < 0) {
        throw new Error(
          `CoreServiceRegistry: invalid busyTimeout value: ${options.busyTimeout}`
        );
      }
    }

    logger.info('CoreServiceRegistry: starting bootstrap…');

    try {
      // Phase 1: Infrastructure
      const infrastructure = await this.initInfrastructure(options);
      this._infrastructure = infrastructure;

      // Phase 2: KG Core
      const kgCore = await this.initKGCore(infrastructure);
      this._kgCore = kgCore;

      // Phase 3 & 4 can run in parallel — they both depend on infra + kgCore but not each other
      // skipSharedWorkflows: caller's adapter will construct its own workflow instances,
      // so we skip building a set that would immediately be discarded (avoids double-init).
      const workflowsPromise = options.skipSharedWorkflows
        ? Promise.resolve({} as WorkflowServices)
        : this.initSharedWorkflows(infrastructure, kgCore);

      const [userSettings, workflows] = await Promise.all([
        this.initUserSettings(infrastructure, kgCore),
        workflowsPromise,
      ]);
      this._userSettings = userSettings;
      this._workflows = workflows;

      logger.info('CoreServiceRegistry: bootstrap complete');

      return { infrastructure, kgCore, workflows, userSettings };
    } catch (error) {
      // Clean up any partially-initialised state so the registry can be
      // re-used (or GC'd cleanly) after a failed bootstrap.
      logger.error('CoreServiceRegistry: bootstrap failed, cleaning up…', {
        error: error instanceof Error ? error.message : String(error),
      });
      await this.shutdown();
      throw error;
    }
  }

  /**
   * Return the bootstrapped SharedServices or throw if not yet bootstrapped.
   */
  getSharedServices(): SharedServices {
    if (
      !this._infrastructure ||
      !this._kgCore ||
      !this._workflows ||
      !this._userSettings
    ) {
      throw new Error('CoreServiceRegistry has not been bootstrapped');
    }
    // Guard against the skipSharedWorkflows case where workflows is an empty
    // object cast to WorkflowServices. Callers that bypass an adapter must not
    // dereference workflow fields that were never initialised.
    if (!('entityMergeService' in this._workflows)) {
      throw new Error(
        'CoreServiceRegistry was bootstrapped with skipSharedWorkflows=true — ' +
          'workflows are not available via getSharedServices(). ' +
          'Use the adapter return value instead.'
      );
    }
    return {
      infrastructure: this._infrastructure,
      kgCore: this._kgCore,
      workflows: this._workflows,
      userSettings: this._userSettings,
    };
  }

  /**
   * Gracefully shut down: close the database and null all fields.
   * Always nulls internal state even if db.close() throws.
   */
  async shutdown(): Promise<void> {
    logger.info('CoreServiceRegistry: shutting down…');
    if (this._infrastructure && this._dbOwned) {
      try {
        await this._infrastructure.db.close();
      } catch (error) {
        logger.error(
          'CoreServiceRegistry: error closing database during shutdown',
          {
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }
    this._infrastructure = null;
    this._kgCore = null;
    this._workflows = null;
    this._userSettings = null;
    logger.info('CoreServiceRegistry: shutdown complete');
  }

  // ---------------------------------------------------------------------------
  // Private init phases
  // ---------------------------------------------------------------------------

  /**
   * Phase 1: Database + infrastructure services.
   */
  private async initInfrastructure(
    options: CoreBootstrapOptions
  ): Promise<InfrastructureServices> {
    let db: MainDatabaseService;
    if (options.db) {
      // Reuse pre-initialized DB from caller (e.g. InitializationManager)
      db = options.db;
      this._dbOwned = false;
      logger.info('CoreServiceRegistry: reusing existing DB instance');
    } else {
      db = new MainDatabaseService(options.dbPath);
      await db.initialize();
      this._dbOwned = true;
    }

    // Optional busy_timeout when MCP opens while Electron holds the file
    // (AD-2: MCP stays read-only; reads may still wait briefly on WAL).
    // Validated and floored already in bootstrap() before DB is opened.
    if (options.busyTimeout != null) {
      const timeout = Math.floor(Number(options.busyTimeout));
      db.setPragma(`busy_timeout = ${timeout}`);
    }

    const transactionManager = new TransactionManager(db);
    const validationService = new ValidationService();
    const repositoryManager = new RepositoryManager(db);
    await repositoryManager.initialize();

    // HTMLParser and StructuredOutputValidator have no cross-deps — init in parallel
    const htmlParserService = new HTMLParserService();
    const structuredOutputValidator = new StructuredOutputValidator();
    await Promise.all([
      htmlParserService.initialize(),
      structuredOutputValidator.initialize(),
    ]);

    return {
      db,
      transactionManager,
      graphChangePort: options.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT,
      validationService,
      repositoryManager,
      htmlParserService,
      structuredOutputValidator,
    };
  }

  /**
   * Phase 2: Core KG services — delegates to the existing shared init module.
   */
  private async initKGCore(
    infra: InfrastructureServices
  ): Promise<KGCoreServices> {
    const { kgEntityService, kgRelationshipService, kgSearchService } =
      await initializeCoreKgServices(
        infra.db,
        infra.transactionManager,
        infra.repositoryManager.getEntityRepository() as EntityRepository,
        // AD-28 (Story 80.2): the facades announce their own committed writes.
        { graphChangePort: infra.graphChangePort }
      );

    return {
      entityService: kgEntityService,
      relationshipService: kgRelationshipService,
      searchService: kgSearchService,
    };
  }

  /**
   * Phase 3: User & settings — depends on infra + kgCore.
   */
  private async initUserSettings(
    infra: InfrastructureServices,
    kgCore: KGCoreServices
  ): Promise<UserSettingsServices> {
    const settingsService = new SettingsService(
      infra.db,
      kgCore.entityService,
      infra.transactionManager
    );
    await settingsService.initialize();

    const userService = new UserService(
      infra.db,
      kgCore.entityService,
      settingsService
    );
    await userService.initialize();

    const userEmailService = new UserEmailService(
      infra.db,
      kgCore.entityService,
      kgCore.relationshipService,
      userService
    );
    await userEmailService.initialize();

    return { settingsService, userService, userEmailService };
  }

  /**
   * Phase 4: Shared workflow services (NO AI dependency).
   */
  private async initSharedWorkflows(
    infra: InfrastructureServices,
    kgCore: KGCoreServices
  ): Promise<WorkflowServices> {
    const { db, transactionManager, validationService } = infra;
    const { entityService, relationshipService, searchService } = kgCore;

    // Repositories
    const mergeHistoryRepo = new MergeHistoryRepository(db);
    const snapshotRepo = new ContactSnapshotRepository(db);
    const fieldProvenanceRepo = new FieldProvenanceRepository(db);

    // Story 52.4 Phase 2: build the UnifiedDedupMatcher (Fellegi-Sunter) with
    // its same-source (ContactSourceRecordRepository) and keep-separate
    // (AggregationRuleService) inputs so the live pipeline routes Contact
    // comparisons through it. Company comparisons stay on their strategy.
    const aggregationRuleRepo = new AggregationRuleRepository(db);
    const contactSourceRecordRepo = new ContactSourceRecordRepository(db);
    const aggregateRecomputeService = new AggregateRecomputeService({
      ruleRepo: aggregationRuleRepo,
      sourceRecordRepo: contactSourceRecordRepo,
    });
    const aggregationRuleService = new AggregationRuleService({
      ruleRepo: aggregationRuleRepo,
      recomputeService: aggregateRecomputeService,
    });
    const unifiedDedupMatcher = new UnifiedDedupMatcher({
      sourceRecordRepo: contactSourceRecordRepo,
      aggregationRuleService,
    });

    // Duplicate management
    const deduplicationService = new DeduplicationService(
      db,
      {},
      unifiedDedupMatcher
    );
    await deduplicationService.initialize();

    // EntityMergeService
    const entityMergeService = new EntityMergeService(db, {
      entityService,
      relationshipService,
      transactionManager,
      mergeHistoryRepo,
      snapshotRepo,
      fieldProvenanceRepo,
      deduplicationService,
      // DW-301: re-key the survivor / losers after a merge or its undo.
      blockingKeyService: createStoredStateBlockingKeyService(
        db,
        contactSourceRecordRepo
      ),
    });
    await entityMergeService.initialize();

    // ContactRelationService
    const contactRelationService = new ContactRelationService(
      db,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();

    // ContactWorkflowService
    const contactWorkflowService = new ContactWorkflowService({
      db,
      entityService: entityService as unknown as EntityServiceFacade,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
      // Story 52.4 Phase 3: route creation-time auto-merge decisions
      // through the same UnifiedDedupMatcher instance built above.
      unifiedMatcher: unifiedDedupMatcher,
    });
    await contactWorkflowService.initialize();

    // aggregationRuleRepo built above for the UnifiedDedupMatcher; reused here.
    const duplicateGroupRepo = new DuplicateGroupRepository(db);

    const contactHydrationService = new ContactHydrationService(db);
    await contactHydrationService.initialize();

    const duplicateReviewService = new DuplicateReviewService(
      duplicateGroupRepo,
      deduplicationService,
      entityService as unknown as EntityServiceFacade,
      contactHydrationService,
      aggregationRuleRepo
    );
    await duplicateReviewService.initialize();

    return {
      entityMergeService,
      contactWorkflowService,
      contactRelationService,
      duplicateReviewService,
      contactHydrationService,
      deduplicationService,
    };
  }
}
