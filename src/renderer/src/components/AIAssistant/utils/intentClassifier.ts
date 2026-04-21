// SPDX-License-Identifier: EUPL-1.2
/**
 * Intent classifier for chat messages (renderer-side UX hint only).
 *
 * IG-1 note: this classifier is **not** authoritative. The backend
 * (`src/services/kg/chat/ChatIntentClassifier.ts`) re-classifies every
 * incoming message and returns `redirect_to: 'query'|'write'` when it
 * disagrees with the renderer's initial channel choice. Consumers MUST
 * handle that redirect rather than treating this file's output as
 * final. Use this only for:
 *   - pre-submit UX (badges, placeholders, input-hint styling)
 *   - initial channel pick to minimise a round-trip on the happy path
 *
 * Pure function — NO backend imports. Mirrors the backend pattern set
 * so the hint usually agrees with the authoritative decision.
 *
 * Part of Story 38-4: Enhanced LLM Modes + NL Queries
 */

/**
 * Query-intent patterns — tested against trimmed message.
 * Order matters: more specific patterns first.
 */
const QUERY_PATTERNS: RegExp[] = [
  // Question-word openers
  /^who\b/i,
  /^what\s+(contacts?|people|companies?|entities?)\b/i,
  /^which\b/i,
  /^how\s+many\b/i,
  // Command-style query openers
  /^show\s+me\b/i,
  /^list\b/i,
  /^find\b/i,
  /^display\b/i,
  /^search\s+for\b/i,
  /^look\s+up\b/i,
  /^get\s+(all|me|my)\b/i,
  // Entity-type + preposition patterns
  /^(contacts?|people|companies?)\s+(at|from|in|who|that|with)\b/i,
  // Question mark at end (but not exclamation-style "met John!")
  /\?\s*$/,
  // "do I know" / "have I met"
  /\b(do\s+i\s+know|have\s+i\s+met)\b/i,
];

/**
 * Classify the intent of a chat message.
 *
 * @param message - The raw user message
 * @returns 'query' if the message is a retrieval request, 'write' otherwise
 */
export function classifyIntent(message: string): 'query' | 'write' {
  const trimmed = message.trim();
  if (!trimmed) return 'write';

  for (const pattern of QUERY_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'query';
    }
  }

  return 'write';
}
