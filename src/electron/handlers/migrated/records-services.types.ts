// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the typed-records IPC handlers (slice 1a).
 * Each member is optional: a missing service answers SERVICE_UNAVAILABLE.
 */
import type { AttributeDefinitionService } from '../../../services/kg/records/AttributeDefinitionService';
import type { AttributeValueService } from '../../../services/kg/records/AttributeValueService';
import type { FieldHistoryService } from '../../../services/kg/records/FieldHistoryService';
import type { RecordsQueryService } from '../../../services/kg/records/RecordsQueryService';
import type { SavedViewService } from '../../../services/kg/records/SavedViewService';

export interface RecordsHandlerServices {
  attributeDefinitions?: Pick<
    AttributeDefinitionService,
    'list' | 'create' | 'upsertOption'
  > | null;
  attributeValues?: Pick<AttributeValueService, 'setValues'> | null;
  recordsQuery?: Pick<RecordsQueryService, 'query'> | null;
  savedViews?: Pick<SavedViewService, 'list' | 'create' | 'update'> | null;
  fieldHistory?: Pick<FieldHistoryService, 'forField'> | null;
}
