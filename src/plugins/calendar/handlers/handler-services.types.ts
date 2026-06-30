// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow services interface for the calendar handler factory functions.
 *
 * If you add a field here, also update buildServicesAdapter() in
 * ../index.ts. This narrow interface replaces the previous
 * `as unknown as Services` adapter — every field the handlers consume is
 * type-checked at compile time, so missing-field bugs surface as TypeScript
 * errors instead of `undefined` at runtime.
 */

import type { CalendarSyncService } from '../../calendar-core/CalendarSyncService';
import type { CalendarAutoSyncScheduler } from '../services/CalendarAutoSyncScheduler';
import type { ICalendarConnector } from '../../calendar-core/types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { EntityType } from '../../../types/kg/entity.types';

/**
 * Minimal EntityService surface the calendar handlers consume.
 *
 * The calendar plugin only needs to look up the Gmail Integration entity
 * (single Google grant covers both Gmail and Calendar v3 read scopes), so
 * we deliberately keep this narrower than the full EntityService facade
 * to avoid breakage when unrelated EntityService methods evolve.
 */
export interface CalendarEntityServiceLike {
  queryEntities(
    filter: {
      type: EntityType;
      is_current?: boolean;
      properties?: Record<string, unknown>;
    },
    opts?: { limit?: number }
  ): Promise<ServiceResult<{ entities: Array<{ id: string }> }>>;
}

export interface CalendarHandlerServices {
  /** Provider-agnostic sync orchestrator — one pass per (account, calendar). */
  syncService: CalendarSyncService | null;
  /** Active connector for the only enabled provider (Google in v1). */
  connector: ICalendarConnector | null;
  /** Periodic auto-sync scheduler — null when the plugin is unloaded. */
  scheduler: CalendarAutoSyncScheduler | null;
  /** Used to check if the Google integration entity exists. */
  entityService: CalendarEntityServiceLike | null;
}
