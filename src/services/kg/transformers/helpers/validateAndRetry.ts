// SPDX-License-Identifier: EUPL-1.2
/**
 * Generic single-retry validation loop for local LLM outputs (Story 51.3,
 * FR-AR10). Control-flow transplant of the repo's one self-correcting loop
 * (`NLQueryService.generateQueryPlan`): generate → parse → schema-validate →
 * on failure, EXACTLY one retry with the concrete error summary injected
 * into the prompt → typed failure carrying both raw outputs.
 *
 * Pure and dependency-free (no DB, no native modules, no pipeline import) —
 * the caller supplies the generation function. Generic over the prompt type
 * so the same loop serves string prompts (entity extraction) and `Message[]`
 * chat prompts (rich-profile extraction).
 *
 * Infra errors (the `generate` fn throwing) propagate immediately WITHOUT a
 * retry — the retry exists to correct malformed model output, not to mask
 * pipeline failures (AC5); callers keep their existing typed infra handling.
 */
import type { z } from 'zod';

export interface ValidateAndRetryParams<TPrompt, T> {
  prompt: TPrompt;
  /** Runs one generation. A throw here propagates (infra error, no retry). */
  generate: (prompt: TPrompt) => Promise<string>;
  schema: z.ZodType<T>;
  /**
   * Builds the second-attempt prompt from the original one, the
   * human-readable error summary, and the first attempt's raw output.
   */
  buildRetryPrompt: (
    originalPrompt: TPrompt,
    errorSummary: string,
    firstAttemptRaw: string
  ) => TPrompt;
  /**
   * Raw model text → candidate value for schema validation. Defaults to
   * `JSON.parse`. May throw — a parse throw counts as a validation failure
   * (triggering the retry), not an infra error.
   */
  parse?: (raw: string) => unknown;
}

export type ValidateAndRetryResult<T> =
  | { ok: true; data: T; retried: boolean }
  | { ok: false; error: string; raw: string; rawFirstAttempt: string };

/**
 * `path: message; path: message` — the NLQueryService error-summary shape.
 * Root-level issues (empty path, e.g. "expected array, received object")
 * are labeled `(root)` so the correction prompt always names a fix target
 * instead of emitting a bare double-colon.
 */
export function summarizeZodIssues(error: z.ZodError): string {
  return error.issues
    .map(
      (i) =>
        `${i.path.length === 0 ? '(root)' : i.path.join('.')}: ${i.message}`
    )
    .join('; ');
}

type AttemptOutcome<T> =
  | { ok: true; data: T; raw: string }
  | { ok: false; error: string; raw: string };

async function runAttempt<TPrompt, T>(
  params: ValidateAndRetryParams<TPrompt, T>,
  prompt: TPrompt
): Promise<AttemptOutcome<T>> {
  const raw = await params.generate(prompt);

  let candidate: unknown;
  try {
    candidate = (params.parse ?? JSON.parse)(raw);
  } catch (e) {
    return {
      ok: false,
      error: `parse: ${e instanceof Error ? e.message : String(e)}`,
      raw,
    };
  }

  const validated = params.schema.safeParse(candidate);
  if (!validated.success) {
    return { ok: false, error: summarizeZodIssues(validated.error), raw };
  }
  return { ok: true, data: validated.data, raw };
}

export async function validateAndRetry<TPrompt, T>(
  params: ValidateAndRetryParams<TPrompt, T>
): Promise<ValidateAndRetryResult<T>> {
  const first = await runAttempt(params, params.prompt);
  if (first.ok) {
    return { ok: true, data: first.data, retried: false };
  }

  const retryPrompt = params.buildRetryPrompt(
    params.prompt,
    first.error,
    first.raw
  );
  const second = await runAttempt(params, retryPrompt);
  if (second.ok) {
    return { ok: true, data: second.data, retried: true };
  }

  return {
    ok: false,
    error: `attempt1: ${first.error}; attempt2: ${second.error}`,
    raw: second.raw,
    rawFirstAttempt: first.raw,
  };
}
