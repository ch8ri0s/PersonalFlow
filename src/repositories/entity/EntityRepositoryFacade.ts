// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity repository facade — composes five focused sub-repositories
 * and forwards every method on the legacy `EntityRepository` public
 * surface.
 *
 * Phase 2.7 split — replaces the 726-LOC monolithic
 * `EntityRepository` class. The legacy module path
 * (`src/repositories/EntityRepository.ts`) is reduced to a one-line
 * re-export shim so existing call sites resolve unchanged. Behaviour
 * is preserved verbatim across the split.
 */

import { BaseRepository } from '../BaseRepository';
import type { Entity } from '../../types/kg/entity.types';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import type {
  IEntityRepository,
  EntityCreateData,
  EntityUpdateData,
  EntitySearchOptions,
} from '../interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { EntityCRUDRepository } from './EntityCRUDRepository';
import { EntityQueryRepository } from './EntityQueryRepository';
import { EntityEmbeddingRepository } from './EntityEmbeddingRepository';
import { EntityLifecycleRepository } from './EntityLifecycleRepository';
import { EntityTagRepository } from './EntityTagRepository';

export class EntityRepositoryFacade
  extends BaseRepository<Entity, EntityCreateData, EntityUpdateData>
  implements IEntityRepository
{
  private readonly crudRepo: EntityCRUDRepository;
  private readonly queryRepo: EntityQueryRepository;
  private readonly embeddingRepo: EntityEmbeddingRepository;
  private readonly lifecycleRepo: EntityLifecycleRepository;
  private readonly tagRepo: EntityTagRepository;

  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
    this.crudRepo = new EntityCRUDRepository(db);
    this.queryRepo = new EntityQueryRepository(db);
    this.embeddingRepo = new EntityEmbeddingRepository(db);
    this.lifecycleRepo = new EntityLifecycleRepository(db);
    this.tagRepo = new EntityTagRepository(db);
  }

  // ────── CRUD (EntityCRUDRepository) ──────
  create(data: EntityCreateData): Promise<Entity> {
    return this.crudRepo.create(data);
  }
  createMany(data: EntityCreateData[]): Promise<Entity[]> {
    return this.crudRepo.createMany(data);
  }
  findById(id: string): Promise<Entity | null> {
    return this.crudRepo.findById(id);
  }
  findByIds(ids: string[]): Promise<Entity[]> {
    return this.crudRepo.findByIds(ids);
  }
  update(id: string, data: EntityUpdateData): Promise<Entity | null> {
    return this.crudRepo.update(id, data);
  }
  async delete(id: string): Promise<boolean> {
    return this.softDelete(id);
  }
  async softDelete(id: string): Promise<boolean> {
    const ok = await this.crudRepo.softDelete(id);
    // Index hygiene (contract §B3b): keep vec_entities.is_current in step
    // with the entity so KNN reads don't need to lean solely on their
    // own entities-join re-check. No-op (including on vec_entities absence)
    // when the entity had no embedding synced yet — see syncVecCurrentFlag.
    if (ok) {
      this.embeddingRepo.syncVecCurrentFlag(id);
    }
    return ok;
  }
  async restore(id: string): Promise<boolean> {
    const ok = await this.crudRepo.restore(id);
    if (ok) {
      this.embeddingRepo.syncVecCurrentFlag(id);
    }
    return ok;
  }
  validateEntity(
    data: EntityCreateData | EntityUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    return this.crudRepo.validateEntity(data);
  }

  // ────── Query (EntityQueryRepository) ──────
  findByType(
    type: string,
    options?: Omit<EntitySearchOptions, 'type'>
  ): Promise<Entity[]> {
    return this.queryRepo.findByType(type, options);
  }
  findByTypes(
    types: string[],
    options?: Omit<EntitySearchOptions, 'types'>
  ): Promise<Entity[]> {
    return this.queryRepo.findByTypes(types, options);
  }
  search(options: EntitySearchOptions): Promise<Entity[]> {
    return this.queryRepo.search(options);
  }
  findByProperty(key: string, value: any, type?: string): Promise<Entity[]> {
    return this.queryRepo.findByProperty(key, value, type);
  }
  findByProperties(
    properties: Record<string, any>,
    type?: string
  ): Promise<Entity[]> {
    return this.queryRepo.findByProperties(properties, type);
  }
  findSimilar(
    embedding: Buffer,
    threshold: number = 0.7,
    limit: number = 10
  ): Promise<Array<Entity & { similarity: number }>> {
    return this.queryRepo.findSimilar(embedding, threshold, limit);
  }
  countByType(type: string): Promise<number> {
    return this.queryRepo.countByType(type);
  }
  getEntityTypes(): Promise<string[]> {
    return this.queryRepo.getEntityTypes();
  }
  batchGetByIds(ids: string[], agent_scope?: AgentReadScope): Entity[] {
    return this.queryRepo.batchGetByIds(ids, agent_scope);
  }
  getTypesByIds(
    ids: readonly string[],
    agent_scope?: AgentReadScope
  ): Map<string, string> {
    return this.queryRepo.getTypesByIds(ids, agent_scope);
  }
  batchGetAgentCompanyVisible(
    ids: string[],
    agent_scope: AgentReadScope
  ): Entity[] {
    return this.queryRepo.batchGetAgentCompanyVisible(ids, agent_scope);
  }
  getAgentHiddenEmployerIds(
    ids: readonly string[],
    agent_scope: AgentReadScope
  ): Set<string> {
    return this.queryRepo.getAgentHiddenEmployerIds(ids, agent_scope);
  }
  entityExists(id: string): boolean {
    return this.queryRepo.entityExists(id);
  }

  // ────── Embedding (EntityEmbeddingRepository) ──────
  updateEmbeddingSync(id: string, embedding: Buffer): boolean {
    return this.embeddingRepo.updateEmbeddingSync(id, embedding);
  }
  updateEmbedding(id: string, embedding: Buffer): Promise<boolean> {
    return this.embeddingRepo.updateEmbedding(id, embedding);
  }
  batchUpdateEmbeddings(
    updates: Array<{ id: string; embedding: Buffer }>
  ): Promise<number> {
    return this.embeddingRepo.batchUpdateEmbeddings(updates);
  }
  updateEmbeddingFull(
    id: string,
    data: {
      embedding: Buffer;
      embeddingModel: string;
      embeddingVersion: string;
      embeddingDimensions: number;
    }
  ): boolean {
    return this.embeddingRepo.updateEmbeddingFull(id, data);
  }
  findWithEmbeddings(): Array<{
    id: string;
    embedding: Buffer;
    embedding_dimensions: number;
  }> {
    return this.embeddingRepo.findWithEmbeddings();
  }
  findWithoutEmbeddings(type?: string, limit: number = 100): Promise<Entity[]> {
    return this.embeddingRepo.findWithoutEmbeddings(type, limit);
  }
  findNeedingEmbeddings(options?: {
    entityTypes?: string[];
    limit?: number;
    includeRetries?: boolean;
  }): Promise<Entity[]> {
    return this.embeddingRepo.findNeedingEmbeddings(options);
  }
  getEmbeddingCoverage(entityTypes: string[]): Promise<{
    total: number;
    withEmbeddings: number;
    pending: number;
    failed: number;
    none: number;
  }> {
    return this.embeddingRepo.getEmbeddingCoverage(entityTypes);
  }
  updateEmbeddingStatus(
    id: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<boolean> {
    return this.embeddingRepo.updateEmbeddingStatus(id, status);
  }
  trackEmbeddingError(
    entityId: string,
    entityType: string,
    error: { message: string; stack?: string },
    attemptCount: number = 1
  ): Promise<void> {
    return this.embeddingRepo.trackEmbeddingError(
      entityId,
      entityType,
      error,
      attemptCount
    );
  }
  getEmbeddingMetrics(): Promise<{
    totalGenerated: number;
    totalFailed: number;
    failureRate: number;
    pendingCount: number;
  }> {
    return this.embeddingRepo.getEmbeddingMetrics();
  }
  getFailedEmbeddings(limit: number = 100): Promise<Entity[]> {
    return this.embeddingRepo.getFailedEmbeddings(limit);
  }

  // ────── Lifecycle (EntityLifecycleRepository) ──────
  findDeleted(type?: string): Promise<Entity[]> {
    return this.lifecycleRepo.findDeleted(type);
  }
  getVersions(id: string): Promise<Entity[]> {
    return this.lifecycleRepo.getVersions(id);
  }
  getEntityHistory(id: string): Promise<Entity[]> {
    return this.lifecycleRepo.getEntityHistory(id);
  }

  // ────── Tags (EntityTagRepository) ──────
  getTagsWithUsageCount(options?: {
    sortBy?: 'usage_count' | 'name';
    order?: 'ASC' | 'DESC';
    limit?: number;
  }): Array<Entity & { usage_count: number }> {
    return this.tagRepo.getTagsWithUsageCount(options);
  }
  searchTagsByName(options: {
    query: string;
    limit?: number;
  }): Array<Entity & { usage_count: number }> {
    return this.tagRepo.searchTagsByName(options);
  }
  getAvailableTags(options?: { search?: string; limit?: number }): string[] {
    return this.tagRepo.getAvailableTags(options);
  }
  getAvailableTagCount(search?: string): number {
    return this.tagRepo.getAvailableTagCount(search);
  }
}
