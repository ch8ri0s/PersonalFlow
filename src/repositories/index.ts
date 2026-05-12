// SPDX-License-Identifier: EUPL-1.2
/**
 * Repository Module Exports
 * Provides clean exports for all repository interfaces and implementations
 */

// Base repository
export { BaseRepository } from './BaseRepository';

// Interfaces
export { IRepository } from './interfaces/IRepository';
export {
  IEntityRepository,
  Entity,
  EntityData,
  EntityCreateData,
  EntityUpdateData,
  EntitySearchOptions,
} from './interfaces/IEntityRepository';
export {
  IRelationRepository,
  Relation,
  RelationData,
  RelationCreateData,
  RelationUpdateData,
  RelationSearchOptions,
  EntityWithRelations,
} from './interfaces/IRelationRepository';

// Implementations
export { EntityRepository } from './EntityRepository';
export { RelationRepository } from './RelationRepository';

// Observation & CRDT repositories
export {
  ObservationRepository,
  type ObservationCreateData,
  type CrdtObservation,
  type StoredObservation,
} from './ObservationRepository';
export {
  SourceCursorRepository,
  type SourceCursor,
  type SourceCursorKey,
} from './SourceCursorRepository';
export {
  EntityFieldProvenanceRepository,
  type FieldProvenance,
} from './EntityFieldProvenanceRepository';

// Manager
export { RepositoryManager } from './RepositoryManager';
