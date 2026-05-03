// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Activity IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Activity handlers actually consume.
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

import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import type { PluginRegistry } from '../../../plugins/core/PluginRegistry';

export interface ActivityHandlerServices {
  /** Workflow activity tracker — used by `activity:getActive`,
   *  `activity:getRecent`, `activity:cancel`, and `activity:retry` to read
   *  active/recent activities, cancel/retry them, and to emit progress events
   *  forwarded to the renderer via the `activity:progress` IPC channel. */
  activityRegistryService: ActivityRegistryService | null;

  /** Plugin registry — used by `activity:retry` to look up the Gmail plugin
   *  via `getConnector('gmail')` and re-invoke its scan service when retrying
   *  a failed `gmail_scan` workflow. */
  pluginRegistry: PluginRegistry | null;
}
