/**
 * Property-based tests for normalization utilities (fast-check)
 *
 * Safety and algebraic invariants of the deduplication normalizers,
 * verified across generated inputs (including arbitrary Unicode):
 *
 * - normalizePhone: digit-only output, suffix-of-digits relationship,
 *   conditional idempotence, country-code stripping monotonicity.
 * - normalizeDomain: lowercase / no-path output, identity on clean domains.
 * - normalizeCompanyName: lowercase, trimmed, single-spaced output, and
 *   legal-suffix invariance (the function's reason to exist).
 *
 * Deliberate non-properties (documented single-pass behaviors found while
 * writing this suite — kept out of the assertions):
 * - normalizePhone('0000') -> '00' (the '00' prefix is stripped once),
 *   hence idempotence is only asserted when the output has no '00' prefix.
 * - normalizeDomain strips a single leading 'www.' ('www.www.x' keeps one)
 *   and can keep a trailing space when a path follows one ('a /x' -> 'a ').
 * - normalizeCompanyName removes one leading 'the ' per call.
 */

import { describe, expect } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import {
  normalizePhone,
  normalizeDomain,
  normalizeCompanyName,
} from '../../../src/utils/normalizationUtils';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

const charsOf = (alphabet: string): fc.Arbitrary<string> =>
  fc.constantFrom(...alphabet.split(''));

describe('normalizePhone properties', () => {
  test.prop([fc.string({ maxLength: 40 })])(
    'output contains only digits, for any input',
    (input) => {
      expect(normalizePhone(input)).toMatch(/^[0-9]*$/);
    }
  );

  test.prop([fc.string({ maxLength: 40 })])(
    'output is a suffix of the raw digit extraction, at most 2 digits shorter',
    (input) => {
      const digits = input.replace(/\D/g, '');
      const output = normalizePhone(input);
      expect(digits.endsWith(output)).toBe(true);
      expect(digits.length - output.length).toBeLessThanOrEqual(2);
    }
  );

  test.prop([fc.string({ maxLength: 40 })])(
    'is idempotent whenever the output has no leading 00',
    (input) => {
      const output = normalizePhone(input);
      fc.pre(!output.startsWith('00'));
      expect(normalizePhone(output)).toBe(output);
    }
  );

  test.prop([
    fc.string({ maxLength: 40 }),
    fc.constantFrom('1', '41', '44', '49', '33'),
  ])(
    'stripping a country code only ever removes a leading prefix',
    (input, countryCode) => {
      const base = normalizePhone(input);
      const stripped = normalizePhone(input, {
        stripCountryCode: true,
        countryCode,
      });
      expect(base.endsWith(stripped)).toBe(true);
      if (!base.startsWith(countryCode)) {
        expect(stripped).toBe(base);
      }
    }
  );
});

describe('normalizeDomain properties', () => {
  test.prop([fc.string({ maxLength: 60 })])(
    'output is lowercase with no protocol, path, query or fragment',
    (input) => {
      const output = normalizeDomain(input);
      expect(output).toBe(output.toLowerCase());
      expect(output.includes('/')).toBe(false);
      expect(output.includes('?')).toBe(false);
      expect(output.includes('#')).toBe(false);
    }
  );

  const domainLabel = fc
    .tuple(
      charsOf(LOWER),
      fc.array(charsOf(`${LOWER}${DIGITS}-`), { maxLength: 6 })
    )
    .map(([head, tail]) => head + tail.join(''));

  const cleanDomain = fc
    .array(domainLabel, { minLength: 1, maxLength: 4 })
    .map((labels) => labels.join('.'))
    .filter((domain) => !domain.startsWith('www.'));

  test.prop([cleanDomain])(
    'already-clean domains are returned unchanged (identity)',
    (domain) => {
      expect(normalizeDomain(domain)).toBe(domain);
    }
  );

  test.prop([cleanDomain, fc.constantFrom('http://', 'https://', '')])(
    'protocol and www prefixes reduce to the clean domain',
    (domain, protocol) => {
      expect(normalizeDomain(`${protocol}www.${domain}`)).toBe(domain);
      expect(normalizeDomain(`${protocol}${domain}`)).toBe(domain);
    }
  );
});

describe('normalizeCompanyName properties', () => {
  test.prop([fc.string({ maxLength: 50 })])(
    'output is lowercase, trimmed, and single-spaced',
    (input) => {
      const output = normalizeCompanyName(input);
      expect(output).toBe(output.toLowerCase());
      expect(output).toBe(output.trim());
      expect(output.includes('  ')).toBe(false);
    }
  );

  // Words that could themselves be parsed as legal suffixes are excluded;
  // all other generated words must survive normalization untouched.
  const SUFFIX_WORDS = new Set([
    'corp',
    'gmbh',
    'sarl',
    'company',
    'corporation',
    'incorporated',
  ]);

  const companyWord = fc
    .array(charsOf(LOWER), { minLength: 4, maxLength: 8 })
    .map((chars) => chars.join(''))
    .filter((word) => !SUFFIX_WORDS.has(word));

  const baseName = fc
    .array(companyWord, { minLength: 1, maxLength: 3 })
    .map((words) => words.join(' '));

  const legalSuffix = fc.constantFrom(
    ' Inc.',
    ' Inc',
    ', Inc.',
    ' LLC',
    ', LLC',
    ' Ltd.',
    ' GmbH',
    ' AG',
    ' Corp.',
    ' Corporation'
  );

  test.prop([baseName])(
    'clean lowercase names are a fixed point of normalization',
    (base) => {
      expect(normalizeCompanyName(base)).toBe(base);
    }
  );

  test.prop([baseName, legalSuffix])(
    'legal suffixes never change the normalized identity of a company',
    (base, suffix) => {
      expect(normalizeCompanyName(base + suffix)).toBe(
        normalizeCompanyName(base)
      );
    }
  );
});
