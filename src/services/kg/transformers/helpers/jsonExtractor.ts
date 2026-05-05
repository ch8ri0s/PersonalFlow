// SPDX-License-Identifier: EUPL-1.2
/**
 * Bounded, regex-free JSON value extractors for noisy LLM responses.
 *
 * Walks the string in O(n) with a depth counter — no regex, no backtracking.
 * Tracks string-literal context so brackets inside string literals don't
 * unbalance the counter. Used by the LLM-using sub-services
 * (`SenderClassificationService`, `TextGenerationService`) to recover a
 * JSON value from output that may include surrounding chatter or markdown
 * fencing without falling into the O(n²) trap of a greedy `.*` regex.
 */

interface JsonScanState {
  depth: number;
  inString: boolean;
  escaped: boolean;
  closeIndex: number;
}

/** Find the first balanced `{...}` block in `s`, or null if none. */
export function extractFirstJsonObject(s: string): string | null {
  return extractFirstBalanced(s, '{', '}');
}

/**
 * Find the first balanced JSON value (`{...}` or `[...]`) in `s`, or null.
 *
 * Used in place of `/(\[.*\]|\{.*\})/s` to avoid the regex's O(n²) worst
 * case on inputs missing a closing bracket (CWE-1333). Picks whichever
 * opener appears first in the string and walks balanced from there.
 */
export function extractFirstJsonValue(s: string): string | null {
  const objStart = s.indexOf('{');
  const arrStart = s.indexOf('[');

  if (objStart === -1 && arrStart === -1) return null;

  const useArray =
    objStart === -1 || (arrStart !== -1 && arrStart < objStart);

  return useArray
    ? extractFirstBalanced(s, '[', ']')
    : extractFirstBalanced(s, '{', '}');
}

function extractFirstBalanced(
  s: string,
  opener: '{' | '[',
  closer: '}' | ']'
): string | null {
  const start = s.indexOf(opener);
  if (start === -1) return null;

  const state: JsonScanState = {
    depth: 0,
    inString: false,
    escaped: false,
    closeIndex: -1,
  };

  for (let i = start; i < s.length; i++) {
    stepBalancedScan(state, s[i], i, opener, closer);
    if (state.closeIndex !== -1) return s.slice(start, state.closeIndex + 1);
  }
  return null;
}

function stepBalancedScan(
  state: JsonScanState,
  ch: string,
  i: number,
  opener: string,
  closer: string
): void {
  if (state.escaped) {
    state.escaped = false;
    return;
  }
  if (state.inString) {
    if (ch === '\\') state.escaped = true;
    else if (ch === '"') state.inString = false;
    return;
  }
  if (ch === '"') state.inString = true;
  else if (ch === opener) state.depth++;
  else if (ch === closer) {
    state.depth--;
    if (state.depth === 0) state.closeIndex = i;
  }
}
