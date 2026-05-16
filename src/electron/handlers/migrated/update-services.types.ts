// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Update IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ fields from src/types/serviceManager.ts) with a typed interface
 * containing only the single field this handler actually consumes.
 *
 * Field name matches the corresponding `Services` property exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 8 (final main-folder handler).
 */

import type { SettingsService } from '../../../services/kg/SettingsService';

export interface UpdateHandlerServices {
  /**
   * SettingsService — used by `wireAutoUpdateSetting` to read the
   * `auto_update_enabled` user preference (`getSetting`) and to subscribe
   * to subsequent changes (`subscribeToSetting`) so the auto-updater
   * configuration tracks the user's choice.
   */
  kgSettingsService: SettingsService | null;
}
