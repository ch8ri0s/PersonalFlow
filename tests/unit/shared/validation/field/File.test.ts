// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import {
  File,
  makeFile,
} from '../../../../../src/shared/validation/field/File';

import { describeRequirednessGate, describeZodMemoization } from './_helpers';

const required = { required: true } as const;

const validPng = {
  name: 'screenshot.png',
  size: 4096,
  type: 'image/png',
};

describe('File', () => {
  // File takes object input, not string — but the shared helper's default
  // empty inputs (string/null/undefined/number) are all non-object, so the
  // required-ness gate behavior is the same: non-object → required-fail.
  describeRequirednessGate({ field: File });
  describeZodMemoization(File);

  describe('happy path', () => {
    it('valid file → ok with FileMeta', () => {
      const r = File.check(validPng, required);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.value).toEqual({
          name: 'screenshot.png',
          size: 4096,
          type: 'image/png',
          extension: '.png',
        });
      }
    });
  });

  describe('name validation', () => {
    it('rejects missing name', () => {
      const r = File.check({ size: 100, type: 'text/plain' }, required);
      expect(r.ok).toBe(false);
    });

    it('rejects filename with invalid chars', () => {
      const r = File.check(
        { ...validPng, name: 'evil/../escape.png' },
        required
      );
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsafe');
    });

    it('rejects filename with control characters', () => {
      const r = File.check({ ...validPng, name: 'a\x00b.png' }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsafe');
    });

    it('rejects filename longer than MAX_FILENAME_LENGTH (255)', () => {
      const r = File.check(
        { ...validPng, name: 'a'.repeat(256) + '.png' },
        required
      );
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });
  });

  describe('size validation', () => {
    it('rejects negative size', () => {
      const r = File.check({ ...validPng, size: -1 }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('format');
    });

    it('rejects non-number size', () => {
      const r = File.check({ ...validPng, size: '4096' }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('format');
    });

    it('rejects size over default MAX_FILE_SIZE (10MB)', () => {
      const r = File.check({ ...validPng, size: 11 * 1024 * 1024 }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });
  });

  describe('dangerous extensions', () => {
    it.each([['app.exe'], ['script.sh'], ['evil.js']])('rejects %s', (name) => {
      const r = File.check({ name, size: 100, type: '' }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsafe');
    });
  });

  describe('makeFile — factory with allow-lists', () => {
    it('respects allowedExtensions', () => {
      const ImageOnly = makeFile({ allowedExtensions: ['.png', '.jpg'] });
      expect(ImageOnly.check(validPng, required).ok).toBe(true);
      const r = ImageOnly.check({ ...validPng, name: 'doc.pdf' }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsupported');
    });

    it('respects allowedMimeTypes', () => {
      const PngOnly = makeFile({ allowedMimeTypes: ['image/png'] });
      expect(PngOnly.check(validPng, required).ok).toBe(true);
      const r = PngOnly.check({ ...validPng, type: 'image/gif' }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsupported');
    });

    it('respects custom maxBytes', () => {
      const Tiny = makeFile({ maxBytes: 1024 });
      const r = Tiny.check({ ...validPng, size: 2048 }, required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });
  });

  describe('zod — IPC seam', () => {
    it('parses valid file', () => {
      const r = File.zod.parse(validPng);
      expect(r).toEqual({
        name: 'screenshot.png',
        size: 4096,
        type: 'image/png',
        extension: '.png',
      });
    });

    it('fails on dangerous extension', () => {
      expect(
        File.zod.safeParse({ name: 'a.exe', size: 100, type: '' }).success
      ).toBe(false);
    });
  });
});
