// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatIntentClassifier - Heuristic intent classification for chat messages
 *
 * Purely deterministic, no LLM call. Distinguishes:
 * - 'query': user wants to search/retrieve data ("Who did I meet?", "Show me contacts at Google")
 * - 'write': user wants to record data ("Met John at dinner", "Add Sarah from Acme")
 *
 * Conservative default: 'write'. False positive (routing write to query) loses data;
 * false negative (routing query to write) just shows "no contact extracted".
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
