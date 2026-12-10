// SPDX-License-Identifier: EUPL-1.2
/**
 * The one matcher for "does this assistant-facing text name a hidden source"
 * (AD-31, Story 89.4). Keyed by `HiddenSource`, so adding a source to
 * `HIDDEN_SOURCES` fails the typecheck until it has a pattern here.
 *
 * Boundaries are "not a letter or digit", not `\b`: `\b` treats `_` as a word
 * character, so it cannot see `missing_linkedin` or `gmail_scan`.
 *
 * Exemption (DW-1080): the contact field `linkedin_url` and its wording
 * "LinkedIn URL" / "LinkedIn profile URL" are contact data the user keeps
 * editing, not the hidden extension. Only those forms are exempt.
 *
 * No `g` flag: `RegExp.test` with `g` keeps `lastIndex` between calls.
 */
import {
  HIDDEN_SOURCES,
  type HiddenSource,
} from '../../src/shared/hiddenSources';

const BEFORE = '(?<![a-z0-9])';
const AFTER = '(?![a-z0-9])';

function term(source: string, exemptSuffixes: readonly string[] = []): RegExp {
  const exempt = exemptSuffixes.map((suffix) => `(?!${suffix})`).join('');
  return new RegExp(`${BEFORE}${source}${AFTER}${exempt}`, 'i');
}

export const HIDDEN_SOURCE_PATTERNS = {
  gmail: term('gmail'),
  linkedin: term('linkedin', [
    '_url',
    String.raw`\s+url`,
    String.raw`\s+profile\s+url`,
  ]),
  calendar: term('calendar'),
  outlook: term('outlook'),
} as const satisfies Record<HiddenSource, RegExp>;

/** The hidden sources `text` names, in `HIDDEN_SOURCES` order (empty if none). */
export function hiddenSourcesNamedIn(text: string): HiddenSource[] {
  return HIDDEN_SOURCES.filter((source) =>
    HIDDEN_SOURCE_PATTERNS[source].test(text)
  );
}
