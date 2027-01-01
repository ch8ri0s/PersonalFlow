// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation repository facade — composes five focused sub-
 * repositories and forwards every method on the legacy
 * `RelationRepository` public surface.
 *
 * Phase 2.6 split — replaces the 1180-LOC monolithic
 * `RelationRepository` class. The legacy module path
 * (`src/repositories/RelationRepository.ts`) is reduced to a one-line
 * re-export shim so existing call sites and the `RepositoryManager`
 * instantiation resolve unchanged. Behaviour, signatures, helpers,
 * and SQL are preserved verbatim across the split.
 */

import { BaseRepository } from '../BaseRepository';
import type {
  IRelationRepository,
  Relation,
  RelationCreateData,
  RelationUpdateData,
  RelationSearchOptions,
  RelationEdge,
  ContactPersonRelation,
  EntityWithRelations,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import { RelationCRUDRepository } from './RelationCRUDRepository';
import { RelationQueryRepository } from './RelationQueryRepository';
import { RelationGraphRepository } from './RelationGraphRepository';
import { RelationBatchRepository } from './RelationBatchRepository';
import { RelationStatsRepository } from './RelationStatsRepository';

export class RelationRepositoryFacade
  extends BaseRepository<Relation, RelationCreateData, RelationUpdateData>
  implements IRelationRepository
{
  private readonly crudRepo: RelationCRUDRepository;
  private readonly queryRepo: RelationQueryRepository;
  private readonly graphRepo: RelationGraphRepository;
  private readonly batchRepo: RelationBatchRepository;
  private readonly statsRepo: RelationStatsRepository;

  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
    this.crudRepo = new RelationCRUDRepository(db);
    this.queryRepo = new RelationQueryRepository(db);
    this.graphRepo = new RelationGraphRepository(db);
    this.batchRepo = new RelationBatchRepository(db);
    this.statsRepo = new RelationStatsRepository(db);
  }

  // ────── CRUD (RelationCRUDRepository) ──────
  create(data: RelationCreateData): Promise<Relation> {
    return this.crudRepo.create(data);
  }
  createMany(data: RelationCreateData[]): Promise<Relation[]> {
    return this.crudRepo.createMany(data);
  }
  findById(id: string): Promise<Relation | null> {
    return this.crudRepo.findById(id);
  }
  findByIds(ids: string[]): Promise<Relation[]> {
    return this.crudRepo.findByIds(ids);
  }
  update(id: string, data: RelationUpdateData): Promise<Relation | null> {
    return this.crudRepo.update(id, data);
  }
  delete(id: string): Promise<boolean> {
    return this.crudRepo.delete(id);
  }
  softDelete(id: string): Promise<boolean> {
    return this.crudRepo.softDelete(id);
  }
  restore(id: string): Promise<boolean> {
    return this.crudRepo.restore(id);
  }
  validateRelation(
    data: RelationCreateData | RelationUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    return this.crudRepo.validateRelation(data);
  }

  // ────── Query (RelationQueryRepository) ──────
  findByEntityId(
    entityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>
  ): Promise<Relation[]> {
    return this.queryRepo.findByEntityId(entityId, options);
  }
  findFromEntity(
    fromEntityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id'>
  ): Promise<Relation[]> {
    return this.queryRepo.findFromEntity(fromEntityId, options);
  }
  findToEntity(
    toEntityId: string,
    options?: Omit<RelationSearchOptions, 'to_entity_id'>
  ): Promise<Relation[]> {
    return this.queryRepo.findToEntity(toEntityId, options);
  }
  findByType(
    relationType: string,
    options?: Omit<RelationSearchOptions, 'relation_type'>
  ): Promise<Relation[]> {
    return this.queryRepo.findByType(relationType, options);
  }
  findByTypes(
    relationTypes: string[],
    options?: Omit<RelationSearchOptions, 'relation_types'>
  ): Promise<Relation[]> {
    return this.queryRepo.findByTypes(relationTypes, options);
  }
  search(options: RelationSearchOptions): Promise<Relation[]> {
    return this.queryRepo.search(options);
  }
  queryRelations(options: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    is_current?: boolean;
    // Mirror the layer below (RelationQueryRepository): return current AND
    // lifecycle-ended rows (is_current column 0) so career-history dedup sees a
    // stint rotated away by endRelation.
    includeEnded?: boolean;
    limit?: number;
    offset?: number;
  }): Relation[] {
    return this.queryRepo.queryRelations(options);
  }
  getEntityRelationsByDirection(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both',
    agent_scope?: AgentReadScope
  ): Relation[] {
    return this.queryRepo.getEntityRelationsByDirection(
      entityId,
      direction,
      agent_scope
    );
  }
  relationExists(from: string, to: string, type: string): boolean {
    return this.queryRepo.relationExists(from, to, type);
  }
  getGraphEdgesForEntities(
    entityIds: string[],
    limit?: number
  ): RelationEdge[] {
    return this.queryRepo.getGraphEdgesForEntities(entityIds, limit);
  }
  listPersonRelationsForContact(contactId: string): ContactPersonRelation[] {
    return this.queryRepo.listPersonRelationsForContact(contactId);
  }
  findUserEntityId(): string | null {
    return this.queryRepo.findUserEntityId();
  }
  findKnownPersonallyMarker(
    contactId: string
  ): { id: string; from_entity_id: string; is_current: boolean } | null {
    return this.queryRepo.findKnownPersonallyMarker(contactId);
  }

  // ────── Graph (RelationGraphRepository) ──────
  findBetweenEntities(
    entityId1: string,
    entityId2: string,
    bidirectional: boolean = true
  ): Promise<Relation[]> {
    return this.graphRepo.findBetweenEntities(
      entityId1,
      entityId2,
      bidirectional
    );
  }
  getEntityNetwork(
    entityId: string,
    depth: number = 1,
    relationTypes?: string[]
  ): Promise<EntityWithRelations[]> {
    return this.graphRepo.getEntityNetwork(entityId, depth, relationTypes);
  }
  traverseFromEntity(
    entityId: string,
    relationTypes?: string[],
    depth: number = 3,
    visited?: Set<string>
  ): Promise<Array<{ path: string[]; relation: Relation; depth: number }>> {
    return this.graphRepo.traverseFromEntity(
      entityId,
      relationTypes,
      depth,
      visited
    );
  }
  findShortestPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 5
  ): Promise<Relation[] | null> {
    return this.graphRepo.findShortestPath(fromEntityId, toEntityId, maxDepth);
  }

  // ────── Batch (RelationBatchRepository) ──────
  batchCountRelatedEntities(
    entityIds: string[],
    relatedEntityType: string
  ): Promise<Map<string, number>> {
    return this.batchRepo.batchCountRelatedEntities(
      entityIds,
      relatedEntityType
    );
  }
  fetchRelationChunk(
    entityIds: string[],
    relationTypes?: string[]
  ): Record<string, Relation[]> {
    return this.batchRepo.fetchRelationChunk(entityIds, relationTypes);
  }
  batchGetRelationsForEntities(entityIds: string[]): Map<string, Relation[]> {
    return this.batchRepo.batchGetRelationsForEntities(entityIds);
  }
  findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Set<string> {
    return this.batchRepo.findToEntityIdsByFromIds(fromEntityIds, relationType);
  }
  findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): string[] {
    return this.batchRepo.findOrphanedEntityIds(
      candidateEntityIds,
      relationType
    );
  }

  // ────── Stats / lifecycle (RelationStatsRepository) ──────
  findDeleted(entityId?: string): Promise<Relation[]> {
    return this.statsRepo.findDeleted(entityId);
  }
  deleteAllForEntity(entityId: string): Promise<number> {
    return this.statsRepo.deleteAllForEntity(entityId);
  }
  countByEntity(entityId: string): Promise<number> {
    return this.statsRepo.countByEntity(entityId);
  }
  countByType(relationType: string): Promise<number> {
    return this.statsRepo.countByType(relationType);
  }
  getRelationTypes(): Promise<string[]> {
    return this.statsRepo.getRelationTypes();
  }
  existsBetween(
    fromEntityId: string,
    toEntityId: string,
    relationType?: string
  ): Promise<boolean> {
    return this.statsRepo.existsBetween(fromEntityId, toEntityId, relationType);
  }
  getRelationshipStats(entityId: string): {
    total: number;
    byType: Record<string, number>;
    incoming: number;
    outgoing: number;
  } {
    return this.statsRepo.getRelationshipStats(entityId);
  }
  getBidirectionalCountByType(
    entityId: string
  ): Array<{ relation_type: string; count: number }> {
    return this.statsRepo.getBidirectionalCountByType(entityId);
  }
  getSecondDegreeConnectionCount(entityId: string): number {
    return this.statsRepo.getSecondDegreeConnectionCount(entityId);
  }
}
