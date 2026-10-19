// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-type value codec (contract AC-010..AC-014).
 */
import { describe, it, expect } from 'vitest';
import {
  encodeAttributeValue,
  decodeAttributeValue,
  historyValue,
  assertSupportedFieldType,
} from '../../../../../src/services/kg/records/attributeCodec';
import type { CodecAttribute } from '../../../../../src/services/kg/records/records.types';
import { ValidationError } from '../../../../../src/utils/errors';

const attr = (
  field_type: CodecAttribute['field_type'],
  options: CodecAttribute['options'] = []
): CodecAttribute => ({ id: 'a1', field_type, options });

describe('attributeCodec', () => {
  describe('text (AC-010)', () => {
    it('trims and stores in value_text', () => {
      expect(encodeAttributeValue(attr('text'), '  hello ')).toEqual({
        value_text: 'hello',
        value_number: null,
        value_json: null,
      });
    });

    it('treats an empty or blank string as a clear', () => {
      expect(encodeAttributeValue(attr('text'), '   ')).toBeNull();
      expect(encodeAttributeValue(attr('text'), '')).toBeNull();
    });

    it('rejects non-strings and values over 10000 chars', () => {
      expect(() => encodeAttributeValue(attr('text'), 42)).toThrow(
        ValidationError
      );
      expect(() =>
        encodeAttributeValue(attr('text'), 'x'.repeat(10_001))
      ).toThrow(ValidationError);
      expect(
        encodeAttributeValue(attr('text'), 'x'.repeat(10_000))?.value_text
      ).toHaveLength(10_000);
    });
  });

  describe('number (AC-011)', () => {
    it('stores finite numbers in value_number', () => {
      expect(encodeAttributeValue(attr('number'), -2.5)).toEqual({
        value_text: null,
        value_number: -2.5,
        value_json: null,
      });
      expect(encodeAttributeValue(attr('number'), 0)?.value_number).toBe(0);
    });

    it.each([Number.NaN, Infinity, -Infinity, '3', true])(
      'rejects %s',
      (bad) => {
        expect(() => encodeAttributeValue(attr('number'), bad)).toThrow(
          ValidationError
        );
      }
    );
  });

  describe('select (AC-012)', () => {
    const select = attr('select', [
      { id: 'o1', is_archived: 0 },
      { id: 'o2', is_archived: 1 },
    ]);

    it('stores a live option id in value_text', () => {
      expect(encodeAttributeValue(select, 'o1')?.value_text).toBe('o1');
    });

    it('rejects an archived option, an unknown id, and non-strings', () => {
      expect(() => encodeAttributeValue(select, 'o2')).toThrow(ValidationError);
      expect(() => encodeAttributeValue(select, 'nope')).toThrow(
        ValidationError
      );
      expect(() => encodeAttributeValue(select, 1)).toThrow(ValidationError);
    });

    it('treats an empty string as a clear', () => {
      expect(encodeAttributeValue(select, '')).toBeNull();
    });
  });

  describe('date (AC-013)', () => {
    it('stores a real calendar date as-is', () => {
      expect(encodeAttributeValue(attr('date'), '2024-02-29')?.value_text).toBe(
        '2024-02-29'
      );
    });

    it.each([
      '2023-02-29',
      '2024-13-01',
      '2024-1-01',
      '2024-01-01T00:00',
      20240101,
    ])('rejects %s', (bad) => {
      expect(() => encodeAttributeValue(attr('date'), bad)).toThrow(
        ValidationError
      );
    });
  });

  describe('unsupported types (AC-014)', () => {
    it.each(['currency', 'multi_select', 'status', 'record_ref'] as const)(
      'fails closed on %s',
      (type) => {
        expect(() => assertSupportedFieldType(type)).toThrow(ValidationError);
        expect(() => encodeAttributeValue(attr(type), 'x')).toThrow(
          ValidationError
        );
      }
    );

    it('accepts the four slice types', () => {
      for (const type of ['text', 'number', 'select', 'date'] as const) {
        expect(() => assertSupportedFieldType(type)).not.toThrow();
      }
    });
  });

  describe('null and undefined', () => {
    it('both mean clear', () => {
      expect(encodeAttributeValue(attr('number'), null)).toBeNull();
      expect(encodeAttributeValue(attr('number'), undefined)).toBeNull();
    });
  });

  describe('decode and history', () => {
    it('decodes back to the typed value', () => {
      expect(
        decodeAttributeValue(attr('number'), {
          value_text: null,
          value_number: 4,
          value_json: null,
        })
      ).toBe(4);
      expect(
        decodeAttributeValue(attr('date'), {
          value_text: '2024-01-01',
          value_number: null,
          value_json: null,
        })
      ).toBe('2024-01-01');
    });

    it('historyValue is the codec-encoded scalar or null', () => {
      expect(historyValue(null)).toBeNull();
      expect(
        historyValue({ value_text: 'o1', value_number: null, value_json: null })
      ).toBe('o1');
      expect(
        historyValue({ value_text: null, value_number: 3, value_json: null })
      ).toBe(3);
    });
  });
});
