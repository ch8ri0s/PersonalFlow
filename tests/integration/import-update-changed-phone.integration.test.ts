// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1305 — CSV import in update mode: a row with the email of an existing
 * contact and a changed phone updates that contact; it does not create a
 * second one. Preview and commit agree: the preview's update forecast names
 * the contact, and commit updates exactly it.
 *
 * Real SQLite, `BulkImportService` wired as production wires it
 * (`initializeCSVImportServices`): real `UnifiedDedupMatcher` with the
 * source-record repo and keep-separate rules, the stored-state blocking keys.
 *
 * Neighbours pinned so the rule does not over-match: a different email, the
 * same phone with another email, a name + company row with a new phone and
 * no email, a role mailbox, skip and create-anyway (unchanged: skip still
 * creates, an open product decision), two rows of one file for the same
 * person, a soft-deleted contact, a contact merged into another.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getAllEntitiesByType,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';
import { rawDatabaseAccess } from '../helpers/rawDatabaseAccess';
import { UnifiedDedupMatcher } from '../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { ContactSourceRecordRepository } from '../../src/repositories/ContactSourceRecordRepository';
import type { Entity } from '../../src/services/kg/EntityService.types';
import { AggregationRuleRepository } from '../../src/repositories/AggregationRuleRepository';
import { AggregationRuleService } from '../../src/services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import { createStoredStateBlockingKeyService } from '../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { up as upAggregationRules } from '../../src/database/migrations/20260708000000-add-aggregation-rules';
import type { BulkImportItem } from '../../src/services/kg/workflows/helpers/types';

type Row = Record<string, unknown>;
type Handling = 'skip' | 'update' | 'create_anyway';

const CSV_SOURCE = 'csv_import_dw1305-session';

const EXISTING: Record<string, Row> = {
  alan: {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: '+44 20 7946 0001',
  },
  joan: {
    first_name: 'Joan',
    last_name: 'Clarke',
    company: 'Bletchley Park',
    phone: '+44 20 7946 0002',
  },
  desk: {
    first_name: 'Front',
    last_name: 'Desk',
    email: 'info@bletchley.example',
    phone: '+44 20 7946 0003',
  },
};

const NEW_PHONE = '+44 20 7946 9999';
const OTHER_NEW_PHONE = '+44 20 7946 8888';

describe('DW-1305: update-mode import, same email with a changed phone', () => {
  let env: KGTestEnvironment;
  const ids: Record<string, string> = {};

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    const dbAccess = rawDatabaseAccess(env.db);
    const sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    await upAggregationRules(env.db);
    const ruleRepo = new AggregationRuleRepository(dbAccess);
    const rules = new AggregationRuleService({
      ruleRepo,
      recomputeService: new AggregateRecomputeService({
        ruleRepo,
        sourceRecordRepo,
      }),
    });
    env.bulkImportService.setContactDuplicateMatching({
      unifiedMatcher: new UnifiedDedupMatcher({
        sourceRecordRepo,
        aggregationRuleService: rules,
      }),
      blockingKeys: createStoredStateBlockingKeyService(
        dbAccess,
        sourceRecordRepo
      ),
      loadContacts: async () => {
        const result = await env.entityService.searchEntities({
          type: 'Contact',
        });
        if (!result.success || !result.data) {
          throw new Error(result.error || 'Could not read contacts');
        }
        return result.data;
      },
    });
    for (const [key, properties] of Object.entries(EXISTING)) {
      const created = await env.entityService.createEntity('Contact', {
        ...properties,
      });
      ids[key] = created.data!.id;
    }
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  const liveContacts = (): Entity[] =>
    getAllEntitiesByType(env.db, 'Contact')
      .filter((row) => row.is_current === 1 && row.deleted_at == null)
      .map((row) => ({ ...row, properties: JSON.parse(row.properties) }));

  const contactById = (id: string): Entity =>
    liveContacts().find((c) => c.id === id)!;

  const items = (rows: Row[]): BulkImportItem[] =>
    rows.map((data) => ({
      entity_type: 'Contact',
      data: { ...data },
      source: CSV_SOURCE,
    }));

  /** The preview's forecast under `handling`: the matched id per row. */
  async function forecast(rows: Row[], handling: Handling) {
    const result = await env.bulkImportService.previewDuplicates(items(rows), {
      refuse_invalid_email: true,
      duplicate_handling: handling,
    });
    expect(result.success).toBe(true);
    return result.data!;
  }

  async function commit(rows: Row[], handling: Handling) {
    const result = await env.bulkImportService.bulkImport({
      items: items(rows),
      auto_deduplicate: handling !== 'create_anyway',
      duplicate_handling: handling,
      refuse_invalid_email: true,
      source: CSV_SOURCE,
    });
    expect(result.success).toBe(true);
    return result.data!;
  }

  const alanNewPhone: Row = {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: NEW_PHONE,
  };

  it('preview says update Alan and commit updates Alan, no second contact', async () => {
    const before = liveContacts().length;
    const [row] = await forecast([alanNewPhone], 'update');
    expect(row!.match?.id).toBe(ids.alan);
    expect(row!.same_as_index).toBeNull();

    const report = await commit([alanNewPhone], 'update');
    expect(report.merged.map((e) => e.id)).toEqual([ids.alan]);
    expect(report.created).toEqual([]);
    expect(liveContacts()).toHaveLength(before);
    expect(contactById(ids.alan!).properties?.phone).toBe(NEW_PHONE);
  });

  it('the email may differ in case: still Alan', async () => {
    const row = { ...alanNewPhone, email: 'Alan@Bletchley.EXAMPLE' };
    const [first] = await forecast([row], 'update');
    expect(first!.match?.id).toBe(ids.alan);
    expect((await commit([row], 'update')).merged.map((e) => e.id)).toEqual([
      ids.alan,
    ]);
  });

  it('skip mode is unchanged: the row is not matched and commit creates it (open decision)', async () => {
    const [row] = await forecast([alanNewPhone], 'skip');
    expect(row!.match).toBeNull();
    const report = await commit([alanNewPhone], 'skip');
    expect(report.skipped).toEqual([]);
    expect(report.created).toHaveLength(1);
    expect(contactById(ids.alan!).properties?.phone).toBe('+44 20 7946 0001');
  });

  it('create anyway is unchanged: a new contact', async () => {
    const report = await commit([alanNewPhone], 'create_anyway');
    expect(report.created).toHaveLength(1);
    expect(report.merged).toEqual([]);
  });

  it('a different email with a changed phone is a new contact', async () => {
    const row = { ...alanNewPhone, email: 'a.turing@manchester.example' };
    const [first] = await forecast([row], 'update');
    expect(first!.match).toBeNull();
    const report = await commit([row], 'update');
    expect(report.created).toHaveLength(1);
    expect(report.merged).toEqual([]);
  });

  it('the same phone with another email is a new contact (the email still disagrees)', async () => {
    const row = {
      first_name: 'Alan',
      last_name: 'Turing',
      email: 'a.turing@manchester.example',
      phone: '+44 20 7946 0001',
    };
    const [first] = await forecast([row], 'update');
    expect(first!.match).toBeNull();
    expect((await commit([row], 'update')).created).toHaveLength(1);
  });

  it('name and company with a changed phone and no email is a new contact', async () => {
    const row = {
      first_name: 'Joan',
      last_name: 'Clarke',
      company: 'Bletchley Park',
      phone: NEW_PHONE,
    };
    const [first] = await forecast([row], 'update');
    expect(first!.match).toBeNull();
    const report = await commit([row], 'update');
    expect(report.created).toHaveLength(1);
    expect(contactById(ids.joan!).properties?.phone).toBe('+44 20 7946 0002');
  });

  it('a shared role mailbox with a changed phone is a new contact', async () => {
    const row = {
      first_name: 'Hugh',
      last_name: 'Alexander',
      email: 'info@bletchley.example',
      phone: NEW_PHONE,
    };
    const [first] = await forecast([row], 'update');
    expect(first!.match).toBeNull();
    expect((await commit([row], 'update')).created).toHaveLength(1);
  });

  describe('two rows of one file for the same person', () => {
    it('row 2 carries only the phone row 1 gave Alan: both update Alan', async () => {
      const rows = [
        alanNewPhone,
        { first_name: 'Alan', last_name: 'Turing', phone: NEW_PHONE },
      ];
      const preview = await forecast(rows, 'update');
      expect(preview.map((r) => r.match?.id ?? null)).toEqual([
        ids.alan,
        ids.alan,
      ]);
      const report = await commit(rows, 'update');
      expect(report.merged.map((e) => e.id)).toEqual([ids.alan, ids.alan]);
      expect(report.created).toEqual([]);
    });

    it('each row changes the phone again: both update Alan, the last phone wins', async () => {
      const rows = [alanNewPhone, { ...alanNewPhone, phone: OTHER_NEW_PHONE }];
      const preview = await forecast(rows, 'update');
      expect(preview.map((r) => r.match?.id ?? null)).toEqual([
        ids.alan,
        ids.alan,
      ]);
      const report = await commit(rows, 'update');
      expect(report.merged.map((e) => e.id)).toEqual([ids.alan, ids.alan]);
      expect(contactById(ids.alan!).properties?.phone).toBe(OTHER_NEW_PHONE);
    });

    it('rows split across batches agree with the preview too', async () => {
      const rows = [
        alanNewPhone,
        { first_name: 'Alan', last_name: 'Turing', phone: NEW_PHONE },
      ];
      const result = await env.bulkImportService.bulkImport({
        items: items(rows),
        batch_size: 1,
        auto_deduplicate: true,
        duplicate_handling: 'update',
        source: CSV_SOURCE,
      });
      expect(result.data!.merged.map((e) => e.id)).toEqual([
        ids.alan,
        ids.alan,
      ]);
      expect(result.data!.created).toEqual([]);
    });

    it('skip mode does not re-index: the phone-only row is forecast and committed alike', async () => {
      const rows = [
        { first_name: 'Alan', last_name: 'Turing', phone: '+44 20 7946 0001' },
        { first_name: 'Alan', last_name: 'Turing', phone: NEW_PHONE },
      ];
      const preview = await forecast(rows, 'skip');
      const report = await commit(rows, 'skip');
      expect(report.skipped.map((e) => e.id)).toEqual(
        preview.filter((r) => r.match).map((r) => r.match!.id)
      );
      expect(report.created).toHaveLength(
        preview.filter((r) => !r.match && r.same_as_index === null).length
      );
    });
  });

  it('a soft-deleted contact is not updated: the row is a new contact', async () => {
    const deleted = await env.entityService.deleteEntity(ids.alan!);
    expect(deleted.success).toBe(true);
    const [first] = await forecast([alanNewPhone], 'update');
    expect(first!.match).toBeNull();
    const report = await commit([alanNewPhone], 'update');
    expect(report.merged).toEqual([]);
    expect(report.created).toHaveLength(1);
  });

  describe('a contact merged into another', () => {
    let loserId: string;

    beforeEach(async () => {
      const loser = await env.entityService.createEntity('Contact', {
        first_name: 'Alan',
        last_name: 'Turing',
        email: 'alan.turing@npl.example',
        phone: '+44 20 7946 0004',
      });
      loserId = loser.data!.id;
      const merge = await env.entityMergeService.mergeEntities({
        primary_entity_id: ids.alan!,
        duplicate_entity_ids: [loserId],
        merge_strategy: 'properties',
        user_id: 'test-user',
      });
      expect(merge.success).toBe(true);
    });

    it("the survivor's email with a changed phone updates the survivor", async () => {
      const [first] = await forecast([alanNewPhone], 'update');
      expect(first!.match?.id).toBe(ids.alan);
      const report = await commit([alanNewPhone], 'update');
      expect(report.merged.map((e) => e.id)).toEqual([ids.alan]);
    });

    it("the merged-away contact's email never updates the tombstone (a new contact: DW-1299 recall)", async () => {
      // The survivor keeps only its own email in its properties, which is
      // all the import index reads (DW-1299), so the row is new on both
      // paths. The merged-away contact is never written.
      const row = { ...alanNewPhone, email: 'alan.turing@npl.example' };
      const [first] = await forecast([row], 'update');
      expect(first!.match).toBeNull();
      const report = await commit([row], 'update');
      expect(report.merged).toEqual([]);
      expect(report.created).toHaveLength(1);
      const tombstone = getAllEntitiesByType(env.db, 'Contact').find(
        (c) => c.id === loserId
      )!;
      expect(JSON.parse(tombstone.properties).phone).toBe('+44 20 7946 0004');
    });
  });
});
