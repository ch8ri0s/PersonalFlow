/**
 * Property-based tests for IPC key transforms (fast-check)
 *
 * The backend speaks snake_case, the renderer speaks camelCase, and this
 * boundary is non-negotiable (see CLAUDE.md). These properties pin the
 * contract mechanically: camelCase -> snake_case -> camelCase is the
 * identity for every valid identifier and for every nested payload shape,
 * leaf values are never altered, and a snake_case payload is a fixed
 * point of the snake transform.
 *
 * House rule: properties use plain `it()` + `fc.assert(fc.property(...))`
 * (NOT @fast-check/vitest's `test.prop`) — Stryker's vitest-runner cannot
 * re-select test.prop-wrapped tests during the mutation phase, which makes
 * them invisible to mutation testing.
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  camelToSnake,
  snakeToCamel,
  deepTransformKeysToSnake,
  deepTransformKeysToCamel,
} from '../../../../src/renderer/src/ipc/transforms';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = LOWER.toUpperCase();
const LOWER_DIGITS = `${LOWER}0123456789`;

const charsOf = (alphabet: string): fc.Arbitrary<string> =>
  fc.constantFrom(...alphabet.split(''));

const lowerWord = (minLength: number, maxLength: number) =>
  fc
    .array(charsOf(LOWER), { minLength, maxLength })
    .map((chars) => chars.join(''));

/** e.g. "Bar9" — an uppercase letter followed by lowercase/digits */
const camelSegment = fc
  .tuple(charsOf(UPPER), fc.array(charsOf(LOWER_DIGITS), { maxLength: 5 }))
  .map(([head, tail]) => head + tail.join(''));

/** Valid camelCase identifiers, e.g. "foo", "fooBar2Baz" */
const camelIdentifier = fc
  .tuple(lowerWord(1, 6), fc.array(camelSegment, { maxLength: 4 }))
  .map(([head, segments]) => head + segments.join(''));

/** e.g. "bar9" — a lowercase letter followed by lowercase/digits */
const snakeSegment = fc
  .tuple(charsOf(LOWER), fc.array(charsOf(LOWER_DIGITS), { maxLength: 5 }))
  .map(([head, tail]) => head + tail.join(''));

/** Valid snake_case identifiers, e.g. "foo", "foo_bar2_baz" */
const snakeIdentifier = fc
  .array(snakeSegment, { minLength: 1, maxLength: 4 })
  .map((segments) => segments.join('_'));

const leafValue = fc.oneof(
  fc.string({ maxLength: 12 }),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.double({ noNaN: true })
);

/** Nested payloads whose keys (at every depth) are camelCase */
const camelPayload = fc.object({
  key: camelIdentifier,
  values: [leafValue],
  maxDepth: 3,
  maxKeys: 6,
});

describe('IPC key transform properties', () => {
  it('snakeToCamel inverts camelToSnake on every camelCase identifier', () => {
    fc.assert(
      fc.property(camelIdentifier, (identifier) => {
        expect(snakeToCamel(camelToSnake(identifier))).toBe(identifier);
      })
    );
  });

  it('camelToSnake inverts snakeToCamel on every snake_case identifier', () => {
    fc.assert(
      fc.property(snakeIdentifier, (identifier) => {
        expect(camelToSnake(snakeToCamel(identifier))).toBe(identifier);
      })
    );
  });

  it('camelToSnake output never contains an uppercase character', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (anyString) => {
        expect(/[A-Z]/.test(camelToSnake(anyString))).toBe(false);
      })
    );
  });

  it('deep snake->camel roundtrip is the identity on camelCase payloads', () => {
    fc.assert(
      fc.property(camelPayload, (payload) => {
        const roundtripped = deepTransformKeysToCamel(
          deepTransformKeysToSnake(payload)
        );
        expect(roundtripped).toEqual(payload);
      })
    );
  });

  it('a snake_case payload is a fixed point of the snake transform', () => {
    fc.assert(
      fc.property(camelPayload, (payload) => {
        const snake = deepTransformKeysToSnake(payload);
        expect(deepTransformKeysToSnake(snake)).toEqual(snake);
      })
    );
  });

  it('scalar leaves pass through both transforms unchanged', () => {
    fc.assert(
      fc.property(leafValue, (leaf) => {
        expect(deepTransformKeysToSnake(leaf)).toBe(leaf);
        expect(deepTransformKeysToCamel(leaf)).toBe(leaf);
      })
    );
  });

  it('arrays keep their length and element order through both transforms', () => {
    fc.assert(
      fc.property(fc.array(leafValue, { maxLength: 10 }), (values) => {
        expect(deepTransformKeysToSnake(values)).toEqual(values);
        expect(deepTransformKeysToCamel(values)).toEqual(values);
      })
    );
  });
});
