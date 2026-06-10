// SPDX-License-Identifier: EUPL-1.2
import type { Message } from '../../../ai/types';
import {
  LinkedInRichProfileSchema,
  LINKEDIN_RICH_PROFILE_KEYS,
  type LinkedInRichProfile,
} from './linkedInProfileSchema';

/**
 * LLM-assisted LinkedIn profile extraction.
 *
 * Transforms raw profile content (LinkedIn's Voyager API JSON + the visible
 * top-card/experience text) into a validated {@link LinkedInRichProfile}.
 * Unlike the deterministic CSS-selector extractor, this reads text/JSON, so it
 * is resilient to LinkedIn's deploy-time class-name churn and captures the rich
 * fields (full experience history, education, skills, about) that selectors miss.
 *
 * Provider-agnostic by design: it depends only on a narrow `{ chat() }` port,
 * so the "smarter model" is purely a configuration choice — the same code runs
 * against local gemma-3-1b, a bigger local Ollama model, or (with explicit
 * consent) a cloud model, via `AIProviderManager.chat()` which already honours
 * the `ai.mode` setting. Nothing here relaxes the privacy posture; the caller
 * chooses which provider the content is routed to.
 */

/** Narrow port over AIProviderManager.chat — keeps this unit trivially testable. */
export interface ProfileChatPort {
  chat(messages: Message[]): Promise<string>;
}

export interface ExtractRichProfileInput {
  /** Visible text scraped from the profile (top card + experience + about). */
  visibleText: string;
  /** LinkedIn Voyager API JSON if intercepted (the clean, structured source). */
  voyagerJson?: unknown;
  /** The canonical profile URL, for context only. */
  profileUrl?: string;
}

export type RichProfileFailure =
  | 'empty_input'
  | 'llm_call_failed'
  | 'no_json_in_response'
  | 'invalid_json'
  | 'schema_validation_failed';

export interface RichProfileResult {
  success: boolean;
  data?: LinkedInRichProfile;
  /** Stable machine-readable failure code (never throws into the import path). */
  error?: RichProfileFailure;
  /** Human-readable detail for logs/diagnostics. */
  detail?: string;
  /** The raw model output, retained on failure for debugging (never logged with PII by callers). */
  raw?: string;
}

/** Cap content fed to the model so a huge DOM dump can't blow the context window. */
const MAX_VISIBLE_TEXT_CHARS = 8_000;
const MAX_VOYAGER_JSON_CHARS = 12_000;

export class LinkedInProfileLLMExtractor {
  constructor(private readonly chatPort: ProfileChatPort) {}

  async extractRichProfile(
    input: ExtractRichProfileInput
  ): Promise<RichProfileResult> {
    const visibleText = (input.visibleText ?? '').trim();
    const hasVoyager =
      input.voyagerJson !== undefined && input.voyagerJson !== null;
    if (!visibleText && !hasVoyager) {
      return { success: false, error: 'empty_input' };
    }

    const messages = this.buildMessages(input, visibleText, hasVoyager);

    let raw: string;
    try {
      raw = await this.chatPort.chat(messages);
    } catch (e) {
      return {
        success: false,
        error: 'llm_call_failed',
        detail: e instanceof Error ? e.message : String(e),
      };
    }

    const json = extractJsonObject(raw);
    if (!json) {
      return { success: false, error: 'no_json_in_response', raw };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (e) {
      return {
        success: false,
        error: 'invalid_json',
        detail: e instanceof Error ? e.message : String(e),
        raw,
      };
    }

    const result = LinkedInRichProfileSchema.safeParse(parsed);
    if (!result.success) {
      return {
        success: false,
        error: 'schema_validation_failed',
        detail: result.error.message,
        raw,
      };
    }

    return { success: true, data: result.data };
  }

  private buildMessages(
    input: ExtractRichProfileInput,
    visibleText: string,
    hasVoyager: boolean
  ): Message[] {
    const system = [
      'You extract structured data from a LinkedIn profile.',
      'Respond with ONLY a single JSON object — no prose, no markdown fences.',
      'The JSON object MUST use exactly these snake_case keys:',
      LINKEDIN_RICH_PROFILE_KEYS.join(', ') + '.',
      'Rules:',
      '- experiences: array of {company, title, start_date, end_date, is_current, location}. Include ALL roles, most recent first. Mark the present role is_current=true.',
      '- education: array of {school, degree, field, start_year, end_year}.',
      '- skills: array of strings.',
      '- current_company/current_title: the present role (mirror the is_current experience).',
      '- Omit a field (or use an empty array) when the data is not present. Never invent values.',
      '- Prefer the structured Voyager JSON over the visible text when they disagree.',
    ].join('\n');

    const parts: string[] = [];
    if (input.profileUrl) parts.push(`Profile URL: ${input.profileUrl}`);
    if (hasVoyager) {
      parts.push(
        'LinkedIn Voyager JSON (authoritative, structured):',
        truncate(safeStringify(input.voyagerJson), MAX_VOYAGER_JSON_CHARS)
      );
    }
    if (visibleText) {
      parts.push(
        'Visible profile text (fallback):',
        truncate(visibleText, MAX_VISIBLE_TEXT_CHARS)
      );
    }

    return [
      { role: 'system', content: system },
      { role: 'user', content: parts.join('\n\n') },
    ];
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '…[truncated]' : text;
}

/**
 * Extract the first balanced top-level JSON object from a model response.
 * Tolerates ```json fences and leading/trailing prose, and ignores braces that
 * appear inside string literals so prompts/values containing `{` don't truncate.
 */
export function extractJsonObject(raw: string): string | null {
  if (!raw) return null;
  // Strip a fenced code block if present. The lazy body has a single, distinct
  // terminator (```), so it scans linearly — no ambiguous adjacent quantifier
  // (any leading whitespace is harmless: scanBalancedObject starts at the '{').
  const fence = raw.match(/```(?:json)?([\s\S]*?)```/i);
  const body = fence ? fence[1] : raw;

  const start = body.indexOf('{');
  if (start === -1) return null;
  return scanBalancedObject(body, start);
}

interface ScanState {
  depth: number;
  inString: boolean;
  escaped: boolean;
}

/** Scan from `start` ('{') to the matching top-level '}', returning the slice. */
function scanBalancedObject(body: string, start: number): string | null {
  const state: ScanState = { depth: 0, inString: false, escaped: false };
  for (let i = start; i < body.length; i++) {
    const closedTopLevel = stepBraceScan(state, body[i]);
    if (closedTopLevel) return body.slice(start, i + 1);
  }
  return null;
}

/**
 * Advance the brace-scan state by one char. Returns true when this char closed
 * the top-level object. Braces inside string literals are ignored.
 */
function stepBraceScan(state: ScanState, ch: string): boolean {
  if (state.inString) {
    if (state.escaped) state.escaped = false;
    else if (ch === '\\') state.escaped = true;
    else if (ch === '"') state.inString = false;
    return false;
  }
  if (ch === '"') state.inString = true;
  else if (ch === '{') state.depth++;
  else if (ch === '}') return --state.depth === 0;
  return false;
}
