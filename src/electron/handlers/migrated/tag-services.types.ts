// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Tag IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the field the Tag handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and applied
 * to systemHandlers in src/electron/handlers/migrated/system-services.types.ts.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';

export interface TagHandlerServices {
  /** Raw database access — used to construct an `EntityRepository` inside
   *  `tag:list` for the `getTagsWithUsageCount` query that joins entities
   *  with their active `tagged_with` relations. */
  db: IDatabaseAccess | null;
}
