// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Navigation IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Navigation handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * extended in PRs #268/#269/#270 for the Phase 3.1 pilot handlers.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 */

import type { NavigationTrackingService } from '../../../services/kg/NavigationTrackingService';

export interface NavigationHandlerServices {
  /** Navigation tracking service — backs all `navigation:*` channels
   *  (trackVisit, getRecent, getFrequent, clearHistory, removeEntry). */
  navigationTrackingService: NavigationTrackingService | null;
}
