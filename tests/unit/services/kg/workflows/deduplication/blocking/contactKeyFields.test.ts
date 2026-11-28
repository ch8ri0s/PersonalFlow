/**
 * contactKeyFields: shape-tolerant email/phone extraction for blocking keys,
 * and parity between the JS extractors and the SQL mirrors the historical
 * sweep's repair pass selects with. A JS/SQL disagreement either leaves a
 * null-keyed row unrepaired or re-selects it on every sweep run, so the
 * parity block drives both sides over the same inputs on real SQLite.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import fc from 'fast-check';
import {
  extractContactFields,
  extractEmail,
  extractLinkedInUrl,
  extractPhone,
  extractSharedEmail,
  extractSharedPhone,
  parseContactProperties,
  HAS_BLOCKABLE_EMAIL_SQL,
  HAS_BLOCKABLE_PHONE_SQL,
} from '../../../../../../../src/services/kg/workflows/deduplication/blocking/contactKeyFields';
import { BlockingKeyService } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { BlockingKeyRepository } from '../../../../../../../src/repositories/BlockingKeyRepository';

describe('extractSharedEmail / extractSharedPhone (DW-347)', () => {
  it("finds A's non-precedence email that is B's only one, as each side spells it", () => {
    expect(
      extractSharedEmail(
        { email: 'a@x.ch', emails: ['Shared@Y.ch'] },
        { email: 'shared@y.ch' }
      )
    ).toEqual({ a: 'Shared@Y.ch', b: 'shared@y.ch' });
  });

  it('is undefined when the two lists share nothing', () => {
    expect(
      extractSharedEmail(
        { email: 'a@x.ch', emails: ['a2@x.ch'] },
        { email: 'b@x.ch', emails: [{ address: 'b2@x.ch' }] }
      )
    ).toBeUndefined();
    expect(extractSharedEmail({}, { email: 'b@x.ch' })).toBeUndefined();
  });

  it("prefers the key of A's precedence value, then B's, when it is shared", () => {
    const a = { email: 'a@x.ch', emails: ['z@x.ch', 'm@x.ch'] };
    expect(
      extractSharedEmail(a, { email: 'm@x.ch', emails: ['A@X.ch'] })
    ).toEqual({ a: 'a@x.ch', b: 'A@X.ch' });
    expect(
      extractSharedEmail(a, { email: 'm@x.ch', emails: ['z@x.ch'] })
    ).toEqual({ a: 'm@x.ch', b: 'm@x.ch' });
  });

  it('otherwise picks the lowest normalised key, whatever the list order', () => {
    const b = { email: 'b@x.ch', emails: ['z@x.ch', 'M@x.ch'] };
    const expected = { a: 'm@x.ch', b: 'M@x.ch' };
    expect(
      extractSharedEmail({ email: 'a@x.ch', emails: ['z@x.ch', 'm@x.ch'] }, b)
    ).toEqual(expected);
    expect(
      extractSharedEmail({ email: 'a@x.ch', emails: ['m@x.ch', 'z@x.ch'] }, b)
    ).toEqual(expected);
  });

  it("a side's precedence spelling wins over another spelling of the same key", () => {
    expect(
      extractSharedEmail(
        {
          emails: ['SHARED@y.ch', { address: 'shared@y.ch', is_primary: true }],
        },
        { email: 'Shared@Y.ch' }
      )
    ).toEqual({ a: 'shared@y.ch', b: 'Shared@Y.ch' });
  });

  it('compares phones in E.164 and keeps each spelling', () => {
    expect(
      extractSharedPhone(
        { phone: '+41 79 111 22 33', phones: [{ number: '079 444 55 66' }] },
        { phone: '+41794445566' }
      )
    ).toEqual({ a: '079 444 55 66', b: '+41794445566' });
    expect(
      extractSharedPhone({ phone: '+41791112233' }, { phone: '+41794445566' })
    ).toBeUndefined();
  });

  it('DW-359: ignored addresses are dropped from both sides, precedence values included', () => {
    const ignore = (email: string) => email.toLowerCase().startsWith('info@');
    const a = { email: 'Info@acme.com', emails: ['ada@acme.com'] };
    const b = { email: 'info@acme.com', emails: ['ADA@acme.com'] };

    expect(extractSharedEmail(a, b)).toEqual({
      a: 'Info@acme.com',
      b: 'info@acme.com',
    });
    expect(extractSharedEmail(a, b, ignore)).toEqual({
      a: 'ada@acme.com',
      b: 'ADA@acme.com',
    });
    expect(
      extractSharedEmail({ email: 'info@acme.com' }, b, ignore)
    ).toBeUndefined();
  });
});

describe('extractEmail', () => {
  it('returns the singular email when it is usable', () => {
    expect(
      extractEmail({
        email: 'single@example.com',
        emails: [{ address: 'list@example.com', is_primary: true }],
      })
    ).toBe('single@example.com');
  });

  it('falls through a blank or non-string singular to the list', () => {
    const emails = [{ address: 'list@example.com' }];
    expect(extractEmail({ email: '', emails })).toBe('list@example.com');
    expect(extractEmail({ email: '   ', emails })).toBe('list@example.com');
    expect(extractEmail({ email: 42, emails })).toBe('list@example.com');
  });

  it('prefers the element flagged is_primary over the first one', () => {
    expect(
      extractEmail({
        emails: [
          { address: 'first@example.com', is_primary: false },
          { address: 'primary@example.com', is_primary: true },
        ],
      })
    ).toBe('primary@example.com');
  });

  it('honours the camelCase isPrimary flag', () => {
    expect(
      extractEmail({
        emails: [
          { address: 'first@example.com' },
          { address: 'primary@example.com', isPrimary: true },
        ],
      })
    ).toBe('primary@example.com');
  });

  it('falls back to the first element when none is flagged primary', () => {
    expect(
      extractEmail({
        emails: [
          { address: 'first@example.com' },
          { address: 'second@example.com' },
        ],
      })
    ).toBe('first@example.com');
  });

  it('reads bare-string, { address } and { value } elements', () => {
    expect(extractEmail({ emails: ['bare@example.com'] })).toBe(
      'bare@example.com'
    );
    expect(extractEmail({ emails: [{ address: 'addr@example.com' }] })).toBe(
      'addr@example.com'
    );
    expect(extractEmail({ emails: [{ value: 'value@example.com' }] })).toBe(
      'value@example.com'
    );
    expect(
      extractEmail({
        emails: [{ address: 'addr@example.com', value: 'value@example.com' }],
      })
    ).toBe('addr@example.com');
  });

  it('skips a blank primary element in favour of a usable one', () => {
    expect(
      extractEmail({
        emails: [
          { address: '  ', is_primary: true },
          null,
          { address: 42 },
          { value: 'usable@example.com' },
        ],
      })
    ).toBe('usable@example.com');
  });

  it('returns undefined for empty, missing or non-array lists', () => {
    expect(extractEmail({})).toBeUndefined();
    expect(extractEmail({ emails: [] })).toBeUndefined();
    expect(extractEmail({ emails: 'a@example.com' })).toBeUndefined();
    expect(
      extractEmail({ emails: { address: 'a@example.com' } })
    ).toBeUndefined();
    expect(
      extractEmail({ emails: ['', { address: '' }, [], 7] })
    ).toBeUndefined();
  });
});

describe('extractPhone', () => {
  it('returns the singular phone when it is usable', () => {
    expect(
      extractPhone({
        phone: '079 111 22 33',
        phones: [{ number: '079 999 88 77' }],
      })
    ).toBe('079 111 22 33');
  });

  it('reads bare-string, { number } and { value } elements, primary first', () => {
    expect(extractPhone({ phones: ['079 111 22 33'] })).toBe('079 111 22 33');
    expect(extractPhone({ phones: [{ value: '079 111 22 33' }] })).toBe(
      '079 111 22 33'
    );
    expect(
      extractPhone({
        phones: [
          { number: '079 111 22 33', is_primary: false },
          { number: '079 999 88 77', is_primary: true },
        ],
      })
    ).toBe('079 999 88 77');
  });

  it('skips values the phone normalizer cannot key', () => {
    expect(
      extractPhone({
        phone: 'n/a',
        phones: [{ number: 'ext 12', is_primary: true }, '044 555 66 77'],
      })
    ).toBe('044 555 66 77');
    expect(extractPhone({ phones: ['', 'none', '#5'] })).toBeUndefined();
  });

  it('does not read email-shaped keys for phones', () => {
    expect(
      extractPhone({ phones: [{ address: '079 111 22 33' }] })
    ).toBeUndefined();
  });
});

describe('extractLinkedInUrl / extractContactFields', () => {
  it('reads linkedin_url, else linkedinUrl, else nothing', () => {
    expect(extractLinkedInUrl({ linkedin_url: 'a', linkedinUrl: 'b' })).toBe(
      'a'
    );
    expect(extractLinkedInUrl({ linkedinUrl: 'b' })).toBe('b');
    expect(extractLinkedInUrl({ linkedin_url: 7 })).toBeUndefined();
  });

  it('flattens a stored plural-shape contact', () => {
    expect(
      extractContactFields({
        first_name: 'Jane',
        last_name: 'Doe',
        company: 'Acme',
        linkedinUrl: 'https://linkedin.com/in/jane',
        emails: [{ address: 'jane@example.com', is_primary: true }],
        phones: [{ number: '079 111 22 33', is_primary: true }],
      })
    ).toEqual({
      email: 'jane@example.com',
      phone: '079 111 22 33',
      first_name: 'Jane',
      last_name: 'Doe',
      company: 'Acme',
      linkedin_url: 'https://linkedin.com/in/jane',
    });
  });

  it('drops non-string scalar fields', () => {
    expect(
      extractContactFields({ first_name: 1, last_name: null, company: {} })
    ).toEqual({
      email: undefined,
      phone: undefined,
      first_name: undefined,
      last_name: undefined,
      company: undefined,
      linkedin_url: undefined,
    });
  });
});

describe('JS extraction / SQL predicate parity (real SQLite)', () => {
  let db: Database.Database;
  let emailStmt: Database.Statement;
  let phoneStmt: Database.Statement;
  const service = new BlockingKeyService({
    repo: {} as unknown as BlockingKeyRepository,
  });

  beforeAll(() => {
    db = new Database(':memory:');
    emailStmt = db.prepare(
      `SELECT ${HAS_BLOCKABLE_EMAIL_SQL} AS hit FROM (SELECT ? AS properties) AS e`
    );
    phoneStmt = db.prepare(
      `SELECT ${HAS_BLOCKABLE_PHONE_SQL} AS hit FROM (SELECT ? AS properties) AS e`
    );
  });

  afterAll(() => {
    db.close();
  });

  function sqlHits(raw: string | null): { email: boolean; phone: boolean } {
    return {
      email: (emailStmt.get(raw) as { hit: number }).hit === 1,
      phone: (phoneStmt.get(raw) as { hit: number }).hit === 1,
    };
  }

  /** What the sweep's backfill actually writes for these properties. */
  function jsHits(props: Record<string, unknown>): {
    email: boolean;
    phone: boolean;
  } {
    const keys = service.computeKeys(extractContactFields(props));
    return { email: keys.emailNorm !== null, phone: keys.phoneE164 !== null };
  }

  function expectParity(props: Record<string, unknown>): void {
    expect(sqlHits(JSON.stringify(props)), JSON.stringify(props)).toEqual(
      jsHits(props)
    );
  }

  it.each([
    ['singular email', { email: 'a@example.com' }, true, false],
    ['singular phone', { phone: '079 123 45 67' }, false, true],
    [
      'plural objects',
      { emails: [{ address: 'a@b.ch' }], phones: [{ number: '044 1' }] },
      true,
      true,
    ],
    [
      'plural strings',
      { emails: ['a@b.ch'], phones: ['+41 44 123'] },
      true,
      true,
    ],
    [
      'plural { value }',
      { emails: [{ value: 'a@b.ch' }], phones: [{ value: '0791234567' }] },
      true,
      true,
    ],
    ['no email/phone', { first_name: 'Only' }, false, false],
    [
      'blank values',
      { email: ' ', emails: [''], phone: '\t', phones: [{ number: '' }] },
      false,
      false,
    ],
    [
      'non-string values',
      { email: 1, emails: [{ address: 2 }], phone: 3, phones: [4] },
      false,
      false,
    ],
    [
      'non-array lists',
      { emails: 'a@b.ch', phones: { number: '0791234567' } },
      false,
      false,
    ],
    ['empty lists', { emails: [], phones: [] }, false, false],
    [
      'nested arrays',
      { emails: [['a@b.ch']], phones: [['0791234567']] },
      false,
      false,
    ],
    [
      'phone keyed by address',
      { phones: [{ address: '0791234567' }] },
      false,
      false,
    ],
    ['email keyed by number', { emails: [{ number: 'a@b.ch' }] }, false, false],
    [
      'phone digits only after a marker',
      { phones: ['ext 12', 'x5', '#7', 'poste 3', 'EXTENSION 4'] },
      false,
      false,
    ],
    ['phone digits before a marker', { phones: ['12 ext 3'] }, false, true],
    ['uppercase X is not a marker', { phones: ['X12'] }, false, true],
    [
      'blank primary, usable secondary',
      { emails: [{ address: ' ', is_primary: true }, 'b@c.ch'] },
      true,
      false,
    ],
  ])('%s', (_label, props, email, phone) => {
    expect(jsHits(props)).toEqual({ email, phone });
    expectParity(props);
  });

  it('treats malformed, empty, null and non-object properties as having nothing', () => {
    for (const raw of [
      'not json{',
      '',
      null,
      '"a@b.ch"',
      '[1,2]',
      'null',
      '42',
    ]) {
      expect(sqlHits(raw), String(raw)).toEqual({ email: false, phone: false });
    }
  });

  it('trims exactly the characters String.prototype.trim strips', () => {
    // Every BMP code point JS trims, plus U+200B (zero-width space), which
    // looks blank but is NOT trimmed by JS — so it must stay blockable.
    const blanks: string[] = [];
    for (let code = 0; code <= 0xffff; code++) {
      const char = String.fromCodePoint(code);
      if (char.trim() === '') blanks.push(char);
    }
    expect(blanks.length).toBeGreaterThan(20);
    for (const blank of blanks) {
      expectParity({ email: blank });
      expectParity({ emails: [`${blank}${blank}`] });
      expectParity({ email: `${blank}x${blank}` });
    }
    expectParity({ email: '​' });
    expect(jsHits({ email: '​' }).email).toBe(true);
  });

  it('property: arbitrary email/phone strings in every shape agree', () => {
    const chars = fc.constantFrom(
      ...'0123456789 +-().#@xXeEtTpPoOsSnN/'.split(''),
      '\t',
      '\n',
      ' ',
      '　'
    );
    const text = fc.string({ unit: chars, maxLength: 12 });
    const element = fc.oneof(
      text,
      fc.record({ address: text }),
      fc.record({ number: text }),
      fc.record({ value: text }),
      fc.record({ number: text, is_primary: fc.boolean() }),
      fc.record({ address: text, value: text, isPrimary: fc.boolean() }),
      fc.constant(null),
      fc.integer()
    );
    const props = fc.record(
      {
        email: fc.oneof(text, fc.integer()),
        emails: fc.oneof(fc.array(element, { maxLength: 3 }), text),
        phone: fc.oneof(text, fc.integer()),
        phones: fc.oneof(fc.array(element, { maxLength: 3 }), text),
      },
      { requiredKeys: [] }
    );

    fc.assert(
      fc.property(props, (p) => {
        expectParity(p);
      }),
      { numRuns: 500 }
    );
  });
});

describe('parseContactProperties (DW-282)', () => {
  it('parses an object and degrades everything else to {}', () => {
    expect(parseContactProperties('{"first_name":"Ada"}')).toEqual({
      first_name: 'Ada',
    });
    expect(parseContactProperties(null)).toEqual({});
    expect(parseContactProperties(undefined)).toEqual({});
    expect(parseContactProperties('')).toEqual({});
    expect(parseContactProperties('{not json')).toEqual({});
    expect(parseContactProperties('[1,2]')).toEqual({});
    expect(parseContactProperties('"text"')).toEqual({});
    expect(parseContactProperties('null')).toEqual({});
  });
});
