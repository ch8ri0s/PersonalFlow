// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 5.13: per-scan wrapper around the generation port's `classifySender`
 * (Story 91.1 / AD-29: Ollama via AIProviderManager, formerly the bundled
 * Gemma model).
 *
 * Encapsulates the call-cap, redaction, latency-logging and counter-update
 * logic so `GmailScanService.ts` stays under the 500-line ceiling. The
 * factory returns a single `LlmFallbackFn` that captures the per-scan state
 * by reference — instantiate once, hand to `ContactClassifier`, and the
 * counters in `GmailScanService` update transparently.
 */
import { logger } from '../../../utils/logger';
import type { GenerationPort } from '../../../services/ai/GenerationPort';
import type { ContactType } from '../../../services/kg/integrations/ContactClassifier';
import type { ScanProgress } from './GmailScanService.types';
import { GMAIL_LLM_CALL_CAP } from './GmailScanService.types';

export interface LlmFallbackState {
  /** Number of LLM calls made in the current scan. */
  callsMade: number;
  /** Whether we've already emitted the cap-warning log line. */
  capWarned: boolean;
}

/** The slice of the generation port the Gmail fallback needs. */
export type SenderClassifierPort = Pick<GenerationPort, 'classifySender'>;

export interface LlmFallbackDeps {
  /** The generation port's sender classifier (never throws). */
  classifier: SenderClassifierPort;
  /** Mutable per-scan state (reset by the caller on `startScan`). */
  state: LlmFallbackState;
  /** Live `ScanProgress` reference so we can mirror `llm_calls_made`. */
  getScanProgress: () => ScanProgress | null;
}

export interface LlmFallbackResult {
  classification: ContactType;
  confidence: number;
}

/**
 * Build the LLM-fallback callback the classifier will invoke. Returns a
 * benign default once the per-scan call cap is hit so the classifier silently
 * falls back to its stage-1 verdict.
 */
export function buildLlmFallback(
  deps: LlmFallbackDeps
): (input: {
  email: string;
  displayName?: string;
  headers?: Record<string, string>;
}) => Promise<LlmFallbackResult> {
  return async (input) => {
    const { state, classifier, getScanProgress } = deps;

    if (state.callsMade >= GMAIL_LLM_CALL_CAP) {
      if (!state.capWarned) {
        logger.warn('GmailScanService: LLM call cap hit', {
          cap: GMAIL_LLM_CALL_CAP,
        });
        state.capWarned = true;
      }
      return { classification: 'business_contact', confidence: 0 };
    }

    const startedAt = Date.now();
    let result: LlmFallbackResult;
    try {
      result = await classifier.classifySender(input);
    } catch {
      result = { classification: 'business_contact', confidence: 0 };
    }
    const latencyMs = Date.now() - startedAt;

    state.callsMade++;
    const progress = getScanProgress();
    if (progress) {
      progress.llm_calls_made = state.callsMade;
    }

    logger.debug('GmailScanService: LLM sender classification', {
      email: redactEmail(input.email),
      classification: result.classification,
      confidence: result.confidence,
      latencyMs,
    });

    return result;
  };
}

/**
 * Redact an email for log lines so the local-part never reaches disk.
 * `jane.doe@gmail.com` → `j***@gmail.com`. Empty / malformed inputs become
 * `(unknown)`.
 */
export function redactEmail(email: string | undefined | null): string {
  if (!email || typeof email !== 'string') return '(unknown)';
  const at = email.indexOf('@');
  if (at <= 0) return '(unknown)';
  return `${email.charAt(0)}***${email.slice(at)}`;
}
