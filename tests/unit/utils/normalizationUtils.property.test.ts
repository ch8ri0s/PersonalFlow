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
 *
 * House rule: properties use plain `it()` + `fc.assert(fc.property(...))`
 * (NOT @fast-check/vitest's `test.prop`) — Stryker's vitest-runner cannot
 * re-select test.prop-wrapped tests during the mutation phase.
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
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
  it('output contains only digits, for any input', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (input) => {
        expect(normalizePhone(input)).toMatch(/^[0-9]*$/);
      })
    );
  });

  it('output is a suffix of the raw digit extraction, at most 2 digits shorter', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (input) => {
        const digits = input.replace(/\D/g, '');
        const output = normalizePhone(input);
        expect(digits.endsWith(output)).toBe(true);
        expect(digits.length - output.length).toBeLessThanOrEqual(2);
      })
    );
  });

  it('is idempotent whenever the output has no leading 00', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (input) => {
        const output = normalizePhone(input);
        fc.pre(!output.startsWith('00'));
        expect(normalizePhone(output)).toBe(output);
      })
    );
  });

  it('stripping a country code only ever removes a leading prefix', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.constantFrom('1', '41', '44', '49', '33'),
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
      )
    );
  });
});

describe('normalizeDomain properties', () => {
  it('output is lowercase with no protocol, path, query or fragment', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (input) => {
        const output = normalizeDomain(input);
        expect(output).toBe(output.toLowerCase());
        expect(output.includes('/')).toBe(false);
        expect(output.includes('?')).toBe(false);
        expect(output.includes('#')).toBe(false);
      })
    );
  });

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

  it('already-clean domains are returned unchanged (identity)', () => {
    fc.assert(
      fc.property(cleanDomain, (domain) => {
        expect(normalizeDomain(domain)).toBe(domain);
      })
    );
  });

  it('protocol and www prefixes reduce to the clean domain', () => {
    fc.assert(
      fc.property(
        cleanDomain,
        fc.constantFrom('http://', 'https://', ''),
        (domain, protocol) => {
          expect(normalizeDomain(`${protocol}www.${domain}`)).toBe(domain);
          expect(normalizeDomain(`${protocol}${domain}`)).toBe(domain);
        }
      )
    );
  });
});

describe('normalizeCompanyName properties', () => {
  it('output is lowercase, trimmed, and single-spaced', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 50 }), (input) => {
        const output = normalizeCompanyName(input);
        expect(output).toBe(output.toLowerCase());
        expect(output).toBe(output.trim());
        expect(output.includes('  ')).toBe(false);
      })
    );
  });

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

  it('clean lowercase names are a fixed point of normalization', () => {
    fc.assert(
      fc.property(baseName, (base) => {
        expect(normalizeCompanyName(base)).toBe(base);
      })
    );
  });

  it('legal suffixes never change the normalized identity of a company', () => {
    fc.assert(
      fc.property(baseName, legalSuffix, (base, suffix) => {
        expect(normalizeCompanyName(base + suffix)).toBe(
          normalizeCompanyName(base)
        );
      })
    );
  });
});
