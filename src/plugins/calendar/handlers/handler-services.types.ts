// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow services interface for the calendar handler factory functions.
 *
 * If you add a field here, also update `buildServicesAdapter()` in
 * ../index.ts. Handlers depend only on the provider-agnostic
 * {@link CalendarSyncCoordinator} (accounts, calendars, sync, connection
 * probe) plus the scheduler — never on a specific connector or a hardcoded
 * `provider: 'gmail'` entity lookup.
 */

import type { CalendarSyncCoordinator } from '../../calendar-core/CalendarSyncCoordinator';
import type { CalendarAutoSyncScheduler } from '../services/CalendarAutoSyncScheduler';
import type { GraphChangePort } from '../../../services/kg/graphChange/GraphChangePort';

export interface CalendarHandlerServices {
  /** Multi-provider dispatch: list accounts/calendars, sync, probe status. */
  coordinator: CalendarSyncCoordinator | null;
  /** Periodic auto-sync scheduler — null when the plugin is unloaded. */
  scheduler: CalendarAutoSyncScheduler | null;
  /**
   * The host's graph-change port (`PluginContext.graphChangePort`, AD-28).
   * A manual `calendar:syncNow` that touched data announces contacts through
   * it, like the scheduler path in ../index.ts. Null when the plugin is
   * unloaded.
   */
  graphChangePort: GraphChangePort | null;
}
