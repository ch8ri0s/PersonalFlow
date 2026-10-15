// SPDX-License-Identifier: EUPL-1.2
/**
 * createContactSyncEntityResolver — Story 54.2 entity provisioning: reuse
 * only THIS source's record for the same ident (no natural-key matching),
 * otherwise create the contact through the contact workflow with the sync
 * options, handing it only values the contact form accepts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  buildContactSyncCreation,
  createContactSyncEntityResolver,
} from '../../../../../../src/services/kg/integrations/contactSync/contactSyncEntityResolver';
import {
  CONTACT_FORM_MAX_METHODS,
  CONTACT_FORM_NAME_MAX_LENGTH,
  PartialContactNameSchema,
  validateContactFormData,
} from '../../../../../../src/services/kg/schemas/ContactValidationSchemas';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../../../../src/services/kg/contacts/phoneNumberUtils';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { logger } from '../../../../../../src/utils/logger';
import {
  createContactSyncTestDb,
  makeRecordingContactCreator,
  type ContactSyncTestDb,
} from './contactSyncTestDb';

const SOURCE = 'outlook:user-1';

function email(value: string) {
  return { method_type: 'email', value, label: 'other' };
}

function phone(value: string, label = 'business') {
  return { method_type: 'phone', value, label };
}

describe('createContactSyncEntityResolver', () => {
  let fixture: ContactSyncTestDb;
  let repo: ContactSourceRecordRepository;
  let recorder: ReturnType<typeof makeRecordingContactCreator>;

  function seed(options: {
    entityId: string;
    source: string;
    remoteId: string;
    payload: Record<string, unknown>;
  }) {
    fixture.rawDb
      .prepare(
        "INSERT OR IGNORE INTO entities (id, type) VALUES (?, 'Contact')"
      )
      .run(options.entityId);
    repo.upsert(
      {
        entityId: options.entityId,
        connector: 'outlook',
        source: options.source,
        remoteId: options.remoteId,
        payload: options.payload,
        provenance: {},
        observedAt: 1,
      },
      'outlook'
    );
  }

  function resolver(isFirstSyncRun = true) {
    return createContactSyncEntityResolver({
      sourceRecordRepo: repo,
      contactCreator: recorder.contactCreator,
      source: SOURCE,
      entitySource: 'outlook',
      isFirstSyncRun,
    });
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fixture = await createContactSyncTestDb();
    repo = new ContactSourceRecordRepository(fixture.db);
    recorder = makeRecordingContactCreator(fixture.rawDb);
  });

  afterEach(() => {
    fixture.rawDb.close();
    vi.restoreAllMocks();
  });

  it('reuses the entity of this source’s record for the same ident', async () => {
    seed({
      entityId: 'e-old',
      source: SOURCE,
      remoteId: 'g1',
      payload: { ident: 'g1', first_name: 'Ada' },
    });

    expect(await resolver().resolveEntityId('g1', { ident: 'g1' })).toBe(
      'e-old'
    );
    expect(recorder.requests).toHaveLength(0);
  });

  it('never reuses another source’s record, even for the same ident (a changed account gets new contacts)', async () => {
    seed({
      entityId: 'e-old',
      source: 'outlook:old-account',
      remoteId: 'g1',
      payload: { ident: 'g1', first_name: 'Ada' },
    });

    const id = await resolver().resolveEntityId('g1', {
      ident: 'g1',
      first_name: 'Ada',
    });

    expect(id).toBe('entity-1');
    expect(recorder.requests).toHaveLength(1);
  });

  it('two different records sharing a name or an email become two contacts (no natural-key matching)', async () => {
    seed({
      entityId: 'e-marie',
      source: SOURCE,
      remoteId: 'g1',
      payload: {
        ident: 'g1',
        first_name: 'Marie',
        last_name: 'Dupont',
        methods: [email('info@example.com')],
      },
    });
    const resolve = resolver();
    const shared = {
      first_name: 'Marie',
      last_name: 'Dupont',
      methods: [email('info@example.com')],
    };

    const second = await resolve.resolveEntityId('g2', {
      ident: 'g2',
      ...shared,
    });
    const third = await resolve.resolveEntityId('g3', {
      ident: 'g3',
      ...shared,
    });

    expect(new Set(['e-marie', second, third]).size).toBe(3);
    expect(recorder.requests).toHaveLength(2);
  });

  it('creates through the contact workflow: relation-backed data, outlook source, no per-contact scan on a first sync', async () => {
    const id = await resolver().resolveEntityId('g9', {
      ident: 'g9',
      first_name: 'Ada',
      last_name: 'Lovelace',
      organization: 'Analytical Engines',
      job_title: 'Mathematician',
      methods: [
        email('Ada@Example.com'),
        email('ada.work@example.com'),
        phone('+44 20 7946 0000', 'business'),
        phone('+44 20 7946 0001', 'home'),
        phone('+44 7700 900123', 'mobile'),
      ],
    });

    expect(id).toBe('entity-1');
    expect(recorder.requests).toEqual([
      {
        contact_data: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company: 'Analytical Engines',
          job_title: 'Mathematician',
          emails: [
            { address: 'ada@example.com', type: 'other', is_primary: true },
            {
              address: 'ada.work@example.com',
              type: 'other',
              is_primary: false,
            },
          ],
          phones: [
            { number: '+44 20 7946 0000', type: 'work', is_primary: true },
            { number: '+44 20 7946 0001', type: 'home', is_primary: false },
            { number: '+44 7700 900123', type: 'mobile', is_primary: false },
          ],
          source: 'outlook',
        },
        skip_deduplication: true,
        create_relations: true,
        background_duplicate_check: false,
        allow_partial_name: true,
      },
    ]);
  });

  it('on a later run (the source already has a cursor) the created contact gets the per-contact duplicate scan — still never a creation-time merge', async () => {
    await resolver(false).resolveEntityId('g1', {
      ident: 'g1',
      first_name: 'Ada',
      last_name: 'Lovelace',
    });

    expect(recorder.requests).toHaveLength(1);
    expect(recorder.requests[0]).toMatchObject({
      skip_deduplication: true,
      background_duplicate_check: true,
    });
  });

  it('drops a value the form rejects — logging the field name, never the value — and keeps the contact', async () => {
    const id = await resolver().resolveEntityId('g1', {
      ident: 'g1',
      first_name: 'Bo',
      methods: [
        email('not an address'),
        email('bo@b.c'),
        email('bo@example.com'),
        phone('12'),
        phone('+41 79 123 45 67', 'mobile'),
      ],
    });

    expect(id).toBe('entity-1');
    const data = recorder.requests[0].contact_data;
    expect(data.emails).toEqual([
      { address: 'bo@example.com', type: 'other', is_primary: true },
    ]);
    expect(data.phones).toEqual([
      { number: '+41 79 123 45 67', type: 'mobile', is_primary: true },
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('rejects'),
      { connector: 'outlook', fields: ['email', 'email', 'phone'] }
    );
    const logged = JSON.stringify(vi.mocked(logger.warn).mock.calls);
    for (const value of ['not an address', 'bo@b.c', '"12"']) {
      expect(logged).not.toContain(value);
    }
  });

  it('keeps at most the form’s cap of emails and phones, without repeats', () => {
    const emails = Array.from({ length: 7 }, (_, i) =>
      email(`p${i}@example.com`)
    );
    const { contactData, dropped } = buildContactSyncCreation(
      {
        ident: 'g1',
        first_name: 'Many',
        methods: [
          email('P0@EXAMPLE.COM'),
          ...emails,
          ...Array.from({ length: 6 }, (_, i) => phone(`+4179123450${i}`)),
          phone('+41 79 123 45 00'),
        ],
      },
      'outlook'
    );

    expect(contactData.emails?.map((e) => e.address)).toEqual([
      'p0@example.com',
      'p1@example.com',
      'p2@example.com',
      'p3@example.com',
      'p4@example.com',
    ]);
    expect(contactData.phones).toHaveLength(CONTACT_FORM_MAX_METHODS);
    expect(dropped).toEqual(['email', 'email', 'phone']);
  });

  describe('phone repeats in another format', () => {
    afterEach(() => {
      _resetSystemDefaultCountryForTest();
    });

    it('keeps one phone when the same number arrives international and national (keyed on the stored E.164)', () => {
      setSystemDefaultCountry('CH');

      const { contactData, dropped } = buildContactSyncCreation(
        {
          ident: 'g1',
          first_name: 'Marie',
          last_name: 'Dupont',
          methods: [
            phone('+41 79 123 45 67', 'business'),
            phone('079 123 45 67', 'mobile'),
          ],
        },
        'outlook'
      );

      expect(contactData.phones).toEqual([
        { number: '+41 79 123 45 67', type: 'work', is_primary: true },
      ]);
      expect(dropped).toEqual([]);
    });

    it('an unparseable number still de-duplicates on its digits', () => {
      setSystemDefaultCountry('CH');

      const { contactData } = buildContactSyncCreation(
        {
          ident: 'g1',
          first_name: 'Marie',
          methods: [phone('123-4567', 'home'), phone('123 4567', 'mobile')],
        },
        'outlook'
      );

      expect(contactData.phones).toEqual([
        { number: '123-4567', type: 'home', is_primary: true },
      ]);
    });
  });

  it('cuts names to the form maximum and leaves out an over-long company or title', () => {
    const long = `${'é'.repeat(CONTACT_FORM_NAME_MAX_LENGTH - 1)}😀tail`;
    const { contactData, dropped } = buildContactSyncCreation(
      {
        ident: 'g1',
        first_name: long,
        last_name: 'L'.repeat(150),
        organization: 'C'.repeat(201),
        job_title: 'T'.repeat(200),
      },
      'outlook'
    );

    // The cut never leaves half of the emoji's surrogate pair behind.
    expect(contactData.first_name).toBe(
      'é'.repeat(CONTACT_FORM_NAME_MAX_LENGTH - 1)
    );
    expect(contactData.last_name).toBe(
      'L'.repeat(CONTACT_FORM_NAME_MAX_LENGTH)
    );
    expect(contactData.company).toBeUndefined();
    expect(contactData.job_title).toBe('T'.repeat(200));
    expect(dropped).toEqual(['company']);
  });

  it('whatever the record holds, the contact form and the partial-name rule accept the data', () => {
    const messy = [
      {
        ident: 'a',
        first_name: '  Mom ',
        last_name: null,
        organization: '   ',
        methods: [email('x@y'), phone('abc'), { method_type: 'fax' }],
      },
      {
        ident: 'b',
        first_name: null,
        last_name: 'S'.repeat(300),
        job_title: 'J'.repeat(250),
        methods: [email(' Z@Example.org '), phone('(555) 123-4567', 'home')],
      },
    ];
    for (const payload of messy) {
      const { contactData } = buildContactSyncCreation(payload, 'outlook');
      const form = validateContactFormData(contactData, {
        allowPartialData: true,
      });
      expect(form).toMatchObject({ success: true });
      expect(PartialContactNameSchema.safeParse(contactData).success).toBe(
        true
      );
    }
  });

  it('a refused creation fails the item with the validator’s reason (logged)', async () => {
    const refusing = makeRecordingContactCreator(fixture.rawDb, {
      refuse: ['undefined'],
    });
    const resolve = createContactSyncEntityResolver({
      sourceRecordRepo: repo,
      contactCreator: refusing.contactCreator,
      source: SOURCE,
      entitySource: 'outlook',
      isFirstSyncRun: true,
    });

    await expect(
      resolve.resolveEntityId('g1', { ident: 'g1', methods: [] })
    ).rejects.toThrow(/refused ident 'g1': First name is required/);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('could not create'),
      { connector: 'outlook', reason: 'First name is required' }
    );
  });

  it('a creation that returns no contact fails the item', async () => {
    const resolve = createContactSyncEntityResolver({
      sourceRecordRepo: repo,
      contactCreator: {
        createContact: async () => ({
          success: true,
          data: {
            contact: null,
            was_merged: false,
            created_relations: [],
            duplicates_found: [],
            warnings: [],
          },
        }),
      },
      source: SOURCE,
      entitySource: 'outlook',
      isFirstSyncRun: true,
    });

    await expect(
      resolve.resolveEntityId('g1', { ident: 'g1', first_name: 'Ada' })
    ).rejects.toThrow(/no contact returned/);
  });
});
