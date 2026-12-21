// SPDX-License-Identifier: EUPL-1.2
/**
 * Repository Manager
 * Provides centralized access to all repositories with dependency injection
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { EntityRepository } from './EntityRepository';
import { RelationRepository } from './RelationRepository';
import {
  EntityEmbeddingRepository,
  VEC_EMBEDDING_BYTES,
} from './entity/EntityEmbeddingRepository';
import { SqliteVecRepository } from './vector/SqliteVecRepository';
import { IEntityRepository } from './interfaces/IEntityRepository';
import { IRelationRepository } from './interfaces/IRelationRepository';
import { IVectorRepository } from './interfaces/IVectorRepository';
import { ObservationRepository } from './ObservationRepository';
import { ContactSourceRecordRepository } from './ContactSourceRecordRepository';
import { FieldProvenanceRepository } from './FieldProvenanceRepository';
import { FieldPinRepository } from './FieldPinRepository';
import { ContactInteractionRepository } from './ContactInteractionRepository';
import { RelationshipScoreRepository } from './RelationshipScoreRepository';
import { EntitySensitivityRepository } from './EntitySensitivityRepository';
import { AgentHostGrantRepository } from './AgentHostGrantRepository';
import { AgentScopeRepository } from './AgentScopeRepository';
import { AgentActivityRepository } from './AgentActivityRepository';
import { RecordTimelineRepository } from './RecordTimelineRepository';
import { GapRollupRepository } from './GapRollupRepository';
import { CrmSummaryRepository } from './CrmSummaryRepository';
import { ContactPhoneRepository } from './ContactPhoneRepository';
import { ContactEmailRepository } from './ContactEmailRepository';
import { GapDispositionRepository } from './GapDispositionRepository';
import { JobChangeHintSuppressionRepository } from './JobChangeHintSuppressionRepository';
import { DuplicateGroupRepository } from './DuplicateGroupRepository';
import { ChatMessageRepository } from './ChatMessageRepository';
import { SyncConflictRepository } from './SyncConflictRepository';
import { SyncStatusRepository } from './SyncStatusRepository';
import { logger } from '../utils/logger';

export class RepositoryManager {
  private readonly db: IDatabaseAccess;
  private entityRepository?: IEntityRepository;
  private relationRepository?: IRelationRepository;
  private vectorRepository?: IVectorRepository;
  private readonly handlerRepos = new Map<string, unknown>();
  private initialized = false;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  /**
   * Initialize all repositories
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Ensure database is connected
      if (!this.db.isConnected()) {
        await this.db.initialize();
      }

      // Initialize repositories
      this.entityRepository = new EntityRepository(this.db);
      this.relationRepository = new RelationRepository(this.db);

      // Vector search: instantiate only when the sqlite-vec extension is
      // loaded AND the vec_entities virtual table exists (migration
      // 20260520000000 applied). Either being absent — an older platform
      // without the native extension, or a DB that hasn't migrated yet — is
      // a graceful degrade: getVectorRepository() stays null and callers
      // (SemanticSearchService, DuplicateSearchService) fall back to FTS.
      if (this.isVectorSearchAvailable()) {
        this.vectorRepository = new SqliteVecRepository(this.db);

        // One-time (idempotent) catch-up backfill so upgrading users don't
        // wait for their embeddings to be rewritten before semantic search
        // returns results. Safe to run on every startup — only inserts
        // entity_ids not already present in vec_entities. Skipped entirely
        // once the cheap COUNT probe shows nothing left to backfill, so a
        // fully-synced DB doesn't pay for a COUNT + INSERT...SELECT pass on
        // every app startup.
        if (this.backfillNeeded()) {
          const { inserted, skipped } = await new EntityEmbeddingRepository(
            this.db
          ).backfillVecEntities();
          logger.info('Vector search repository initialized', {
            backfilled: inserted,
            skipped,
          });
        } else {
          logger.info(
            'vec_entities already fully synced — skipping backfill pass'
          );
        }
      } else {
        logger.info(
          'Vector search unavailable (extension not loaded or vec_entities missing) — semantic search will use FTS fallback'
        );
      }

      this.initialized = true;
      logger.info('RepositoryManager initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize RepositoryManager:', error as Error);
      throw error;
    }
  }

  /**
   * Vector search is available only when both the sqlite-vec extension is
   * loaded (vec_version() resolves) AND the vec_entities virtual table
   * exists (created by migration 20260520000000). Uses the raw better-sqlite3
   * handle directly (rather than the async IDatabaseAccess convenience
   * methods) so this check works against any IDatabaseAccess implementation
   * that exposes `.db`, including lightweight test doubles.
   */
  private isVectorSearchAvailable(): boolean {
    try {
      const rawDb = this.db.db;
      rawDb.prepare('SELECT vec_version() AS v').get();
      const table = rawDb
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'vec_entities'"
        )
        .get();
      return !!table;
    } catch {
      return false;
    }
  }

  /**
   * Cheap COUNT probe: skip the backfillVecEntities() call entirely once
   * vec_entities already holds as many rows as there are eligible
   * (embedding present, matching dimension, active) entities — so a fully
   * synced DB doesn't pay for a COUNT + INSERT...SELECT pass on every app
   * startup.
   *
   * Heuristic, not exact: vec_entities can retain rows for entities later
   * soft-deleted (EntityEmbeddingRepository.syncVecCurrentFlag keeps their
   * is_current flag current rather than removing the row — contract §B3b
   * hygiene), so the two counts can legitimately diverge even when nothing
   * needs backfilling. In that case this returns true and
   * backfillVecEntities() runs one fast, idempotent no-op pass — harmless,
   * just not the absolute cheapest possible path.
   */
  private backfillNeeded(): boolean {
    try {
      const rawDb = this.db.db;
      const eligible = rawDb
        .prepare(
          `SELECT COUNT(*) as c FROM entities
           WHERE embedding IS NOT NULL AND is_current = 1 AND LENGTH(embedding) = ?`
        )
        .get(VEC_EMBEDDING_BYTES) as { c: number };
      const synced = rawDb
        .prepare('SELECT COUNT(*) as c FROM vec_entities')
        .get() as { c: number };
      return eligible.c !== synced.c;
    } catch {
      return true;
    }
  }

  /**
   * Get entity repository
   */
  getEntityRepository(): IEntityRepository {
    this.ensureInitialized();
    if (!this.entityRepository) {
      throw new Error('EntityRepository not initialized');
    }
    return this.entityRepository;
  }

  /**
   * Get relation repository
   */
  getRelationRepository(): IRelationRepository {
    this.ensureInitialized();
    if (!this.relationRepository) {
      throw new Error('RelationRepository not initialized');
    }
    return this.relationRepository;
  }

  /**
   * Get vector repository
   * Returns null if vector search is not available (graceful degradation)
   */
  getVectorRepository(): IVectorRepository | null {
    this.ensureInitialized();
    return this.vectorRepository || null;
  }

  getObservationRepository(): ObservationRepository {
    return this.lazyHandlerRepo(
      'observation',
      () => new ObservationRepository(this.db)
    );
  }

  getContactSourceRecordRepository(): ContactSourceRecordRepository {
    return this.lazyHandlerRepo(
      'contactSourceRecord',
      () => new ContactSourceRecordRepository(this.db)
    );
  }

  getFieldProvenanceRepository(): FieldProvenanceRepository {
    return this.lazyHandlerRepo(
      'fieldProvenance',
      () => new FieldProvenanceRepository(this.db)
    );
  }

  getFieldPinRepository(): FieldPinRepository {
    return this.lazyHandlerRepo(
      'fieldPin',
      () => new FieldPinRepository(this.db)
    );
  }

  getContactInteractionRepository(): ContactInteractionRepository {
    return this.lazyHandlerRepo(
      'contactInteraction',
      () => new ContactInteractionRepository(this.db)
    );
  }

  getRelationshipScoreRepository(): RelationshipScoreRepository {
    return this.lazyHandlerRepo(
      'relationshipScore',
      () => new RelationshipScoreRepository(this.db)
    );
  }

  /** Story 72.1: the `entity_sensitivity` satellite (AD-22). */
  getEntitySensitivityRepository(): EntitySensitivityRepository {
    return this.lazyHandlerRepo(
      'entitySensitivity',
      () => new EntitySensitivityRepository(this.db)
    );
  }

  /** Story 71.3: the `agent_host_grants` satellite (AD-25). */
  getAgentHostGrantRepository(): AgentHostGrantRepository {
    return this.lazyHandlerRepo(
      'agentHostGrant',
      () => new AgentHostGrantRepository(this.db)
    );
  }

  /** Story 72.5: the reads that build and check an agent's read scope. */
  getAgentScopeRepository(): AgentScopeRepository {
    return this.lazyHandlerRepo(
      'agentScope',
      () => new AgentScopeRepository(this.db)
    );
  }

  /** Story 71.6: the read-only agent-call queries behind Agent Activity. */
  getAgentActivityRepository(): AgentActivityRepository {
    return this.lazyHandlerRepo(
      'agentActivity',
      () => new AgentActivityRepository(this.db)
    );
  }

  /** Story 11-3: read-only per-source queries behind `kg:timeline:get`. */
  getRecordTimelineRepository(): RecordTimelineRepository {
    return this.lazyHandlerRepo(
      'recordTimeline',
      () => new RecordTimelineRepository(this.db)
    );
  }

  getGapRollupRepository(): GapRollupRepository {
    return this.lazyHandlerRepo(
      'gapRollup',
      () => new GapRollupRepository(this.db)
    );
  }

  /** `crm-summary` metric reads (Story 70.2). */
  getCrmSummaryRepository(): CrmSummaryRepository {
    return this.lazyHandlerRepo(
      'crmSummary',
      () => new CrmSummaryRepository(this.db)
    );
  }

  /** Contact phones for the deterministic phone search (Story 90.4). */
  getContactPhoneRepository(): ContactPhoneRepository {
    return this.lazyHandlerRepo(
      'contactPhone',
      () => new ContactPhoneRepository(this.db)
    );
  }

  /** Contact addresses for the deterministic email search (Story 90.3). */
  getContactEmailRepository(): ContactEmailRepository {
    return this.lazyHandlerRepo(
      'contactEmail',
      () => new ContactEmailRepository(this.db)
    );
  }

  getGapDispositionRepository(): GapDispositionRepository {
    return this.lazyHandlerRepo(
      'gapDisposition',
      () => new GapDispositionRepository(this.db)
    );
  }

  getJobChangeHintSuppressionRepository(): JobChangeHintSuppressionRepository {
    return this.lazyHandlerRepo(
      'jobChangeHintSuppression',
      () => new JobChangeHintSuppressionRepository(this.db)
    );
  }

  getDuplicateGroupRepository(): DuplicateGroupRepository {
    return this.lazyHandlerRepo(
      'duplicateGroup',
      () => new DuplicateGroupRepository(this.db)
    );
  }

  getChatMessageRepository(): ChatMessageRepository {
    return this.lazyHandlerRepo(
      'chatMessage',
      () => new ChatMessageRepository(this.db)
    );
  }

  getSyncConflictRepository(): SyncConflictRepository {
    return this.lazyHandlerRepo(
      'syncConflict',
      () => new SyncConflictRepository(this.db)
    );
  }

  getSyncStatusRepository(): SyncStatusRepository {
    return this.lazyHandlerRepo(
      'syncStatus',
      () => new SyncStatusRepository(this.db)
    );
  }

  /**
   * Get all performance metrics from repositories
   */
  getAllPerformanceMetrics() {
    const metrics: Record<string, any> = {};

    if (this.entityRepository) {
      metrics.entity = this.entityRepository.getPerformanceMetrics();
    }

    if (this.relationRepository) {
      metrics.relation = this.relationRepository.getPerformanceMetrics();
    }

    if (this.vectorRepository) {
      metrics.vector = this.vectorRepository.getPerformanceMetrics();
    }

    return metrics;
  }

  /**
   * Reset all performance metrics
   */
  resetAllPerformanceMetrics(): void {
    if (this.entityRepository) {
      this.entityRepository.resetPerformanceMetrics();
    }

    if (this.relationRepository) {
      this.relationRepository.resetPerformanceMetrics();
    }

    if (this.vectorRepository) {
      this.vectorRepository.resetPerformanceMetrics();
    }
  }

  /**
   * Check if manager is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Shutdown all repositories
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    this.entityRepository = undefined;
    this.relationRepository = undefined;
    this.vectorRepository = undefined;
    this.handlerRepos.clear();
    logger.info('RepositoryManager shutdown completed');
  }

  private lazyHandlerRepo<T>(key: string, factory: () => T): T {
    this.ensureInitialized();
    const existing = this.handlerRepos.get(key);
    if (existing) {
      return existing as T;
    }
    const created = factory();
    this.handlerRepos.set(key, created);
    return created;
  }

  /**
   * Ensure manager is initialized
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error(
        'RepositoryManager not initialized. Call initialize() first.'
      );
    }
  }
}
