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
 * - DW-335 — redact Contacts deleted while no `'deleted'` subscriber ran
 *   (`startSuggestionRedactionSweep`). Not sealed: idempotent, runs on
 *   every start, chunked and yielding.
 *
 * One entry point so a single bootstrap call starts them all, and tests pin it.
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
import {
  startSuggestionRedactionSweep,
  type SuggestionRedactionSweepServices,
} from './suggestion-redaction-sweep-wiring';

export type StartupBackfillServices = ConsentBackfillServices &
  BlockingKeyRekeyServices &
  SuggestionRedactionSweepServices;

/** Each start is isolated: a synchronous throw in one must neither skip the
 * others nor abort bootstrap (the renderer's ready signal follows this call). */
export function startStartupBackfills(services: StartupBackfillServices): void {
  for (const [name, start] of [
    ['consent backfill', startConsentBackfill],
    ['blocking-key re-key', startBlockingKeyRekey],
    ['suggestion redaction sweep', startSuggestionRedactionSweep],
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
