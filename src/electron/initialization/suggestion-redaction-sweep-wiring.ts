// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-335 — startup wiring for the suggestion redaction sweep.
 *
 * Runs the sweep over the initialized service bag's suggestion repository.
 * Unlike the sealed one-shot backfills it runs on every start: it is
 * idempotent and cheap when there is nothing left to redact, and it is the
 * retry for deletes whose `'deleted'` subscriber failed or never ran
 * (including deletes made through the headless MCP server, which does not run
 * the sweep itself: the app is the long-lived writer). Fire-and-forget: never
 * throws or rejects into bootstrap.
 */
import { logger } from '../../utils/logger';
import {
  runContactSuggestionRedactionSweep,
  type ContactSuggestionRedactionSource,
} from '../../services/kg/workflows/suggestionApproval/contactSuggestionRedactionSweep';

/** The slice of the initialized service bag the sweep is built from. */
export interface SuggestionRedactionSweepServices {
  suggestionRepository?: unknown;
}

export function startSuggestionRedactionSweep(
  services: SuggestionRedactionSweepServices
): void {
  const source = (services.suggestionRepository ??
    null) as ContactSuggestionRedactionSource | null;
  if (!source) {
    logger.warn(
      'Suggestion redaction sweep cannot run: no suggestionRepository'
    );
    return;
  }
  void runContactSuggestionRedactionSweep(source).catch((error: unknown) => {
    logger.warn('Suggestion redaction sweep failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
}
