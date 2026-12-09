// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 5.13: Stage-2 LLM fallback for ambiguous email senders. Since Story
 * 91.1 (AD-29) it generates on Ollama through the generation port
 * (`AIProviderManager.classifySender`).
 *
 * Mirrors the entity-extraction pattern: tight prompt with
 * `<system_instructions>` boundaries, JSON-only output, robust regex-free
 * JSON extraction so surrounding chatter doesn't break parsing. Failures
 * fall back to `{ classification: 'business_contact', confidence: 0 }` so
 * the call site can decide what to do (typically: keep stage-1 result).
 *
 * The prompt is intentionally short (<200 tokens) — the only signals the
 * model needs are the email address, optional display name, and a compact
 * summary of relevant headers. We never feed message bodies.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import { sanitizeForPrompt } from '../helpers/promptSafety';
import { extractFirstJsonObject } from '../helpers/jsonExtractor';
import type { TextGenerationPort } from '../../../ai/GenerationPort';

const SERVICE_NAME = 'TransformersService';

type SenderClassification =
  | 'personal_contact'
  | 'business_contact'
  | 'automated_service'
  | 'mailing_list';

interface ClassificationResult {
  classification: SenderClassification;
  confidence: number;
}

export class SenderClassificationService {
  constructor(private readonly textGenerationService: TextGenerationPort) {}

  async classifySenderWithLLM(input: {
    email: string;
    displayName?: string;
    headers?: Record<string, string>;
  }): Promise<ServiceResult<ClassificationResult>> {
    return safeExecute(
      async () => {
        const { email, displayName, headers } = input;
        const sanitizedEmail = sanitizeForPrompt(email || '');
        const sanitizedDisplayName = displayName
          ? sanitizeForPrompt(displayName)
          : '';
        const headerSummary = this.buildSenderHeaderSummary(headers);

        const prompt = `<system_instructions>
You classify a single email sender into one of: personal_contact, business_contact, automated_service, mailing_list.

Definitions:
- personal_contact: an individual using a personal email provider (gmail, hotmail, etc.)
- business_contact: a real human at a company (e.g. cto@stripe.com)
- automated_service: system / no-reply / transactional / bounce sender
- mailing_list: newsletter / marketing / bulk distribution

Output ONLY a single JSON object. No prose, no markdown.
Schema: {"classification": "<one of the four>", "confidence": <0..1>, "reasoning": "<1 short sentence>"}
</system_instructions>

<sender>
email: ${sanitizedEmail}
display_name: ${sanitizedDisplayName || '(none)'}
${headerSummary}
</sender>

Return the JSON object now.`;

        const result = await this.textGenerationService.generateText(prompt, {
          max_new_tokens: 120,
          temperature: 0.1,
          return_json: true,
        });

        const fallback: ClassificationResult = {
          classification: 'business_contact',
          confidence: 0,
        };

        if (!result.success || !result.data) {
          return fallback;
        }

        return this.parseSenderClassification(result.data, fallback);
      },
      {
        service: SERVICE_NAME,
        operation: 'classifySenderWithLLM',
      }
    );
  }

  /**
   * Resilient to leading/trailing chatter — extracts the first `{...}` block
   * via the bounded scanner before parsing. Falls back on any parse or
   * schema failure (logged at warn).
   */
  private async parseSenderClassification(
    raw: string,
    fallback: ClassificationResult
  ): Promise<ClassificationResult> {
    const validClassifications = new Set([
      'personal_contact',
      'business_contact',
      'automated_service',
      'mailing_list',
    ]);

    try {
      // Bound the slice we feed to the parser. LLM outputs for this prompt
      // should be tiny; anything larger than 4 KiB is truncated junk.
      const bounded = raw.slice(0, 4096);
      const jsonStr = extractFirstJsonObject(bounded) ?? bounded;
      const parsed = JSON.parse(jsonStr) as {
        classification?: string;
        confidence?: unknown;
      };

      const classification = parsed.classification;
      if (
        typeof classification !== 'string' ||
        !validClassifications.has(classification)
      ) {
        const logger = (await import('../../../../utils/logger')).logger;
        logger.warn(
          'classifySenderWithLLM: invalid classification in LLM output',
          { raw }
        );
        return fallback;
      }

      const confRaw =
        typeof parsed.confidence === 'number'
          ? parsed.confidence
          : Number(parsed.confidence);
      const confidence =
        Number.isFinite(confRaw) && confRaw >= 0 && confRaw <= 1 ? confRaw : 0;

      return {
        classification: classification as SenderClassification,
        confidence,
      };
    } catch (error) {
      const logger = (await import('../../../../utils/logger')).logger;
      logger.warn(
        'classifySenderWithLLM: failed to parse LLM JSON output',
        error as Error
      );
      return fallback;
    }
  }

  /**
   * Compact summary of classification-relevant headers. Skips empty values
   * and limits each header value to 200 chars to keep the prompt small.
   */
  private buildSenderHeaderSummary(headers?: Record<string, string>): string {
    if (!headers) return 'headers: (none)';
    const interesting = [
      'list-unsubscribe',
      'precedence',
      'auto-submitted',
      'x-auto-response-suppress',
      'return-path',
      'from',
    ];
    const lines: string[] = [];
    for (const key of interesting) {
      const value = headers[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        const trimmed = value.trim().slice(0, 200);
        lines.push(`${key}: ${sanitizeForPrompt(trimmed)}`);
      }
    }
    return lines.length === 0
      ? 'headers: (none of interest)'
      : `headers:\n${lines.join('\n')}`;
  }
}
