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
  // "do I know" / "have I met"
  /\b(do\s+i\s+know|have\s+i\s+met)\b/i,
];

/**
 * Write-verb openers — mirrors the backend `WRITE_OPENER_VERBS` set
 * (Epic 38 close-out): a trailing `?` is only a query cue when the
 * message does NOT start with a write verb, so "Add Bob to contacts?"
 * stays a write. Without this guard the renderer misrouted such
 * messages to the query channel first and relied on the backend
 * redirect — correct final behaviour, but an extra round trip and a
 * mirror that disagreed with the authoritative classifier.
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

  for (const pattern of QUERY_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'query';
    }
  }

  // Trailing `?` is a query cue unless the message opens with a write
  // verb ("Add Bob to contacts?") — mirror of the backend rule.
  if (TRAILING_Q_RE.test(trimmed) && !startsWithWriteVerb(trimmed)) {
    return 'query';
  }

  return 'write';
}
