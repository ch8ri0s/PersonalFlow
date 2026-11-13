// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * outlookContactMapper — Story 54.2: `$select` is exactly the fields the
 * Outlook consent manifest discloses, and the payload is a neutral
 * projection in Apple's raw-record keys with no Graph metadata.
 */
import { describe, it, expect } from 'vitest';
import {
  OUTLOOK_CONTACT_CONTENT_FIELDS,
  OUTLOOK_CONTACT_SELECT,
  changeKeyOf,
  isPartialEntry,
  isRemovedEntry,
  toOutlookRawRecord,
  type GraphContact,
} from '../../../../src/plugins/outlook/sync/outlookContactMapper';
import { contentHash } from '../../../../src/services/kg/sync/contentHash';
import { getIntegrationManifest } from '../../../../src/services/kg/privacy/IntegrationManifest';

const FULL: GraphContact = {
  id: 'AAMk-1',
  changeKey: 'ck-1',
  parentFolderId: 'folder-1',
  givenName: ' Ada ',
  surname: 'Lovelace',
  displayName: 'Ada Lovelace',
  emailAddresses: [
    { name: 'Ada', address: 'Ada@Example.com ' },
    { name: 'dup', address: 'ada@example.com' },
    { name: 'empty', address: '' },
  ],
  businessPhones: ['+44 20 7946 0000', ' '],
  homePhones: ['+44 20 7946 0001'],
  mobilePhone: '+44 7700 900000',
  companyName: 'Analytical Engines Ltd',
  jobTitle: 'Mathematician',
  '@odata.etag': 'W/"abc"',
};

describe('$select', () => {
  it('is exactly the delta bookkeeping plus the manifest-disclosed fields', () => {
    expect(OUTLOOK_CONTACT_SELECT).toBe(
      'id,changeKey,parentFolderId,givenName,surname,displayName,emailAddresses,businessPhones,homePhones,mobilePhone,companyName,jobTitle'
    );
  });

  it('reads only what the Outlook consent manifest discloses', () => {
    const disclosed = getIntegrationManifest('outlook')!.accessed_data.map(
      (field) => field.label_key.split('.').pop()
    );
    // Every content field maps to a disclosed category, and every contact
    // category the manifest discloses is read.
    const category: Record<string, string> = {
      givenName: 'contactNames',
      surname: 'contactNames',
      displayName: 'contactNames',
      emailAddresses: 'emailAddresses',
      businessPhones: 'phoneNumbers',
      homePhones: 'phoneNumbers',
      mobilePhone: 'phoneNumbers',
      companyName: 'companyInfo',
      jobTitle: 'companyInfo',
    };
    expect(Object.keys(category).sort()).toEqual(
      [...OUTLOOK_CONTACT_CONTENT_FIELDS].sort()
    );
    for (const field of OUTLOOK_CONTACT_CONTENT_FIELDS) {
      expect(disclosed).toContain(category[field]);
    }
    // Photos are disclosed but fetched outside `$select` (`/photo/$value`,
    // Story 54.3); the account email comes from `User.Read`.
    expect(new Set(Object.values(category))).toEqual(
      new Set(
        disclosed.filter(
          (label) => label !== 'accountEmail' && label !== 'contactPhotos'
        )
      )
    );
    expect(disclosed).toContain('contactPhotos');
  });
});

describe('toOutlookRawRecord', () => {
  it('projects onto Apple raw-record keys with no Graph metadata', () => {
    const record = toOutlookRawRecord(FULL);

    expect(record).toEqual({
      ident: 'AAMk-1',
      first_name: 'Ada',
      last_name: 'Lovelace',
      organization: 'Analytical Engines Ltd',
      job_title: 'Mathematician',
      methods: [
        { method_type: 'email', value: 'ada@example.com', label: 'other' },
        { method_type: 'phone', value: '+44 20 7946 0000', label: 'business' },
        { method_type: 'phone', value: '+44 20 7946 0001', label: 'home' },
        { method_type: 'phone', value: '+44 7700 900000', label: 'mobile' },
      ],
    });
    const json = JSON.stringify(record);
    expect(json).not.toMatch(/changeKey|parentFolderId|@odata|ck-1|folder-1/);
  });

  it('hashes identically whatever the changeKey or folder (a move or a cosmetic rewrite is not a change)', () => {
    const moved = { ...FULL, changeKey: 'ck-99', parentFolderId: 'folder-2' };
    expect(contentHash(toOutlookRawRecord(moved))).toBe(
      contentHash(toOutlookRawRecord(FULL))
    );
  });

  it('uses the display name as the first name only when both names are empty', () => {
    expect(
      toOutlookRawRecord({
        id: 'x',
        givenName: '',
        surname: null,
        displayName: 'Help Desk',
      })
    ).toMatchObject({ first_name: 'Help Desk', last_name: null });
    expect(
      toOutlookRawRecord({
        id: 'y',
        givenName: null,
        surname: 'Smith',
        displayName: 'Dr Smith',
      })
    ).toMatchObject({ first_name: null, last_name: 'Smith' });
  });

  it('tolerates absent and null collections', () => {
    expect(
      toOutlookRawRecord({
        id: 'z',
        emailAddresses: null,
        businessPhones: null,
      })
    ).toEqual({
      ident: 'z',
      first_name: null,
      last_name: null,
      organization: null,
      job_title: null,
      methods: [],
    });
  });
});

describe('entry classification', () => {
  it('flags @removed entries', () => {
    expect(isRemovedEntry({ id: 'a', '@removed': { reason: 'deleted' } })).toBe(
      true
    );
    expect(isRemovedEntry(FULL)).toBe(false);
  });

  it('flags an update that omits any selected content field as partial', () => {
    expect(isPartialEntry(FULL)).toBe(false);
    const { jobTitle: _omit, ...partial } = FULL;
    expect(isPartialEntry(partial as GraphContact)).toBe(true);
    // A null value is a real (cleared) value, not a missing one.
    expect(isPartialEntry({ ...FULL, jobTitle: null })).toBe(false);
  });

  it('an entry without a usable changeKey is partial (refetched), never applied unversioned', () => {
    const { changeKey: _omit, ...unversioned } = FULL;
    expect(isPartialEntry(unversioned as GraphContact)).toBe(true);
    expect(isPartialEntry({ ...FULL, changeKey: null })).toBe(true);
    expect(isPartialEntry({ ...FULL, changeKey: '' })).toBe(true);
    expect(changeKeyOf(FULL)).toBe('ck-1');
    expect(changeKeyOf({ ...FULL, changeKey: '' })).toBeNull();
  });
});
