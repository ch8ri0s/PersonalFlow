// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition of the typed-records IPC handlers (ADR-0047 / ADR-0048,
 * slice 1a). Builds the records specialists over the shared `db` handle and
 * adapts their AD-28 `GraphChangeSink` onto `broadcastKgChange`, so the
 * services stay free of Electron imports and emit only after commit.
 */
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { IPCHandlerFactory } from './ipcHandlerFactory';
import type { HandlerGroupServices } from './handler-group-services.types';
import { registerAndLog } from './registerHandlerGroups';
import { broadcastKgChange } from './utils/kgChangeBroadcast';
import { registerRecordsHandlers } from './migrated/recordsHandlers';
import type { RecordsHandlerServices } from './migrated/records-services.types';
import { AttributeDefinitionRepository } from '../../repositories/AttributeDefinitionRepository';
import { EntityAttributeValueRepository } from '../../repositories/EntityAttributeValueRepository';
import { ObservationRepository } from '../../repositories/ObservationRepository';
import { RecordQueryRepository } from '../../repositories/RecordQueryRepository';
import { SavedViewRepository } from '../../repositories/SavedViewRepository';
import { AttributeDefinitionService } from '../../services/kg/records/AttributeDefinitionService';
import { AttributeValueService } from '../../services/kg/records/AttributeValueService';
import { FieldHistoryService } from '../../services/kg/records/FieldHistoryService';
import { RecordsQueryService } from '../../services/kg/records/RecordsQueryService';
import { SavedViewService } from '../../services/kg/records/SavedViewService';
import type { GraphChangeSink } from '../../services/kg/records/records.types';

/** Electron adapter for the AD-28 port: one `kg:change` per entity id. */
export const kgChangeSink: GraphChangeSink = {
  emit(change) {
    for (const entityId of change.entity_ids) {
      broadcastKgChange({
        entityType: change.entity_type,
        operation: change.operation,
        entityId,
      });
    }
  },
};

export function buildRecordsServices(
  db: IDatabaseAccess,
  changes: GraphChangeSink
): RecordsHandlerServices {
  const definitions = new AttributeDefinitionRepository(db);
  const values = new EntityAttributeValueRepository(db);
  const observations = new ObservationRepository(db);
  const records = new RecordQueryRepository(db);
  return {
    attributeDefinitions: new AttributeDefinitionService({ db, definitions }),
    attributeValues: new AttributeValueService({
      db,
      definitions,
      values,
      observations,
      records,
      changes,
    }),
    recordsQuery: new RecordsQueryService({ definitions, values, records }),
    savedViews: new SavedViewService({
      definitions,
      views: new SavedViewRepository(db),
    }),
    fieldHistory: new FieldHistoryService({ observations }),
  };
}

export function registerRecordsHandlerGroup(
  factory: IPCHandlerFactory,
  services: HandlerGroupServices
): void {
  const records = services.db
    ? buildRecordsServices(services.db, kgChangeSink)
    : {};
  registerAndLog(
    'Typed records handlers',
    factory,
    registerRecordsHandlers,
    records
  );
}
