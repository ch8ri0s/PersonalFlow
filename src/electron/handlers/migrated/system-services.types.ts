// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the System IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the System handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { SearchService } from '../../../services/kg/SearchService.types';
import type { IntelligenceServiceFacade } from '../../../services/kg/IntelligenceServiceFacade';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { UserService } from '../../../services/kg/UserService';
import type { EntityProjectionService } from '../../../services/kg/EntityProjectionService';

export interface SystemHandlerServices {
  /** Raw database access — used for the dedicated Company + contact_count
   *  SQL query in `kg:entity:getByType` that EntityQueryBuilder can't express. */
  db: IDatabaseAccess | null;
  /** Entity CRUD/query facade — used by `kg:entity:getByType` (queryEntities)
   *  and the `kg:system:isReady` core-readiness check. */
  kgEntityService: EntityService | null;
  /** Relationship facade — presence-checked by `kg:system:isReady`. */
  kgRelationshipService: RelationshipService | null;
  /** Search facade — presence-checked by `kg:system:isReady`. */
  kgSearchService: SearchService | null;
  /** Intelligence facade — presence-checked by `kg:system:isReady`. */
  kgIntelligenceService: IntelligenceServiceFacade | null;
  /** Settings service — presence-checked by `kg:system:isReady`. */
  kgSettingsService: SettingsService | null;
  /** User service — presence-checked by `kg:system:isReady`. */
  kgUserService: UserService | null;
  /** Entity projection service — projects raw Contact/Company entities into
   *  frontend-ready shapes inside `kg:entity:getByType`. */
  entityProjectionService: EntityProjectionService | null;
}
