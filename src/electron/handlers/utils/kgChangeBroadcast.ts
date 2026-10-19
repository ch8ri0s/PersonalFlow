// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared `kg:change` broadcast helper.
 *
 * Renderer-side `UnifiedDataSubscriptionManager` listens on `kg:change`
 * and feeds the result into `UnifiedDataFacade`'s cache invalidator —
 * any mutation that should refresh live list views (contact list,
 * graph view, dashboard widgets, etc.) must emit one of these events.
 *
 * Before this helper landed, callers reached for
 * `getMainWindow()?.webContents.send('kg:change', { ... })` directly,
 * which led to drift: at least one caller used `action` where the
 * canonical `Change` type expects `operation`, and the result was a
 * silent no-op (the renderer ignored the malformed payload). Centralising
 * the broadcast here gives one place to keep the field shape in sync
 * with `src/renderer/src/services/unifiedData/UnifiedDataFacade.types.ts`.
 *
 * Privacy / safety:
 * - `entityType` MUST be lowercase to match the renderer cache keys.
 *   The helper lowercases automatically; callers can pass either.
 * - Broadcast is fire-and-forget. The helper logs failures at `warn`
 *   level but never throws — a broken renderer must not roll back the
 *   underlying mutation.
 */
import { getMainWindow } from '../../windowManager';
import { logger } from '../../../utils/logger';

/**
 * Payload shape — mirrors `Change` from
 * `src/renderer/src/services/unifiedData/UnifiedDataFacade.types.ts`.
 *
 * Note: kept loose-typed on `entityType` (any string) so this helper
 * can stay in the main-process module graph without pulling renderer
 * types. The lowercase normalisation enforces the cache-key contract.
 */
export interface KgChangeEvent {
  entityType: string;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
  /**
   * Story 80.1 (AD-28): ids merged by the coalescing `GraphChangePort`
   * adapter. `entityId` stays the first of them for single-id listeners.
   */
  entityIds?: string[];
}

/**
 * Broadcast a single `kg:change` event to the renderer. Lowercases
 * `entityType` before sending. No-op (with a warn log) if the main
 * window is destroyed or the send call throws.
 */
export function broadcastKgChange(event: KgChangeEvent): void {
  const window = getMainWindow();
  if (!window || window.isDestroyed()) {
    return;
  }
  const payload: KgChangeEvent = {
    entityType: event.entityType.toLowerCase(),
    operation: event.operation,
    entityId: event.entityId,
    ...(event.entityIds ? { entityIds: event.entityIds } : {}),
  };
  try {
    window.webContents.send('kg:change', payload);
  } catch (error) {
    logger.warn('kg:change broadcast failed', {
      payload,
      error: (error as Error).message,
    });
  }
}
