// SPDX-License-Identifier: EUPL-1.2
import { IPCHandlerFactory } from './ipcHandlerFactory';
import type { HandlerGroupServices } from './handler-group-services.types';
import { logger } from '../../utils/logger';
import {
  handlerRepo,
  getSyncConflictRepository,
  getSyncStatusRepository,
} from './handlerRepoAccess';
import { ObservationRepository } from '../../repositories/ObservationRepository';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { ContactInteractionRepository } from '../../repositories/ContactInteractionRepository';
import { JobChangeHintSuppressionRepository } from '../../repositories/JobChangeHintSuppressionRepository';
import { FieldProvenanceRepository } from '../../repositories/FieldProvenanceRepository';
import { DuplicateGroupRepository } from '../../repositories/DuplicateGroupRepository';
import { JobChangeHintService } from '../../services/kg/workflows/JobChangeHintService';
import { KgJobChangeContextReader } from '../../services/kg/workflows/email-metadata/KgJobChangeContextReader';
import { ConflictResolutionService } from '../../services/kg/sync/ConflictResolutionService';
import { MergeFieldSelectionService } from '../../services/kg/workflows/merge/MergeFieldSelectionService';
import { registerEmailTagWorkflowHandlers } from './migrated/emailTagWorkflowHandlers';
import { registerProvenanceHandlers } from './migrated/provenanceHandlers';
import { registerStrengthHandlers } from './migrated/strengthHandlers';
import { RelationshipScoreRepository } from '../../repositories/RelationshipScoreRepository';
import { RelationshipScoreService } from '../../services/kg/relationship/RelationshipScoreService';
import { registerSyncConflictHandlers } from './migrated/syncConflictHandlers';
import { registerTimelineHandlers } from './migrated/timelineHandlers';
import { RecordTimelineRepository } from '../../repositories/RecordTimelineRepository';
import { RecordTimelineService } from '../../services/kg/records/RecordTimelineService';
import {
  registerPrivacyHandlers,
  getSharedAuditLogService,
} from './migrated/privacyHandlers';
import { registerExportHandlers } from './migrated/exportHandlers';
import {
  registerMergeFieldSelectionHandlers,
  type MergeFieldSelectionHandlerDependencies,
} from './migrated/mergeFieldSelectionHandlers';
import { registerExtensionIntentHandlers } from './migrated/kg-extension-intent';
import { registerSensitivityHandlers } from './migrated/sensitivityHandlers';
import { EntitySensitivityRepository } from '../../repositories/EntitySensitivityRepository';
import { EntitySensitivityService } from '../../services/kg/privacy/EntitySensitivityService';
import { NOOP_GRAPH_CHANGE_PORT } from '../../services/kg/graphChange';
import { areAllHidden } from '../../shared/hiddenSources';

/** The sources the email/calendar tag workflow reads (Gmail headers, calendar events). */
const EMAIL_TAG_WORKFLOW_SOURCES = ['gmail', 'calendar'] as const;

export function registerAndLog<TServices>(
  name: string,
  factory: IPCHandlerFactory,
  registerFn: (factory: IPCHandlerFactory, services: TServices) => void,
  services: TServices
): void {
  const beforeCount = factory.getMetrics().totalHandlers;
  registerFn(factory, services);
  const handlerCount = factory.getMetrics().totalHandlers - beforeCount;
  logger.info(`  ✓ ${name}: ${handlerCount} channels registered`);
}

export function registerMacosExtensionHandlers(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  const observationRepository = handlerRepo(
    services,
    (rm) => rm.getObservationRepository(),
    (db) => new ObservationRepository(db)
  );
  registerAndLog(
    'macOS extension intent handlers',
    factory,
    (f, s) =>
      registerExtensionIntentHandlers(f, {
        kgEntityService: s.kgEntityService,
        kgSearchService: s.kgSearchService,
        observationRepository,
      }),
    services
  );
}

export function registerEmailTagAndProvenanceHandlers(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  // AD-31 (Story 89.1): the workflow only reads hidden sources, so it is not
  // registered (nor its stores built) while both are hidden. Provenance and
  // strength below stay.
  if (!areAllHidden(EMAIL_TAG_WORKFLOW_SOURCES)) {
    const sharedContactInteractionRepo = handlerRepo(
      services,
      (rm) => rm.getContactInteractionRepository(),
      (db) => new ContactInteractionRepository(db)
    );
    const jobChangeSuppressionRepo = handlerRepo(
      services,
      (rm) => rm.getJobChangeHintSuppressionRepository(),
      (db) => new JobChangeHintSuppressionRepository(db)
    );
    const jobChangeHintService =
      services.db && services.suggestionRepository && jobChangeSuppressionRepo
        ? new JobChangeHintService({
            contextReader: new KgJobChangeContextReader(services.db),
            suggestionRepo: services.suggestionRepository,
            suppression: jobChangeSuppressionRepo,
          })
        : null;
    registerAndLog(
      'Email/calendar tag workflow handlers',
      factory,
      (f, s) =>
        registerEmailTagWorkflowHandlers(f, {
          kgEntityService: s.kgEntityService,
          kgSearchService: s.kgSearchService,
          kgRelationshipService: s.kgRelationshipService,
          suggestionRepository: s.suggestionRepository,
          pluginRegistry: s.pluginRegistry,
          contactInteractionRepository: sharedContactInteractionRepo,
          jobChangeHintService,
        }),
      services
    );
  }

  if (services.db) {
    const fieldProvenanceRepo =
      handlerRepo(
        services,
        (rm) => rm.getFieldProvenanceRepository(),
        (db) => new FieldProvenanceRepository(db)
      ) ?? new FieldProvenanceRepository(services.db);
    registerProvenanceHandlers(factory, {
      kgProvenanceService: {
        getByEntity: async (entityId) => {
          try {
            return {
              success: true,
              data: fieldProvenanceRepo.getByEntity(entityId),
            };
          } catch (error) {
            return {
              success: false,
              error: error instanceof Error ? error.message : String(error),
            };
          }
        },
      },
    });
  } else {
    registerProvenanceHandlers(factory, {});
  }

  // Story 11.2: kg:strength:* (relationship strength score).
  const scoreRepo = handlerRepo(
    services,
    (rm) => rm.getRelationshipScoreRepository(),
    (db) => new RelationshipScoreRepository(db)
  );
  registerStrengthHandlers(
    factory,
    scoreRepo
      ? {
          relationshipScoreService: new RelationshipScoreService({
            repository: scoreRepo,
          }),
        }
      : {}
  );
}

export function registerSyncConflictHandlerGroup(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  const before = factory.getMetrics().totalHandlers;
  const db = services.db;
  if (db) {
    const syncConflictRepo = getSyncConflictRepository(services);
    const syncStatusRepo = getSyncStatusRepository(services);
    if (!syncConflictRepo || !syncStatusRepo) {
      registerSyncConflictHandlers(factory, {});
    } else {
      const sourceRecordRepo =
        handlerRepo(
          services,
          (rm) => rm.getContactSourceRecordRepository(),
          (d) => new ContactSourceRecordRepository(d)
        ) ?? new ContactSourceRecordRepository(db);
      const observationRepo =
        handlerRepo(
          services,
          (rm) => rm.getObservationRepository(),
          (d) => new ObservationRepository(d)
        ) ?? new ObservationRepository(db);
      registerSyncConflictHandlers(factory, {
        syncConflictRepository: syncConflictRepo,
        conflictResolutionService: new ConflictResolutionService({
          conflictRepo: syncConflictRepo,
          statusRepo: syncStatusRepo,
          sourceRecordRepo,
          observationRepo,
          db,
        }),
      });
    }
  } else {
    registerSyncConflictHandlers(factory, {});
  }
  const count = factory.getMetrics().totalHandlers - before;
  logger.info(`  ✓ Sync conflict handlers: ${count} channels registered`);
}

/**
 * Story 11-3: `kg:timeline:get`. The read model needs only the db; without one
 * the channel still registers and answers SERVICE_UNAVAILABLE.
 */
export function registerTimelineHandlerGroup(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  const repo = handlerRepo(
    services,
    (rm) => rm.getRecordTimelineRepository(),
    (db) => new RecordTimelineRepository(db)
  );
  registerAndLog('Timeline handlers', factory, registerTimelineHandlers, {
    recordTimelineService: repo ? new RecordTimelineService(repo) : null,
  });
}

export function registerPrivacyAndExportHandlers(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  registerAndLog(
    'Privacy handlers',
    factory,
    registerPrivacyHandlers,
    services
  );
  registerAndLog(
    'Export handlers',
    factory,
    (f, s) => registerExportHandlers(f, s, getSharedAuditLogService()),
    services
  );

  if (services.db) {
    const mergeFieldSelectionDeps: MergeFieldSelectionHandlerDependencies = {
      duplicateGroupRepo:
        handlerRepo(
          services,
          (rm) => rm.getDuplicateGroupRepository(),
          (db) => new DuplicateGroupRepository(db)
        ) ?? new DuplicateGroupRepository(services.db),
      mergeFieldSelectionService: new MergeFieldSelectionService(),
    };
    registerAndLog(
      'Merge field selection handlers',
      factory,
      (f, s) =>
        registerMergeFieldSelectionHandlers(f, s, mergeFieldSelectionDeps),
      services
    );
  }
}

/**
 * Story 72.1: `kg:sensitivity:*` — the renderer-only write path for the
 * "Keep private from AI assistants" flag. The service audits through the
 * host AuditLogService (same connection, so flag + audit commit together)
 * and announces through the composition root's GraphChangePort. Without a
 * db the channels still register and answer SERVICE_UNAVAILABLE.
 */
export function registerSensitivityHandlerGroup(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  const repository = handlerRepo(
    services,
    (rm) => rm.getEntitySensitivityRepository(),
    (db) => new EntitySensitivityRepository(db)
  );
  registerAndLog('Sensitivity handlers', factory, registerSensitivityHandlers, {
    entitySensitivityService:
      services.db && repository
        ? new EntitySensitivityService({
            db: services.db,
            repository,
            auditLogService: services.auditLogService,
            graphChangePort: services.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT,
          })
        : null,
  });
}
