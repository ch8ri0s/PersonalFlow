// SPDX-License-Identifier: EUPL-1.2
/**
 * Sync service type definitions.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

// Sync service types
export interface SyncService extends BaseService {
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: number | null;
  syncNow(): Promise<ServiceResult<boolean>>;
  enableAutoSync(interval: number): void;
  disableAutoSync(): void;
}
