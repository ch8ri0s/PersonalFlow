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
import type { ConsentService } from '../../../services/kg/privacy/ConsentService';
import type { AuditLogService } from '../../../services/kg/privacy/AuditLogService';
import type { SecureConfigService } from '../../../services/kg/SecureConfigService';

export interface PrivacyHandlerServices {
  /**
   * Host ConsentService from ElectronAdapter.privacy — REQUIRED. Handlers must
   * not construct a second instance: when this is null every consent handler
   * throws `ConsentService not available: must be injected from composition
   * root`. Typed `| null` only because the legacy `Services` bag allows it.
   */
  consentService: ConsentService | null;
  /**
   * Host AuditLogService from ElectronAdapter.privacy — REQUIRED. Backs the
   * audit IPC handlers, the shared getters used by settings/export/AI provider
   * handlers, and TelemetryService construction. When null, those paths throw
   * `AuditLogService not available: must be injected from composition root`.
   */
  auditLogService: AuditLogService | null;
  /**
   * Host SecureConfigService — the one OPTIONAL privacy service. When null
   * (unit tests), the handler constructs and initializes a local
   * SecureConfigService from `db` for TelemetryService.
   */
  secureConfigService: SecureConfigService | null;
  /** Raw database access — used when lazily constructing TelemetryService. */
  db: IDatabaseAccess | null;
  /** Entity CRUD facade — passed to TelemetryService. */
  kgEntityService: EntityServiceFacade | null;
  /** PostHog analytics integration — forwarded to TelemetryService. */
  postHogAnalyticsService: PostHogService | null;
}
