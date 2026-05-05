// SPDX-License-Identifier: EUPL-1.2
/**
 * Bounded, regex-free JSON-object extractor for noisy LLM responses.
 *
 * Walks the string in O(n) with a brace counter — no regex, no backtracking.
 * Tracks string-literal context so braces inside strings don't unbalance
 * the counter. Used by `SenderClassificationService` to extract the first
 * balanced `{...}` block from an LLM response that may include surrounding
 * chatter or markdown fencing.
 */

interface JsonScanState {
  depth: number;
  inString: boolean;
  escaped: boolean;
  closeIndex: number;
}

function stepJsonScan(state: JsonScanState, ch: string, i: number): void {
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
  else if (ch === '{') state.depth++;
  else if (ch === '}') {
    state.depth--;
    if (state.depth === 0) state.closeIndex = i;
  }
}

/** Find the first balanced `{...}` block in `s`, or null if none. */
export function extractFirstJsonObject(s: string): string | null {
  const start = s.indexOf('{');
  if (start === -1) return null;

  const state: JsonScanState = {
    depth: 0,
    inString: false,
    escaped: false,
    closeIndex: -1,
  };

  for (let i = start; i < s.length; i++) {
    stepJsonScan(state, s[i], i);
    if (state.closeIndex !== -1) return s.slice(start, state.closeIndex + 1);
  }
  return null;
}
