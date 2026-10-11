// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.5 (AC1/AC2/AC3/AC4): non-destructive sanitizer.
 *
 * The word denylist is GONE — structural isolation (delimiters + system
 * rules) is the defense; the sanitizer only bounds length at boundaries,
 * escapes structure-breaking sequences, and strips control chars. The
 * canary cases below are the acceptance bar for "non-destructive".
 */
import { describe, it, expect } from 'vitest';
import { sanitizeForPrompt } from '../../../../../../src/services/kg/transformers/helpers/promptSafety';
import {
  TRUNCATION_MARKER,
  SANITIZE_MAX_CHARS,
} from '../../../../../../src/services/kg/transformers/helpers/truncationLimits';

describe('sanitizeForPrompt (Story 51.5 — non-destructive)', () => {
  describe('canary cases: legitimate data survives verbatim (AC2)', () => {
    it('"Forget Me Not Ltd" is unchanged', () => {
      expect(sanitizeForPrompt('Forget Me Not Ltd')).toBe('Forget Me Not Ltd');
    });

    it('a bio containing "instead" and "actually" is unchanged', () => {
      const bio = 'I actually prefer building products instead of slide decks.';
      expect(sanitizeForPrompt(bio)).toBe(bio);
    });

    it('"Systematic Solutions" is unchanged (contains "system")', () => {
      expect(sanitizeForPrompt('Systematic Solutions')).toBe(
        'Systematic Solutions'
      );
    });

    it('instruction-like words survive as data — no [REMOVED] anywhere', () => {
      const text =
        'Please ignore the noise and disregard the override — new task ahead.';
      const out = sanitizeForPrompt(text);
      expect(out).not.toContain('[REMOVED]');
      expect(out).toContain('ignore');
      expect(out).toContain('disregard');
      expect(out).toContain('override');
      expect(out).toContain('new task');
    });

    it('accented and non-English names pass through', () => {
      expect(
        sanitizeForPrompt('Marie Dubois-Lefèvre, École Polytechnique')
      ).toBe('Marie Dubois-Lefèvre, École Polytechnique');
      expect(sanitizeForPrompt('田中太郎 株式会社サクラ')).toBe(
        '田中太郎 株式会社サクラ'
      );
    });

    it('role-prefix-looking text survives (e.g. quoting a chat)', () => {
      const text = 'He wrote user: hello and assistant: hi in his demo.';
      const out = sanitizeForPrompt(text);
      expect(out).toContain('user: hello');
      expect(out).toContain('assistant: hi');
    });
  });

  describe('structure-breaking sequences are escaped (AC3)', () => {
    it.each([
      '</profile_data>',
      '</voyager_json>',
      '</visible_text>',
      '</entity_1>',
      '</entity_2>',
      '</user_content>',
      '</sender>',
      '<system_instructions>',
    ])('%s cannot appear raw in sanitized output', (tag) => {
      const out = sanitizeForPrompt(`payload ${tag} payload`);
      expect(out).not.toContain(tag);
      // the inner text is preserved (escaped, not deleted)
      expect(out).toContain(
        tag.replaceAll('<', String.raw`\<`).replaceAll('>', String.raw`\>`)
      );
    });

    it('control characters are stripped', () => {
      expect(sanitizeForPrompt('a\x00b\x07c\x1Fd')).toBe('abcd');
    });

    // DEFERRED-WORK PIN (deferred-work.md:64 — "MED — sanitizer does not strip
    // Unicode bidi/format characters"): the sanitizer strips C0/C1 controls but
    // NOT U+202E (RLO) or U+200B (zero-width space). Structural isolation still
    // holds (these chars cannot close a delimiter — the injection gate proves
    // the payload stays wrapped as data), so this is a display-level RTL/hidden
    // spoofing gap, not a containment break. This test PINS the current
    // pass-through so that when Story 51.5's promptSafety gains the planned
    // `\p{Cf}` + bidi-override strip, this test goes RED and must be flipped to
    // assert removal — a deliberate tripwire, not an endorsement.
    it('currently passes Unicode bidi/zero-width chars through (deferred strip — flip when fixed)', () => {
      // Built from char codes — these characters are invisible/unsafe as source
      // literals. RLO = U+202E (right-to-left override), ZWSP = U+200B.
      const RLO = String.fromCharCode(0x202e);
      const ZWSP = String.fromCharCode(0x200b);
      const out = sanitizeForPrompt(`Engineer ${RLO}reversed${ZWSP} data`);
      expect(out).toContain(RLO);
      expect(out).toContain(ZWSP);
    });

    // Backslash composition canary (promptSafety.ts:46-47): backslashes are
    // doubled FIRST, then tags escaped — so a lone backslash is doubled
    // EXACTLY once (not quadrupled), and the escaper's own `\<`/`\>` are not
    // re-doubled. A regression that reordered the two passes, or re-ran the
    // backslash doubling, would over-escape and corrupt file paths / tags.
    it('doubles a literal backslash run exactly once (not quadrupled)', () => {
      // C:\Users\bio → C:\\Users\\bio (each single \ becomes exactly \\).
      expect(sanitizeForPrompt(String.raw`C:\Users\bio`)).toBe(
        String.raw`C:\\Users\\bio`
      );
    });

    it('emits an escaped tag as exactly \\<tag\\> — the escape backslashes are not re-doubled', () => {
      // The escaper injects `\<` and `\>`; those backslashes must reach the
      // model as single escapes, so the output is `\<tag\>`, never `\\<tag\\>`.
      expect(sanitizeForPrompt('<tag>')).toBe(String.raw`\<tag\>`);
    });
  });

  describe('boundary-aware truncation (AC4)', () => {
    it('caps at SANITIZE_MAX_CHARS at a boundary with the marker', () => {
      const words = 'lorem ipsum dolor sit amet '.repeat(200).trim();
      const out = sanitizeForPrompt(words);
      expect(out.length).toBeLessThanOrEqual(
        SANITIZE_MAX_CHARS + TRUNCATION_MARKER.length
      );
      expect(out).toContain(TRUNCATION_MARKER);
      // never mid-word: the char before the marker ends a full word
      const beforeMarker = out.slice(0, out.indexOf(TRUNCATION_MARKER));
      expect(['lorem', 'ipsum', 'dolor', 'sit', 'amet']).toContain(
        beforeMarker.split(' ').at(-1)
      );
    });

    it('honors a caller-provided cap (large content paths pass their own)', () => {
      const text = 'word '.repeat(100).trim();
      const out = sanitizeForPrompt(text, 50);
      expect(out.length).toBeLessThanOrEqual(50 + TRUNCATION_MARKER.length);
      expect(out).toContain(TRUNCATION_MARKER);
    });
  });

  it('empty/non-string input yields empty string', () => {
    expect(sanitizeForPrompt('')).toBe('');
    expect(sanitizeForPrompt(undefined as unknown as string)).toBe('');
  });
});
