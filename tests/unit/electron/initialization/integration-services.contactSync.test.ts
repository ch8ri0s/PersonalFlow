// SPDX-License-Identifier: EUPL-1.2
/**
 * buildElectronContext — Story 54.2 host wiring of `PluginContext.contactSync`:
 * only the Outlook plugin gets it, and its contact creation reaches the contact
 * workflow LAZILY — the context is built while plugins load, before
 * `ElectronAdapter` calls `setContactWorkflowService`, so a creation made after
 * the setter must reach the workflow set then (an eager capture, or a lookup
 * that always answers null, would never create anything).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');

// The real singleton registers a protocol handler with Electron's `app`.
vi.mock('../../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: { getInstance: () => ({}) },
}));

import {
  buildElectronContext,
  setContactWorkflowService,
} from '../../../../src/electron/initialization/integration-services';
import { setContactDedupChecker } from '../../../../src/electron/initialization/contactDedupWiring';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { BlockingKeyRepository } from '../../../../src/repositories/BlockingKeyRepository';
import { ContactSourceRecordRepository } from '../../../../src/repositories/ContactSourceRecordRepository';
import { up as upContactBlockingKeys } from '../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import {
  NOOP_GRAPH_CHANGE_PORT,
  createRecordingGraphChangePort,
  type GraphChangePort,
} from '../../../../src/services/kg/graphChange';
import { FakeConnector } from '../../services/kg/sync/fakes/FakeConnector';
import {
  createContactSyncTestDb,
  makeRecordingContactCreator,
  type ContactSyncTestDb,
} from '../../services/kg/integrations/contactSync/contactSyncTestDb';

const SOURCE = 'outlook:graph-user-1';

function contextFor(
  pluginName: string,
  db: IDatabaseAccess,
  graphChangePort?: GraphChangePort
) {
  return buildElectronContext(pluginName, {
    kgEntityService: {} as never,
    kgRelationshipService: {} as never,
    kgSearchService: {} as never,
    kgSettingsService: {} as never,
    transactionManager: {} as never,
    suggestionRepository: {} as never,
    activityRegistryService: null,
    auditLogService: null,
    consentService: {} as never,
    db,
    pluginRegistry: {} as never,
    graphChangePort,
  });
}

function syncOne(
  contactSync: NonNullable<ReturnType<typeof contextFor>['contactSync']>,
  ident: string
) {
  return contactSync.runSync({
    source: SOURCE,
    makeConnector: () =>
      new FakeConnector(SOURCE, {
        newToken: `cursor-${ident}`,
        events: [
          {
            kind: 'updated',
            ident,
            remoteVersion: `v-${ident}`,
            payload: { ident, first_name: 'Ada', last_name: ident },
          },
        ],
      }),
  });
}

describe('buildElectronContext — contactSync (Story 54.2)', () => {
  let fixture: ContactSyncTestDb;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fixture = await createContactSyncTestDb();
  });

  afterEach(() => {
    setContactWorkflowService(null as never);
    fixture.rawDb.close();
    vi.restoreAllMocks();
  });

  it('is null for every plugin that owns no contact delta stream, and set for outlook', () => {
    for (const plugin of ['gmail', 'linkedin', 'apple-contacts', 'calendar']) {
      expect(contextFor(plugin, fixture.db).contactSync).toBeNull();
    }
    expect(contextFor('outlook', fixture.db).contactSync).not.toBeNull();
  });

  it('a creation made after setContactWorkflowService reaches that workflow, though the context was built before it', async () => {
    const { contactSync } = contextFor('outlook', fixture.db);

    // Plugins load before the workflow exists: the item fails, nothing is created.
    const early = await syncOne(contactSync!, 'g1');
    expect(early.failed).toBe(1);
    expect(early.failures[0].error).toMatch(/not initialized/);

    const recorder = makeRecordingContactCreator(fixture.rawDb);
    const workflow = {
      createContact: vi.fn(recorder.contactCreator.createContact),
    };
    setContactWorkflowService(workflow as never);

    const later = await syncOne(contactSync!, 'g1');

    expect(later).toMatchObject({ applied: 1, failed: 0 });
    expect(workflow.createContact).toHaveBeenCalledTimes(1);
    expect(workflow.createContact.mock.calls[0][0].contact_data).toMatchObject({
      first_name: 'Ada',
      last_name: 'g1',
      source: 'outlook',
    });
  });

  it('hands plugins the host graph-change port, and the outlook sync announces through it (AD-28 / AD-8)', async () => {
    const port = createRecordingGraphChangePort();
    const context = contextFor('outlook', fixture.db, port);
    expect(context.graphChangePort).toBe(port);

    const recorder = makeRecordingContactCreator(fixture.rawDb);
    setContactWorkflowService(recorder.contactCreator as never);
    await syncOne(context.contactSync!, 'g1');

    expect(port.changes).toContainEqual({
      entity_type: 'Contact',
      operation: 'updated',
      entity_ids: ['outlook-sync'],
    });
  });

  it('falls back to the no-op port when the host passes none', () => {
    expect(contextFor('calendar', fixture.db).graphChangePort).toBe(
      NOOP_GRAPH_CHANGE_PORT
    );
  });

  it('wires contactDedup only for apple-contacts, through the host graph-change port (DW-282)', async () => {
    for (const plugin of ['gmail', 'linkedin', 'outlook', 'calendar']) {
      expect(contextFor(plugin, fixture.db).contactDedup).toBeNull();
    }
    const port = createRecordingGraphChangePort();
    const checker = {
      checkContacts: vi.fn(async () => ({
        success: true,
        data: { queued: 1 },
      })),
    };
    setContactDedupChecker(checker as never);
    try {
      const { contactDedup } = contextFor('apple-contacts', fixture.db, port);

      await contactDedup!.checkNewContacts(['c-1']);

      expect(checker.checkContacts).toHaveBeenCalledWith(['c-1'], {
        autoMerge: false,
      });
      expect(port.changes).toHaveLength(1);
    } finally {
      setContactDedupChecker(null);
    }
  });

  it('wires contactDedup.rekeyContacts to the stored-state blocking-key service (DW-302)', async () => {
    // The pieces of the KG schema the stored-state key read touches.
    fixture.rawDb.exec(`
      ALTER TABLE entities ADD COLUMN name TEXT;
      ALTER TABLE entities ADD COLUMN deleted_at TEXT;
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        deleted_at TEXT,
        created_at TEXT
      );
    `);
    await upContactBlockingKeys(fixture.rawDb as never);
    upContactBlockingKeyValues(fixture.rawDb as never);
    fixture.rawDb
      .prepare(
        `INSERT INTO entities (id, type, properties) VALUES ('apple-1', 'Contact', ?)`
      )
      .run(JSON.stringify({ first_name: 'Ada', last_name: 'Lovelace' }));
    new ContactSourceRecordRepository(fixture.db).upsert(
      {
        entityId: 'apple-1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'AL:ABPerson',
        payload: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          methods: [{ method_type: 'email', value: 'ada@analytical.ch' }],
        },
        provenance: {},
        observedAt: Date.now(),
      },
      'apple'
    );
    const { contactDedup } = contextFor('apple-contacts', fixture.db);

    await contactDedup!.rekeyContacts(['apple-1']);

    expect(
      new BlockingKeyRepository(fixture.db).getByEntity('apple-1')?.emailNorm
    ).toBe('ada@analytical.ch');
  });
});
