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
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AgentHostGrantService } from '../../../services/kg/privacy/AgentHostGrantService';

export interface SettingsHandlerServices {
  /** Database access — used by `kg:settings:exportDatabase` (Story 6-3 AC4)
   *  to checkpoint the WAL before copying the database file. Optional so
   *  callers that never export need not pass it; a missing db fails the
   *  export instead of copying a file that may lack recent writes. */
  db?: IDatabaseAccess | null;
  /** Settings service — backs every `kg:settings:*` channel (get/update/
   *  delete/getAll/getDatabaseInfo/getEncryptionStatus,
   *  plus persisting `storage.notesPath` for changeNotesPath).
   *  Typed as the real `SettingsService` (== `SettingsServiceFacade`) so
   *  call-site signature drift (e.g. `setSetting` takes a single
   *  `SettingOptions` object with a `user_id` field, not positional args
   *  or a `userId` field) is caught at compile time. Matches the narrow-
   *  interface pattern used by `update-services.types.ts`,
   *  `system-services.types.ts`, and `ai-services.types.ts`. */
  kgSettingsService: SettingsService | null;
  /** Note-file service — used by `kg:settings:getNotesPath`,
   *  `kg:settings:changeNotesPath` (updateNotesDir), and
   *  `kg:settings:showNotesFolder` (getNotesDir). */
  noteFileService: NoteFileService | null;
  /**
   * Story 71.3 (decision A): when an `mcp_enabled` write persists as on and
   * no `legacy-unnamed` grant exists, the handler calls
   * `enableLegacyOnAgentAccess()` — its only use of this service.
   * Story 92.5: the assistant connect handler (same services) calls
   * `connectHost()` only; Story 92.7's approve handler also reads
   * `loadState()` (it approves only a waiting or enabled host).
   * Story 92.8: the revoke handler calls `revokeHost()` (after `loadState()`
   * shows the host is not already revoked).
   */
  agentHostGrantService?: Pick<
    AgentHostGrantService,
    'enableLegacyOnAgentAccess' | 'connectHost' | 'loadState' | 'revokeHost'
  > | null;
}
