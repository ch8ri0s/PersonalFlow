// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Connector IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the field the Connector handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and applied
 * to systemHandlers in src/electron/handlers/migrated/system-services.types.ts
 * and networkHandlers in
 * src/electron/handlers/migrated/network-services.types.ts.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Note: connector lifecycle/metadata calls go through the module-level
 * `connectorRegistry` singleton (src/services/kg/integrations/connectors),
 * not via the services aggregate, so no field is needed for the registry.
 */

import type { ConnectorAnalyticsService } from '../../../services/kg/integrations/connectors/ConnectorAnalyticsService';

export interface ConnectorHandlerServices {
  /** Connector analytics — used by `connector:get-analytics`,
   *  `connector:get-all-analytics`, `connector:get-health`,
   *  `connector:get-all-health`, `connector:get-recent-syncs`, and
   *  `connector:get-performance-trends` to surface sync history,
   *  health status, and performance trends per connector. */
  connectorAnalytics: ConnectorAnalyticsService | null;
}
