// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — one vCard → bulk-import contact data.
 */
import { afterEach, describe, it, expect } from 'vitest';
import { parseVCardText } from '../../../../../../src/services/kg/workflows/vcard/vcardParser';
import {
  mapVCard,
  toContactData,
} from '../../../../../../src/services/kg/workflows/vcard/vcardToContact';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../../../../src/services/kg/contacts/phoneNumberUtils';

afterEach(() => _resetSystemDefaultCountryForTest());

function mapOne(...lines: string[]) {
  const { cards } = parseVCardText(
    ['BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD'].join('\r\n')
  );
  return mapVCard(cards[0]!);
}

function contactOf(...lines: string[]) {
  const mapped = mapOne(...lines);
  if (mapped.kind !== 'contact') throw new Error(`got ${mapped.kind}`);
  return toContactData(mapped.draft);
}

describe('mapVCard', () => {
  it('carries names, emails, phones, org, title, notes and addresses', () => {
    const data = contactOf(
      'N:Lovelace;Ada;;;',
      'FN:Ada Lovelace',
      'EMAIL;TYPE=work:Ada@Example.com',
      'EMAIL;TYPE=home:ada@home.example',
      'TEL;TYPE=cell:+44 20 7946 0958',
      'TEL;TYPE=work:+44 20 7946 0000',
      'ORG:Analytical Engines Ltd;Research',
      'TITLE:Mathematician',
      'NOTE:First programmer\\, really.',
      'ADR;TYPE=home:;;12 St James\\, Square;London;;SW1Y 4JH;United Kingdom'
    );
    expect(data).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
      emails: [
        { address: 'ada@home.example', type: 'personal', is_primary: false },
      ],
      phone: '+44 20 7946 0958',
      phones: [{ number: '+44 20 7946 0000', type: 'work', is_primary: false }],
      company: 'Analytical Engines Ltd',
      job_title: 'Mathematician',
      notes: 'First programmer, really.',
      addresses: [
        {
          type: 'home',
          street: '12 St James, Square',
          city: 'London',
          postal_code: 'SW1Y 4JH',
          country: 'United Kingdom',
        },
      ],
      location: 'London, United Kingdom',
    });
  });

  it('puts the preferred email first and never repeats it in emails[]', () => {
    const data = contactOf(
      'FN:Pref Person',
      'EMAIL:second@example.com',
      'EMAIL;TYPE=pref:first@example.com',
      'EMAIL:FIRST@example.com'
    );
    expect(data.email).toBe('first@example.com');
    expect(data.emails).toEqual([
      { address: 'second@example.com', type: 'other', is_primary: false },
    ]);
  });

  it('never puts one number in both phone and phones[] across formats', () => {
    setSystemDefaultCountry('CH');
    const contact = contactOf(
      'FN:Kim Two',
      'TEL;TYPE=CELL:+41 79 123 45 67',
      'TEL;TYPE=HOME:079 123 45 67'
    );
    expect(contact.phone).toBe('+41 79 123 45 67');
    expect(contact.phones ?? []).toEqual([]);
  });

  it('drops EMAIL values that are not addresses', () => {
    const contact = contactOf('FN:Lea Three', 'EMAIL:n/a', 'EMAIL:-');
    expect(contact.email).toBeUndefined();
    expect(contact.emails ?? []).toEqual([]);
  });

  it('reads 4.0 tel: URIs and PREF=1', () => {
    const data = contactOf(
      'FN:Uri Person',
      'TEL;VALUE=uri;TYPE=home:tel:+1-555-555-0199',
      'TEL;VALUE=uri;TYPE=cell;PREF=1:tel:+1-555-555-0100'
    );
    expect(data.phone).toBe('+1-555-555-0100');
    expect(data.phones).toEqual([
      { number: '+1-555-555-0199', type: 'home', is_primary: false },
    ]);
  });

  it('splits FN when N is missing', () => {
    expect(contactOf('FN:Jean-Pierre de la Tour')).toMatchObject({
      first_name: 'Jean-Pierre',
      last_name: 'de la Tour',
    });
  });

  it('uses the email (then the phone) as first name when there is no name', () => {
    expect(contactOf('EMAIL:nobody@example.com')).toMatchObject({
      first_name: 'nobody@example.com',
      email: 'nobody@example.com',
    });
    expect(contactOf('TEL:+41 21 555 01 01')).toMatchObject({
      first_name: '+41 21 555 01 01',
      phone: '+41 21 555 01 01',
    });
  });

  it('reports an entry with no name, email or phone', () => {
    expect(mapOne('ORG:Mystery Corp')).toEqual({
      kind: 'no_name',
      name: 'Mystery Corp',
    });
    expect(mapOne('NOTE:nothing')).toEqual({ kind: 'no_name' });
  });

  it('reports group cards by name', () => {
    expect(mapOne('KIND:group', 'FN:Book club')).toEqual({
      kind: 'group',
      name: 'Book club',
    });
    expect(mapOne('KIND:group', 'N:Club;Book;;;')).toEqual({
      kind: 'group',
      name: 'Club Book',
    });
    expect(mapOne('X-ADDRESSBOOKSERVER-KIND:group', 'FN:Family')).toEqual({
      kind: 'group',
      name: 'Family',
    });
  });

  it('ignores PHOTO and CATEGORIES on a contact', () => {
    const data = contactOf(
      'FN:Pic Person',
      'PHOTO;ENCODING=b;TYPE=JPEG:AAAA',
      'CATEGORIES:Friends,Work'
    );
    expect(data).toEqual({ first_name: 'Pic', last_name: 'Person' });
  });

  it('keeps the UID on the draft for collapsing', () => {
    const mapped = mapOne('FN:Uid Person', 'UID:urn:uuid:1234');
    expect(mapped.kind === 'contact' && mapped.draft.uid).toBe('urn:uuid:1234');
  });
});
