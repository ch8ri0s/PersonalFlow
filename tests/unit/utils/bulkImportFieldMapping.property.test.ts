/**
 * Property tests for CSV PersonalFlowField → KG snake_case conversion.
 *
 * House rule: plain `it()` + `fc.assert(fc.property(...))`.
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  PERSONALFLOW_FIELD_TO_KG,
  normalizeMappedContactData,
  toKgImportField,
  type PersonalFlowField,
} from '../../../src/types/bulkImport';

const UI_FIELDS = Object.keys(PERSONALFLOW_FIELD_TO_KG) as PersonalFlowField[];

describe('toKgImportField', () => {
  it('maps every PersonalFlowField to its KG key and leaves unknown keys intact', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (field) => {
        const mapped = toKgImportField(field);
        if (
          Object.prototype.hasOwnProperty.call(PERSONALFLOW_FIELD_TO_KG, field)
        ) {
          expect(mapped).toBe(
            PERSONALFLOW_FIELD_TO_KG[field as PersonalFlowField]
          );
        } else {
          expect(mapped).toBe(field);
        }
      })
    );
  });
});

describe('normalizeMappedContactData', () => {
  it('rewrites UI camelCase keys and preserves values', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...UI_FIELDS),
        fc.string({ maxLength: 30 }),
        (field, value) => {
          const normalized = normalizeMappedContactData({ [field]: value });
          expect(normalized).toEqual({
            [PERSONALFLOW_FIELD_TO_KG[field]]: value,
          });
        }
      )
    );
  });
});
