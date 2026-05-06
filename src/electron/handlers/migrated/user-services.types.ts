// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the User IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the User handlers actually consume.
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

import type { UserService } from '../../../services/kg/UserService';
import type { UserEmailService } from '../../../services/kg/users/UserEmailService';

export interface UserHandlerServices {
  /** User service — backs `kg:user:getCurrent`, `kg:user:update`,
   *  `kg:user:getPreferences`, `kg:user:setPreference`,
   *  `kg:user:getOnboarding`, and `kg:user:updateOnboarding`. */
  kgUserService: UserService | null;
  /** User email service — backs `kg:user:getEmails`, `kg:user:addEmail`,
   *  `kg:user:updateEmail`, and `kg:user:removeEmail`. */
  kgUserEmailService: UserEmailService | null;
}
