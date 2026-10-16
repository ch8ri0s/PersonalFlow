// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Story 54.2 (loop 2): an Outlook sync READ BACK through
 * the Contacts list.
 *
 * The AC1 proof the mocked unit tests cannot give. Everything below the
 * Graph wire is real: the full migration chain (production runner, every
 * file in `src/database/migrations/`), the composition root
 * (`buildContactSyncAccess` → host-composed `SyncEngine` →
 * `SourceRecordLocalStore` → resolver), the real `ContactWorkflowService`
 * with its validator, entity and relation services, and the real
 * `OutlookSyncConnector` + `OutlookGraphClient` driven by `FakeGraphMailbox`
 * at the HTTP level. The assertions read the real `contact_list_cache`
 * through `getContactList()` — the query the Contacts list runs.
 *
 * Pinned:
 *  - one sync yields Contacts-list rows with primary email, primary phone
 *    and current company (relation-backed), name and title;
 *  - a second sync with no change creates nothing;
 *  - two different Outlook contacts sharing a name or an email stay two
 *    contacts;
 *  - a malformed phone or email drops only that field;
 *  - a single-name contact is created; a nameless one fails as an item.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Real SQLite and real migration files on disk — the global setup mocks both.
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';
import {
  createContactWorkflowService,
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import {
  buildContactSyncAccess,
  setContactSyncSweepRunner,
} from '../../src/electron/initialization/contactSyncWiring';
import type { PluginContactSyncAccess } from '../../src/plugins/core/types';
import { OutlookSyncConnector } from '../../src/plugins/outlook/sync/OutlookSyncConnector';
import {
  FAKE_DEFAULT_FOLDER_ID,
  FakeGraphMailbox,
} from '../unit/plugins/outlook/sync/fakes/FakeGraphMailbox';

const SOURCE = 'outlook:graph-user-1';
const DEFAULT = FAKE_DEFAULT_FOLDER_ID;

type ListRow = Record<string, unknown>;

describe('Outlook contact sync — read back through the Contacts list (Story 54.2)', () => {
  let db: BetterSqlite3.Database;
  let entityService: EntityServiceFacade;
  let workflow: ContactWorkflowService;
  let access: PluginContactSyncAccess;
  let mailbox: FakeGraphMailbox;

  async function sync() {
    return access.runSync({
      source: SOURCE,
      makeConnector: (cursor) =>
        new OutlookSyncConnector({
          source: SOURCE,
          graph: mailbox.client(),
          cursor,
        }),
    });
  }

  async function contactList(): Promise<ListRow[]> {
    const result = await entityService.getContactList({ limit: 500 });
    expect(result.success).toBe(true);
    return (result.data?.contacts ?? []) as unknown as ListRow[];
  }

  function rowNamed(rows: ListRow[], name: string): ListRow {
    const matches = rows.filter((row) => row.name === name);
    expect(matches).toHaveLength(1);
    return matches[0];
  }

  /** The Contact a source record hangs off, by its Graph id. */
  function entityOfRecord(remoteId: string): string {
    const row = db
      .prepare(
        'SELECT entity_id FROM contact_source_records WHERE source = ? AND remote_id = ?'
      )
      .get(SOURCE, remoteId) as { entity_id: string } | undefined;
    expect(row).toBeDefined();
    return row!.entity_id;
  }

  function contactCount(): number {
    return (
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact' AND is_current = 1"
        )
        .get() as { n: number }
    ).n;
  }

  function contactProperties(entityId: string): Record<string, unknown> {
    const row = db
      .prepare('SELECT properties FROM entities WHERE id = ?')
      .get(entityId) as { properties: string };
    return JSON.parse(row.properties) as Record<string, unknown>;
  }

  function relatedValues(
    entityId: string,
    relationType: 'has_email' | 'has_phone'
  ): string[] {
    const key = relationType === 'has_email' ? 'address' : 'number';
    return (
      db
        .prepare(
          `SELECT json_extract(e.properties, '$.${key}') AS value
             FROM relations r JOIN entities e ON e.id = r.to_entity_id
            WHERE r.from_entity_id = ? AND r.relation_type = ?
              AND r.is_current = 1
            ORDER BY value`
        )
        .all(entityId, relationType) as Array<{ value: string }>
    ).map((row) => row.value);
  }

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    await createMigrator(db).up();

    entityService = createEntityServiceFacade(db);
    const relationshipService = createRelationshipServiceFacade(db);
    const searchService = createSearchServiceFacade(db);
    workflow = createContactWorkflowService(
      db,
      entityService,
      relationshipService,
      searchService
    );
    // The first-sync dedup sweep stays out of these assertions.
    setContactSyncSweepRunner(null);
    access = buildContactSyncAccess('outlook', {
      db: createDatabaseWrapper(db),
      getContactWorkflow: () => workflow,
    })!;
    mailbox = new FakeGraphMailbox().addFolder('F1');
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  it('AC1: one sync yields Contacts-list rows with name, primary email, primary phone and current company', async () => {
    mailbox
      .upsert(DEFAULT, 'ada', {
        givenName: 'Ada',
        surname: 'Lovelace',
        emailAddresses: [
          { address: 'Ada@Analytical.example' },
          { address: 'ada.home@example.org' },
        ],
        businessPhones: ['+44 20 7946 0000'],
        mobilePhone: '+44 7700 900123',
        companyName: 'Analytical Engines',
        jobTitle: 'Mathematician',
      })
      .upsert('F1', 'grace', {
        givenName: 'Grace',
        surname: 'Hopper',
        emailAddresses: [{ address: 'grace@navy.example' }],
        homePhones: ['+1 202 555 0143'],
        companyName: 'US Navy',
      });

    const summary = await sync();

    expect(summary).toMatchObject({ applied: 2, failed: 0, aborted: null });
    expect(summary.newToken).toBeDefined();

    const rows = await contactList();
    const ada = rowNamed(rows, 'Ada Lovelace');
    expect(ada).toMatchObject({
      primary_email: 'ada@analytical.example',
      primary_phone: '+442079460000',
      current_company: 'Analytical Engines',
      email_count: 2,
      phone_count: 2,
    });
    expect(rowNamed(rows, 'Grace Hopper')).toMatchObject({
      primary_email: 'grace@navy.example',
      primary_phone: '+12025550143',
      current_company: 'US Navy',
    });

    // The raw record hangs off that contact; the contact says where it came from.
    const adaId = entityOfRecord('ada');
    expect(ada.id).toBe(adaId);
    expect(contactProperties(adaId)).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
      job_title: 'Mathematician',
      source: 'outlook',
    });

    // Sync now again with no change: already up to date, nothing new.
    const again = await sync();
    expect(again).toMatchObject({ applied: 0, failed: 0 });
    expect(contactCount()).toBe(2);
  });

  it('two different Outlook contacts sharing a name or an email stay two contacts', async () => {
    mailbox
      .upsert(DEFAULT, 'marie-1', {
        givenName: 'Marie',
        surname: 'Dupont',
        emailAddresses: [{ address: 'info@dupont.example' }],
      })
      .upsert('F1', 'marie-2', {
        givenName: 'Marie',
        surname: 'Dupont',
        emailAddresses: [{ address: 'marie@other.example' }],
      })
      .upsert('F1', 'paul', {
        givenName: 'Paul',
        surname: 'Martin',
        emailAddresses: [{ address: 'info@dupont.example' }],
      });

    const summary = await sync();

    expect(summary).toMatchObject({ applied: 3, failed: 0 });
    const ids = ['marie-1', 'marie-2', 'paul'].map(entityOfRecord);
    expect(new Set(ids).size).toBe(3);
    expect(contactCount()).toBe(3);
    const rows = await contactList();
    expect(rows.filter((row) => row.name === 'Marie Dupont')).toHaveLength(2);
    expect(
      rows.filter((row) => row.primary_email === 'info@dupont.example')
    ).toHaveLength(2);
  });

  it('a malformed phone or email drops only that field; the contact and its other fields are kept', async () => {
    mailbox.upsert(DEFAULT, 'bo', {
      givenName: 'Bo',
      surname: 'Lind',
      emailAddresses: [
        { address: 'not an address' },
        { address: 'bo@lind.example' },
      ],
      businessPhones: ['12'],
      mobilePhone: '+46 70 123 45 67',
      companyName: 'Lind AB',
    });

    const summary = await sync();

    expect(summary).toMatchObject({ applied: 1, failed: 0 });
    const boId = entityOfRecord('bo');
    expect(relatedValues(boId, 'has_email')).toEqual(['bo@lind.example']);
    expect(relatedValues(boId, 'has_phone')).toEqual(['+46701234567']);
    expect(rowNamed(await contactList(), 'Bo Lind')).toMatchObject({
      primary_email: 'bo@lind.example',
      primary_phone: '+46701234567',
      current_company: 'Lind AB',
    });
  });

  it('a single-name contact is created; a nameless one fails as an item and holds the cursor', async () => {
    mailbox
      .upsert(DEFAULT, 'dentist', { displayName: 'Dentist' })
      .upsert(DEFAULT, 'mom', { givenName: 'Mom' })
      .upsert('F1', 'nobody', {
        emailAddresses: [{ address: 'nobody@example.org' }],
      });

    const summary = await sync();

    expect(summary.applied).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.failures).toEqual([
      {
        ident: 'nobody',
        error: expect.stringContaining('First or last name is required'),
      },
    ]);
    expect(summary.newToken).toBeUndefined();
    expect(contactProperties(entityOfRecord('mom'))).toMatchObject({
      first_name: 'Mom',
      source: 'outlook',
    });
    expect(contactProperties(entityOfRecord('dentist'))).toMatchObject({
      first_name: 'Dentist',
    });
    expect(contactCount()).toBe(2);
  });
});
