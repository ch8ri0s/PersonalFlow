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

export interface CalendarHandlerServices {
  /** Multi-provider dispatch: list accounts/calendars, sync, probe status. */
  coordinator: CalendarSyncCoordinator | null;
  /** Periodic auto-sync scheduler — null when the plugin is unloaded. */
  scheduler: CalendarAutoSyncScheduler | null;
  /**
   * Broadcast a `kg:change` to the renderer (wired from
   * `ctx.electron.sendToRenderer` by the plugin). Called after a manual
   * `calendar:syncNow` that touched data, mirroring the scheduler-path
   * broadcast in ../index.ts so contact lists refresh. Null when unavailable.
   */
  broadcastKgChange:
    | ((payload: {
        entityType: string;
        operation: string;
        entityId: string;
      }) => Promise<void>)
    | null;
}
