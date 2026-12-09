// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.4: the pure phone matcher — query parsing, needles, stored digits
 * and matching, across the whole I/O matrix of the spec. The system country
 * is pinned per test so results do not depend on the machine locale.
 */
import { describe, it, expect, afterEach } from 'vitest';
import {
  MIN_PHONE_DIGITS,
  PHONE_QUERY_MAX_CHARS,
  buildPhoneNeedles,
  parseContactQuery,
  phoneMatches,
  splitPhoneExtension,
  storedPhoneDigits,
} from '../../../../../src/services/kg/contacts/phoneQuery';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../../../src/services/kg/contacts/phoneNumberUtils';

/** Parse `query` and match it against `stored`, as the service does. */
function matches(
  query: string,
  stored: string,
  countries: (string | null)[] = []
): boolean {
  const { phone } = parseContactQuery(query);
  if (!phone) return false;
  return phoneMatches(
    buildPhoneNeedles(phone, countries),
    storedPhoneDigits(stored)
  );
}

afterEach(() => {
  _resetSystemDefaultCountryForTest();
});

describe('splitPhoneExtension', () => {
  it.each([
    ['+41791234567 x123', '+41791234567', '123'],
    ['+41791234567x123', '+41791234567', '123'],
    ['079 123 45 67 ext. 4', '079 123 45 67', '4'],
    ['079 123 45 67 ext 4', '079 123 45 67', '4'],
    ['079 123 45 67 extension 4', '079 123 45 67', '4'],
    ['079 123 45 67 #12', '079 123 45 67', '12'],
    ['+41791234567;ext=5', '+41791234567', '5'],
    ['+41791234567 ; ext = 5', '+41791234567', '5'],
  ])('splits %j into %j and %j', (input, main, extension) => {
    expect(splitPhoneExtension(input)).toEqual({ main, extension });
  });

  it('leaves a number without an extension whole', () => {
    expect(splitPhoneExtension(' +41791234567 ')).toEqual({
      main: '+41791234567',
      extension: null,
    });
  });
});

describe('parseContactQuery', () => {
  it('takes a formatted number as the phone run with an empty text leg', () => {
    expect(parseContactQuery('+41 (79) 123-45-67')).toEqual({
      phone: { raw: '+41 (79) 123-45-67', digits: '41791234567' },
      text: '',
    });
  });

  it('runs no phone leg under 4 digits and keeps the whole query for the text leg', () => {
    expect(parseContactQuery('123')).toEqual({ phone: null, text: '123' });
    expect(parseContactQuery('Rue 12')).toEqual({
      phone: null,
      text: 'Rue 12',
    });
    expect(parseContactQuery('Alice')).toEqual({ phone: null, text: 'Alice' });
  });

  it('runs the phone leg from exactly 4 digits', () => {
    expect(MIN_PHONE_DIGITS).toBe(4);
    expect(parseContactQuery('4567').phone?.digits).toBe('4567');
    expect(parseContactQuery('12 3').phone).toBeNull();
  });

  it('gives the text leg the non-phone tokens of a mixed query', () => {
    expect(parseContactQuery('Al 1234')).toEqual({
      phone: { raw: '1234', digits: '1234' },
      text: 'Al',
    });
    expect(parseContactQuery('Al  1234  Smith')).toEqual({
      phone: { raw: '1234', digits: '1234' },
      text: 'Al Smith',
    });
  });

  it.each([
    ['anna.2024@example.com'],
    ['jdoe2024'],
    ['2024abc'],
    ['Room#1234a'],
  ])('finds no phone run inside the word %j', (query) => {
    expect(parseContactQuery(query)).toEqual({ phone: null, text: query });
  });

  it('accepts a run that meets a comma, a semicolon or an attached extension', () => {
    expect(parseContactQuery('0791234567, Al')).toEqual({
      phone: { raw: '0791234567', digits: '0791234567' },
      text: 'Al',
    });
    expect(parseContactQuery('4567x123').phone?.digits).toBe('4567');
  });

  it('picks the run with the most digits', () => {
    expect(parseContactQuery('12 Al 079 123 45 67').phone?.digits).toBe(
      '0791234567'
    );
  });

  it.each([
    ['079 123 45 67 x123'],
    ['079 123 45 67 ext. 4'],
    ['079 123 45 67 #12'],
    ['0791234567;ext=5'],
  ])('drops the extension of %j from both legs', (query) => {
    expect(parseContactQuery(query)).toEqual({
      phone: expect.objectContaining({ digits: '0791234567' }),
      text: '',
    });
  });

  it('only reads the first 64 characters for the phone run', () => {
    expect(PHONE_QUERY_MAX_CHARS).toBe(64);
    // 60 + 1 + 3 = 64: only "079" is inside the window — under 4 digits.
    expect(parseContactQuery(`${'a'.repeat(60)} 0791234567`).phone).toBeNull();
    expect(parseContactQuery(`${'a'.repeat(59)} 0791234567`).phone).toEqual({
      raw: '0791',
      digits: '0791',
    });
  });

  it('truncates an over-length query instead of throwing', () => {
    const query = `${'9'.repeat(10)} ${'x'.repeat(246)}`;
    expect(query).toHaveLength(257);
    expect(parseContactQuery(query).phone?.digits).toBe('9999999999');
  });
});

describe('buildPhoneNeedles', () => {
  it('strips a leading + or 00 and one trunk 0 from the raw digits', () => {
    setSystemDefaultCountry('US');
    expect(
      buildPhoneNeedles({ raw: '0041791234567', digits: '0041791234567' })
    ).toEqual(expect.arrayContaining(['41791234567', '041791234567']));
    expect(
      buildPhoneNeedles({ raw: '0791234567', digits: '0791234567' })
    ).toEqual(expect.arrayContaining(['0791234567', '791234567']));
  });

  it('adds the E.164 digits and national number for each stored country', () => {
    setSystemDefaultCountry('US');
    const needles = buildPhoneNeedles(
      { raw: '079 123 45 67', digits: '0791234567' },
      ['ch', 'nowhere', null]
    );
    expect(needles).toEqual(
      expect.arrayContaining(['41791234567', '791234567'])
    );
  });

  it('drops needles under 4 digits and duplicates', () => {
    setSystemDefaultCountry('FR');
    expect(buildPhoneNeedles({ raw: '0123', digits: '0123' })).toEqual([
      '0123',
    ]);
  });
});

describe('storedPhoneDigits', () => {
  it('reads the digits of a stored number without its extension', () => {
    expect(storedPhoneDigits('+41791234567 x123')).toBe('41791234567');
    expect(storedPhoneDigits('12-34-5678')).toBe('12345678');
    expect(storedPhoneDigits(null)).toBe('');
    expect(storedPhoneDigits('')).toBe('');
  });
});

describe('phoneMatches', () => {
  it('matches when a needle is a substring of the stored digits', () => {
    expect(phoneMatches(['4567'], '41791234567')).toBe(true);
    expect(phoneMatches(['9999', '4567'], '41791234567')).toBe(true);
    expect(phoneMatches(['9999'], '41791234567')).toBe(false);
    expect(phoneMatches(['4567'], '')).toBe(false);
  });
});

describe('I/O matrix (spec Story 90.4)', () => {
  const CH = '+41791234567';

  it('CH national vs E.164, system country FR: match via the trunk-stripped needle', () => {
    setSystemDefaultCountry('FR');
    expect(matches('079 123 45 67', CH)).toBe(true);
  });

  it.each([['+41 (79) 123-45-67'], ['0041791234567']])(
    'E.164 query %j in any punctuation: match',
    (query) => {
      setSystemDefaultCountry('US');
      expect(matches(query, CH)).toBe(true);
    }
  );

  it('national form with the stored country, system country US: match', () => {
    setSystemDefaultCountry('US');
    expect(matches('0791234567', CH, ['CH'])).toBe(true);
  });

  it('US national form: match', () => {
    setSystemDefaultCountry('US');
    expect(matches('(555) 123-4567', '+15551234567')).toBe(true);
  });

  it.each([['4567'], ['123 45']])('partial %j: match', (query) => {
    setSystemDefaultCountry('CH');
    expect(matches(query, CH)).toBe(true);
    expect(matches(query, '+33612000000')).toBe(false);
  });

  it('too short: no phone leg', () => {
    expect(parseContactQuery('123').phone).toBeNull();
    expect(matches('123', CH)).toBe(false);
  });

  it.each([['079 123 45 67 x123'], ['079 123 45 67 ext. 4']])(
    'extension in %j: ignored',
    (query) => {
      setSystemDefaultCountry('CH');
      expect(matches(query, CH)).toBe(true);
      expect(matches(query, `${CH} x99`)).toBe(true);
    }
  );

  it('unparsed stored raw number matches on its digits', () => {
    setSystemDefaultCountry('CH');
    expect(matches('345678', '12-34-5678')).toBe(true);
  });

  it('a different number does not match', () => {
    setSystemDefaultCountry('CH');
    expect(matches('079 765 43 21', CH)).toBe(false);
  });
});
