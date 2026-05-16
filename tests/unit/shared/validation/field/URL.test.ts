// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import { Url } from '../../../../../src/shared/validation/field/URL';

import { describeRequirednessGate, describeZodMemoization } from './_helpers';

const required = { required: true } as const;

describe('Url', () => {
  describeRequirednessGate({ field: Url });
  describeZodMemoization(Url);

  describe('canonical form', () => {
    it('preserves valid https URL', () => {
      const r = Url.check('https://example.com/path', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('https://example.com/path');
    });

    it('lowercases host via URL parser', () => {
      const r = Url.check('HTTPS://EXAMPLE.COM/Path', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('https://example.com/Path');
    });

    it('preserves query string and fragment', () => {
      const r = Url.check('https://example.com/?q=hello#section', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toContain('?q=hello#section');
    });
  });

  describe('format failures', () => {
    it('rejects javascript: protocol', () => {
      const r = Url.check('javascript:alert(1)', required);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.issues[0].code).toBe('format');
        expect(r.issues[0].message).toMatch(/protocol/i);
      }
    });

    it('rejects file: protocol', () => {
      const r = Url.check('file:///etc/passwd', required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('format');
    });

    it('rejects bare strings (no protocol)', () => {
      const r = Url.check('example.com', required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('format');
    });

    it('rejects garbage', () => {
      const r = Url.check('not a url', required);
      expect(r.ok).toBe(false);
    });
  });

  describe('length limits', () => {
    it('rejects URL longer than MAX_URL_LENGTH (2048)', () => {
      const long = 'https://example.com/' + 'a'.repeat(2050);
      const r = Url.check(long, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });
  });

  describe('zod — IPC seam', () => {
    it('parses valid URL', () => {
      expect(Url.zod.parse('https://example.com/')).toBe(
        'https://example.com/'
      );
    });

    it('fails on invalid protocol', () => {
      expect(Url.zod.safeParse('javascript:x').success).toBe(false);
    });
  });
});
