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
import type { AgentHostGrantService } from '../../../services/kg/privacy/AgentHostGrantService';

export interface PrivacyHandlerServices {
  /**
   * Host ConsentService from ElectronAdapter.privacy — required.
   * Handlers must not construct a second instance.
   */
  consentService: ConsentService | null;
  /**
   * Host AuditLogService from ElectronAdapter.privacy — required for audit
   * IPC and shared getters used by settings/export/AI provider handlers.
   */
  auditLogService: AuditLogService | null;
  /**
   * Host SecureConfigService — preferred for TelemetryService construction.
   * When null (unit tests), TelemetryService builds a local SecureConfigService.
   */
  secureConfigService: SecureConfigService | null;
  /** Raw database access — used when lazily constructing TelemetryService. */
  db: IDatabaseAccess | null;
  /** Entity CRUD facade — passed to TelemetryService. */
  kgEntityService: EntityServiceFacade | null;
  /** PostHog analytics integration — forwarded to TelemetryService. */
  postHogAnalyticsService: PostHogService | null;
  /**
   * Story 71.3: the single per-host grant writer. `agent_host` grant /
   * revoke and the two grant channels route here. Absent → those channels
   * answer SERVICE_UNAVAILABLE.
   */
  agentHostGrantService?: AgentHostGrantService | null;
}
