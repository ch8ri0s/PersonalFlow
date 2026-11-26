// SPDX-License-Identifier: EUPL-1.2
/**
 * The sealed one-shot startup backfills, started once the IPC handlers are
 * registered (DW-349). Both are fire-and-forget and never reject:
 *
 * - Story 62.1 — grandfather integrations that were already connected before
 *   consent-on-activation existed (`startConsentBackfill`). Uses the host
 *   ConsentService from the Services bag; a missing service counts as a
 *   failed run (Epic 62 retro item 22).
 * - DW-299 — re-key every contact's dedup blocking keys from stored state
 *   (`startBlockingKeyRekey`, also fills `contact_blocking_key_values`).
 *   Chunked and yielding.
 *
 * One entry point so a single bootstrap call starts both, and tests pin it.
 */
import { logger } from '../../utils/logger';
import {
  startConsentBackfill,
  type ConsentBackfillServices,
} from './consent-backfill-wiring';
import {
  startBlockingKeyRekey,
  type BlockingKeyRekeyServices,
} from './blocking-key-rekey-wiring';

export type StartupBackfillServices = ConsentBackfillServices &
  BlockingKeyRekeyServices;

/** Each start is isolated: a synchronous throw in one must neither skip the
 * other nor abort bootstrap (the renderer's ready signal follows this call). */
export function startStartupBackfills(services: StartupBackfillServices): void {
  for (const [name, start] of [
    ['consent backfill', startConsentBackfill],
    ['blocking-key re-key', startBlockingKeyRekey],
  ] as const) {
    try {
      start(services);
    } catch (error: unknown) {
      logger.error('Startup backfill failed to start', {
        backfill: name,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
