// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the iMessage IPC handler factory.
 *
 * Mirrors MacContactHandlerServices: only the fields the handlers actually
 * consume are listed, so missing-field bugs surface at compile time. If you add
 * a field, update both this interface and buildServicesAdapter() in
 * src/plugins/imessage/index.ts.
 */
import type { IMessageSyncService } from '../services/IMessageSyncService';
import type { IMessageAutoSyncScheduler } from '../services/IMessageAutoSyncScheduler';

export interface IMessageHandlerServices {
  /** Facade for status, discovery sync, and suggestion accept/ignore. */
  syncService: IMessageSyncService | null;
  /** Periodic discovery scheduler; null when disabled. */
  autoSyncScheduler: IMessageAutoSyncScheduler | null;
  /** Opens the macOS Full Disk Access settings pane (no-op off macOS). */
  openFullDiskAccessSettings: (() => Promise<void>) | null;
}
