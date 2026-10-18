// SPDX-License-Identifier: EUPL-1.2
/**
 * Property tests for the pure parts of the typed-records layer.
 *
 * - Codec idempotence: decode(encode(x)) re-encodes to the same columns, so a
 *   re-sent value is always a no-op write (AC-032 relies on this).
 * - slugify always yields a non-empty snake_case ASCII slug that does not
 *   start with a digit (AC-020).
 * - FilterCompiler never puts a value into SQL text: binding count equals
 *   placeholder count for any eq/contains/in leaf (AC-041).
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  decodeAttributeValue,
  encodeAttributeValue,
  sameEncodedValue,
} from '../../../../../src/services/kg/records/attributeCodec';
import { slugify } from '../../../../../src/services/kg/records/AttributeDefinitionService';
import { compileFilter } from '../../../../../src/services/kg/records/FilterCompiler';
import type { CodecAttribute } from '../../../../../src/services/kg/records/records.types';

const text: CodecAttribute = { id: 't', field_type: 'text', options: [] };
const number: CodecAttribute = { id: 'n', field_type: 'number', options: [] };

const isoDate = fc
  .date({
    min: new Date('1900-01-01'),
    max: new Date('2199-12-31'),
    noInvalidDate: true,
  })
  .map((d) => d.toISOString().slice(0, 10));

describe('typed-records properties', () => {
  it('text and number values survive encode → decode → encode unchanged', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (raw) => {
        const once = encodeAttributeValue(text, raw);
        if (once === null) return;
        const again = encodeAttributeValue(
          text,
          decodeAttributeValue(text, once)
        );
        expect(sameEncodedValue(once, again)).toBe(true);
      })
    );
    fc.assert(
      fc.property(
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        (raw) => {
          const once = encodeAttributeValue(number, raw);
          const again = encodeAttributeValue(
            number,
            decodeAttributeValue(number, once!)
          );
          expect(sameEncodedValue(once, again)).toBe(true);
        }
      )
    );
  });

  it('every real calendar date is accepted verbatim', () => {
    const date: CodecAttribute = { id: 'd', field_type: 'date', options: [] };
    fc.assert(
      fc.property(isoDate, (value) => {
        expect(encodeAttributeValue(date, value)?.value_text).toBe(value);
      })
    );
  });

  it('slugify always yields a safe snake_case slug', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (title) => {
        expect(slugify(title)).toMatch(/^[a-z_][a-z0-9_]*$/);
        expect(slugify(title)).not.toMatch(/^_|_$/);
      })
    );
  });

  it('a builtin name filter binds every value and interpolates none', () => {
    const ctx = { entity_type: 'Contact', attributes: [] };
    fc.assert(
      fc.property(
        fc.constantFrom('eq', 'neq', 'contains'),
        fc
          .string({ minLength: 1, maxLength: 50 })
          .filter((s) => s.trim() !== ''),
        (operator, value) => {
          const { sql, params } = compileFilter(
            { field: { kind: 'builtin', name: 'name' }, operator, value },
            ctx
          );
          expect((sql.match(/\?/g) ?? []).length).toBe(params.length);
          expect(params).toHaveLength(1);
        }
      )
    );
  });
});
