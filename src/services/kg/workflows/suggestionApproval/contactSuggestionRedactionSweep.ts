// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-335 — startup sweep: redact every Contact that is no longer current and
 * still has un-redacted suggestion data (see
 * `AISuggestionRepository.findUnredactedDeletedContactIds`; merged-away
 * duplicates are excluded there).
 *
 * - Idempotent: a redacted contact no longer matches, so a second run finds
 *   nothing.
 * - Chunked: one page of ids at a time, yielding to the event loop between
 *   pages. Paging is by id cursor, so a contact whose redaction keeps failing
 *   is passed over instead of being retried forever.
 * - Best-effort: a failing contact is logged and skipped; a failing page read
 *   ends the run with a warning. Never throws.
 */
import { setImmediate } from 'node:timers';
import { logger } from '../../../../utils/logger';
import {
  redactContactSafely,
  type ContactSuggestionRedactor,
} from './auditRedactionOnContactDelete';

export interface ContactSuggestionRedactionSource extends ContactSuggestionRedactor {
  findUnredactedDeletedContactIds(options: {
    after: string;
    limit: number;
  }): string[];
}

export interface RedactionSweepResult {
  redacted: number;
  failed: number;
}

const DEFAULT_PAGE_SIZE = 100;

const yieldToEventLoop = () =>
  new Promise<void>((resolve) => setImmediate(resolve));

export async function runContactSuggestionRedactionSweep(
  source: ContactSuggestionRedactionSource,
  options: { page_size?: number } = {}
): Promise<RedactionSweepResult> {
  const limit = options.page_size ?? DEFAULT_PAGE_SIZE;
  const result: RedactionSweepResult = { redacted: 0, failed: 0 };
  let after = '';
  try {
    for (;;) {
      const ids = source.findUnredactedDeletedContactIds({ after, limit });
      for (const id of ids) {
        if (redactContactSafely(source, id)) result.redacted++;
        else result.failed++;
      }
      if (ids.length < limit) break;
      after = ids.at(-1) as string;
      await yieldToEventLoop(); // NOSONAR S9382 — the yield between pages is the point
    }
  } catch (error) {
    logger.warn('Suggestion redaction sweep stopped early', {
      error: error instanceof Error ? error.message : String(error),
      ...result,
    });
    return result;
  }
  if (result.redacted > 0 || result.failed > 0) {
    logger.info('Suggestion redaction sweep finished', { ...result });
  }
  return result;
}
