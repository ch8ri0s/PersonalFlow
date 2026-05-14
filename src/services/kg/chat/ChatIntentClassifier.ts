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
 * Split across two patterns (S5843: each stays under the 20-token
 * regex complexity limit that a single combined pattern would exceed).
 */
// Sonar sonarjs/regex-complexity flagged the original 21-alternation
// regex. A Set lookup is simpler, faster, and easier to extend — no
// complexity limit at all.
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

/**
 * Query-intent tail patterns — only consulted after WRITE_OPENERS
 * rejection and the primary QUERY_PATTERNS didn't match. This keeps
 * the trailing-? cue alive for natural queries ("Bob at Acme?") while
 * rejecting "Add Bob to contacts?" kind of writes.
 */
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
