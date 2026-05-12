// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Privacy IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Privacy handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and applied
 * to systemHandlers, networkHandlers, analyticsHandlers, etc.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityServiceFacade } from '../../../services/kg/EntityServiceFacade';
import type { PostHogService } from '../../../services/kg/integrations/PostHogService';

export interface PrivacyHandlerServices {
  /** Raw database access — passed to lazily-constructed ConsentService,
   *  AuditLogService, TelemetryService, and SecureConfigService inside
   *  registerPrivacyHandlers. Presence is checked before each construction. */
  db: IDatabaseAccess | null;
  /** Entity CRUD facade — passed to ConsentService, AuditLogService, and
   *  TelemetryService constructors. Privacy services persist consent records,
   *  audit entries, and telemetry preferences as KG entities. */
  kgEntityService: EntityServiceFacade | null;
  /** PostHog analytics integration — forwarded to TelemetryService as the
   *  optional PostHog event sink (`postHogAnalyticsService ?? undefined`). When
   *  null, telemetry events are dropped while consent state is still tracked. */
  postHogAnalyticsService: PostHogService | null;
}
