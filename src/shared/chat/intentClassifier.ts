// SPDX-License-Identifier: EUPL-1.2
/**
 * Heuristic intent classification for chat messages — single shared
 * implementation used by BOTH processes:
 *
 * - Main process: `src/services/kg/chat/ChatIntentClassifier.ts`
 *   (authoritative — re-classifies every incoming message and returns
 *   `redirect_to` when it disagrees with the renderer's channel pick)
 * - Renderer: `src/renderer/src/components/AIAssistant/utils/intentClassifier.ts`
 *   (pre-submit UX hint + initial channel pick to save a round trip)
 *
 * Purely deterministic, no LLM call, no process-specific imports —
 * anything added here must stay dependency-free so both sides can
 * bundle it. Distinguishes:
 * - 'query': user wants to search/retrieve data ("Who did I meet?")
 * - 'write': user wants to record data ("Met John at dinner")
 *
 * Conservative default: 'write'. False positive (routing write to
 * query) loses data; false negative (routing query to write) just
 * shows "no contact extracted".
 *
 * Part of Story 38-4: Enhanced LLM Modes + NL Queries.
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
  // "do I know" / "have I met"
  /\b(do\s+i\s+know|have\s+i\s+met)\b/i,
];

/**
 * Write-intent openers. Epic 38 review finding #25: a message like
 * "Add Bob to contacts?" used to hit the trailing `?` query pattern
 * and get silently routed to the read path, losing the write. We now
 * only treat a trailing `?` as a query signal when the message does
 * NOT start with an obvious write verb.
 *
 * A Set lookup instead of one big alternation regex: simpler, faster,
 * and immune to the S5843 regex-complexity limit.
 */
const WRITE_OPENER_VERBS = new Set([
  'add',
  'create',
  'new',
  'record',
  'met',
  'saw',
  'remember',
  'note',
  'log',
  'save',
  'put',
  'insert',
  'update',
  'edit',
  'change',
  'rename',
  'remove',
  'delete',
  'tag',
  'untag',
  'link',
  'attach',
]);

function startsWithWriteVerb(message: string): boolean {
  const firstWordMatch = /^([a-z]+)\b/i.exec(message);
  if (!firstWordMatch) return false;
  return WRITE_OPENER_VERBS.has(firstWordMatch[1].toLowerCase());
}

/** Trailing question mark — consulted only after the write-verb guard. */
const TRAILING_Q_RE = /\?\s*$/;

/**
 * Classify the intent of a chat message.
 *
 * @param message - The raw user message
 * @returns 'query' if the message is a retrieval request, 'write' otherwise
 */
export function classifyIntent(message: string): 'query' | 'write' {
  const trimmed = message.trim();
  if (!trimmed) return 'write';

  // Primary query patterns — confident signals like "Who did I meet?",
  // "Show me contacts at Google", "do I know Bob".
  for (const pattern of QUERY_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'query';
    }
  }

  // Finding #25: trailing `?` is only a query signal when the message
  // doesn't start with a write verb. "Add Bob to contacts?" must stay
  // on the write path; "Bob at Acme?" can go to query.
  if (TRAILING_Q_RE.test(trimmed) && !startsWithWriteVerb(trimmed)) {
    return 'query';
  }

  return 'write';
}
