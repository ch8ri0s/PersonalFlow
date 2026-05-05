// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Settings IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Settings handlers actually consume.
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
import type { NoteFileService } from '../../../services/kg/NoteFileService';

export interface SettingsHandlerServices {
  /** Raw database access — used by `kg:settings:exportDatabase` to issue
   *  a `wal_checkpoint(TRUNCATE)` PRAGMA before copying the DB file so the
   *  exported backup is consistent. */
  db: IDatabaseAccess | null;
  /** Settings service — backs every `kg:settings:*` channel (get/update/
   *  batchUpdate/delete/getAll/getDatabaseInfo/getEncryptionStatus,
   *  plus persisting `storage.notesPath` for changeNotesPath).
   *  Kept as `any | null` because tightening to the real `SettingsService`
   *  surfaces pre-existing call-site bugs (handler passes `userId` to
   *  `setSetting`, but `SettingOptions` declares `user_id`; and `params.value`
   *  arrives as `unknown` from the Zod union schema). Both are out-of-scope
   *  for this narrow-interface migration; tracked as a separate follow-up. */
  kgSettingsService: any;
  /** Note-file service — used by `kg:settings:getNotesPath`,
   *  `kg:settings:changeNotesPath` (updateNotesDir), and
   *  `kg:settings:showNotesFolder` (getNotesDir). */
  noteFileService: NoteFileService | null;
}
