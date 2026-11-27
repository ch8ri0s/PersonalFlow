// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-357 — the golden view ignores tombstoned source records. Real SQLite,
 * real `ContactSourceRecordRepository`, real `SurvivorshipService`: a record
 * a sync engine tombstoned (a deleted Apple card) never wins a field of the
 * projected contact; a live record's value, or the stored property, does.
 */
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { EntityProjectionService } from '../../../src/services/kg/EntityProjectionService';
import { SurvivorshipService } from '../../../src/services/kg/workflows/survivorship/SurvivorshipService';
import { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';
import { FieldPinRepository } from '../../../src/repositories/FieldPinRepository';
import type { Entity } from '../../../src/types/kg';
import type { SourceConnector } from '../../../src/types/merge-source';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import { createTransactionEnabledDatabaseWrapper } from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';

const CONTACT_ID = '00000000-0000-4000-8000-0000000000c1';

describe('DW-357: the golden view ignores tombstoned source records', () => {
  let db: Database.Database;
  let dbAccess: IDatabaseAccess;
  let sourceRecordRepo: ContactSourceRecordRepository;
  let projection: EntityProjectionService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(KG_SCHEMA);
    dbAccess = createTransactionEnabledDatabaseWrapper(
      db
    ) as unknown as IDatabaseAccess;
    sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    projection = new EntityProjectionService(dbAccess, null, {
      survivorshipService: new SurvivorshipService(),
      contactSourceRecordRepo: sourceRecordRepo,
      fieldPinRepo: new FieldPinRepository(dbAccess),
    });
  });

  afterEach(() => {
    db.close();
  });

  function contact(): Entity {
    return {
      id: CONTACT_ID,
      type: 'Contact',
      name: 'Ada Lovelace',
      properties: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        company: 'Stored Co',
      },
      confidence: 1,
      is_current: true,
      created_at: new Date(),
      updated_at: new Date(),
    } as unknown as Entity;
  }

  function sourceRecord(options: {
    connector: SourceConnector;
    remoteId: string;
    company: string;
    deleted?: boolean;
  }): void {
    sourceRecordRepo.upsert(
      {
        entityId: CONTACT_ID,
        connector: options.connector,
        source: options.connector,
        remoteId: options.remoteId,
        payload: { company: options.company },
        provenance: options.deleted
          ? { method: 'sync-engine-tombstone', deleted: true }
          : {},
        observedAt: Date.now(),
      },
      options.connector
    );
  }

  /** What the overlay would show if every record, tombstones included, counted. */
  function goldenCompanyCountingTombstones(): unknown {
    return new SurvivorshipService().computeGoldenView(
      CONTACT_ID,
      sourceRecordRepo.getByEntity(CONTACT_ID),
      { existingProperties: contact().properties as Record<string, unknown> }
    ).values.company;
  }

  test('a tombstoned Apple record holding the only differing company does not show; the stored property wins', async () => {
    sourceRecord({
      connector: 'apple',
      remoteId: 'AL:ABPerson',
      company: 'Deleted Card Co',
      deleted: true,
    });
    // Precondition: counted, the tombstone would win the field.
    expect(goldenCompanyCountingTombstones()).toBe('Deleted Card Co');

    const projected = await projection.projectContact(contact());

    expect(projected.company).toBe('Stored Co');
    expect(projected.firstName).toBe('Ada');
  });

  test("a live record's value wins over a tombstoned one", async () => {
    sourceRecord({
      connector: 'linkedin',
      remoteId: 'li-ada',
      company: 'Live LinkedIn Co',
    });
    sourceRecord({
      connector: 'apple',
      remoteId: 'AL:ABPerson',
      company: 'Deleted Card Co',
      deleted: true,
    });

    expect(goldenCompanyCountingTombstones()).toBe('Deleted Card Co');

    const projected = await projection.projectContact(contact());

    expect(projected.company).toBe('Live LinkedIn Co');
  });
});
