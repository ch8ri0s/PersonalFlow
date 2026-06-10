/**
 * Property-based tests for IPC key transforms (fast-check)
 *
 * The backend speaks snake_case, the renderer speaks camelCase, and this
 * boundary is non-negotiable (see CLAUDE.md). These properties pin the
 * contract mechanically: camelCase -> snake_case -> camelCase is the
 * identity for every valid identifier and for every nested payload shape,
 * leaf values are never altered, and a snake_case payload is a fixed
 * point of the snake transform.
 */

import { describe, expect } from 'vitest';
import { test, fc } from '@fast-check/vitest';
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
  test.prop([camelIdentifier])(
    'snakeToCamel inverts camelToSnake on every camelCase identifier',
    (identifier) => {
      expect(snakeToCamel(camelToSnake(identifier))).toBe(identifier);
    }
  );

  test.prop([snakeIdentifier])(
    'camelToSnake inverts snakeToCamel on every snake_case identifier',
    (identifier) => {
      expect(camelToSnake(snakeToCamel(identifier))).toBe(identifier);
    }
  );

  test.prop([fc.string({ maxLength: 30 })])(
    'camelToSnake output never contains an uppercase character',
    (anyString) => {
      expect(/[A-Z]/.test(camelToSnake(anyString))).toBe(false);
    }
  );

  test.prop([camelPayload])(
    'deep snake->camel roundtrip is the identity on camelCase payloads',
    (payload) => {
      const roundtripped = deepTransformKeysToCamel(
        deepTransformKeysToSnake(payload)
      );
      expect(roundtripped).toEqual(payload);
    }
  );

  test.prop([camelPayload])(
    'a snake_case payload is a fixed point of the snake transform',
    (payload) => {
      const snake = deepTransformKeysToSnake(payload);
      expect(deepTransformKeysToSnake(snake)).toEqual(snake);
    }
  );

  test.prop([leafValue])(
    'scalar leaves pass through both transforms unchanged',
    (leaf) => {
      expect(deepTransformKeysToSnake(leaf)).toBe(leaf);
      expect(deepTransformKeysToCamel(leaf)).toBe(leaf);
    }
  );

  test.prop([fc.array(leafValue, { maxLength: 10 })])(
    'arrays keep their length and element order through both transforms',
    (values) => {
      expect(deepTransformKeysToSnake(values)).toEqual(values);
      expect(deepTransformKeysToCamel(values)).toEqual(values);
    }
  );
});
