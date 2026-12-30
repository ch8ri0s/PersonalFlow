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
export {
  GraphConnectionRepository,
  type ConnectionDegreeStats,
  type DegreeConnection,
  type DegreeConnectionResult,
  type DegreeConnectionOptions,
} from './GraphConnectionRepository';
export { OfflineQueueRepository } from './OfflineQueueRepository';
export {
  GapRollupRepository,
  type GapRollupContactRow,
  type GapRollupInteractionRow,
  type GapRollupNoteRow,
} from './GapRollupRepository';
export {
  IntroPathRepository,
  type IntroPathEdgeRow,
  type IntroPathRecencyRow,
} from './relation/IntroPathRepository';
export {
  CrmSummaryRepository,
  type CrmSummaryTagCount,
} from './CrmSummaryRepository';
export {
  ContactPhoneRepository,
  type ContactPhoneRow,
  type ContactEntityRow,
} from './ContactPhoneRepository';
export {
  ContactEmailRepository,
  type ContactEmailRow,
} from './ContactEmailRepository';
export {
  GapDispositionRepository,
  type MergeAncestorRow,
  type RelationWriteRow,
} from './GapDispositionRepository';
export {
  ContactRelationRepository,
  HydrationRow,
} from './ContactRelationRepository';

// Manager
export { RepositoryManager } from './RepositoryManager';
export { SyncConflictRepository } from './SyncConflictRepository';
export { SyncStatusRepository } from './SyncStatusRepository';
// Typed records (ADR-0047)
export { AttributeDefinitionRepository } from './AttributeDefinitionRepository';
export { EntityAttributeValueRepository } from './EntityAttributeValueRepository';
export { RecordQueryRepository } from './RecordQueryRepository';
export { SavedViewRepository } from './SavedViewRepository';
export { EntitySensitivityRepository } from './EntitySensitivityRepository';
export { AgentHostGrantRepository } from './AgentHostGrantRepository';
export { AgentScopeRepository } from './AgentScopeRepository';
export { AgentActivityRepository } from './AgentActivityRepository';
