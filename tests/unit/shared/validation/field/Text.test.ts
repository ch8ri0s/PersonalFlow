// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import {
  Text,
  makeText,
} from '../../../../../src/shared/validation/field/Text';

import { describeRequirednessGate, describeZodMemoization } from './_helpers';

const required = { required: true } as const;

describe('Text', () => {
  describeRequirednessGate({ field: Text });
  describeZodMemoization(Text);

  describe('default instance — canonical form', () => {
    it('trims surrounding whitespace', () => {
      const r = Text.check('  hello  ', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('hello');
    });

    it('rejects text longer than MAX_TEXT_LENGTH (10000)', () => {
      const r = Text.check('a'.repeat(10001), required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });
  });

  describe('makeText — factory with custom limits', () => {
    it('respects custom maxLength', () => {
      const Short = makeText({ maxLength: 10 });
      const r = Short.check('abcdefghijk', required); // 11 chars
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });

    it('respects custom minLength', () => {
      const Min5 = makeText({ minLength: 5 });
      const r = Min5.check('abc', required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });

    it('accepts input at the boundaries', () => {
      const Bounded = makeText({ minLength: 3, maxLength: 5 });
      expect(Bounded.check('abc', required).ok).toBe(true);
      expect(Bounded.check('abcde', required).ok).toBe(true);
    });
  });

  describe('zod — IPC seam', () => {
    it('parses + trims', () => {
      expect(Text.zod.parse('  hello  ')).toBe('hello');
    });

    it('per-instance schema memoization (custom maxLength factory)', () => {
      const Custom = makeText({ maxLength: 50 });
      expect(Custom.zod).toBe(Custom.zod);
    });
  });
});
