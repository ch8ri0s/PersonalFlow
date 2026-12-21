// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-358 — one pair builder and live-record same-source on every dedup path.
 * Real SQLite, real stored-state reader, real matcher:
 *
 *  - the full sweep and the scan hand the matcher identical records for the
 *    same two persisted contacts;
 *  - the scan scores a pair that shares only A's non-precedence email as an
 *    email match;
 *  - the scan decides same-source from live source records (a tombstoned
 *    shared connector does not count; a live one does, whatever the
 *    `properties.source` strings say; DW-361: a side with none is not
 *    same-source on the sweep and the scan alike);
 *  - the creation-time check scores a new contact whose second email is the
 *    candidate's only one as an email match;
 *  - DW-359: a shared role mailbox (info@) is no email evidence on the
 *    sweep and the scan;
 *  - Story 91.8 (AD-29): a mid-band pair with local AI not `ready` goes to
 *    review on the sweep (even with `autoMerge: true`) and the creation-time
 *    check — the live paths are deterministic and never consult the dedup
 *    LLM band.
 */
import {
  describe,
  test,
  expect,
  beforeEach,
  afterEach,
  vi,
  type MockInstance,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { DuplicateScanService } from '../../../src/services/kg/workflows/DuplicateScanService';
import {
  UnifiedDedupMatcher,
  type UnifiedMatchResult,
} from '../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { HistoricalDedupSweep } from '../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';
import { createStoredStateBlockingKeyService } from '../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { scoreBestMatchCandidate } from '../../../src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting';
import { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';
import { DuplicateGroupRepository } from '../../../src/repositories/DuplicateGroupRepository';
import type { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
import type { FsComparisonRecord } from '../../../src/services/kg/workflows/deduplication/scoring/FellegiSunterMatcher';
import type { Entity } from '../../../src/services/kg/EntityService.types';
import type { SourceConnector } from '../../../src/types/merge-source';
import type { DatabaseService } from '../../../src/types/services';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import { createTransactionEnabledDatabaseWrapper } from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';
import { up as upDedupMergeTables } from '../../../src/database/migrations/20251117000000-add-dedup-merge-tables';
import { up as upContactSourceRecords } from '../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upContactBlockingKeys } from '../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { DEFAULT_DEDUP_CONFIG } from '../../../src/services/kg/workflows/deduplication/config/DeduplicationConfig';
import { AIProviderManager } from '../../../src/services/ai/AIProviderManager';
import { DuplicationIntelligenceService } from '../../../src/services/kg/intelligence/DuplicationIntelligenceService';

const A_ID = '00000000-0000-4000-8000-00000000000a';
const B_ID = '00000000-0000-4000-8000-00000000000b';

describe('DW-358: one pair builder and live-record same-source on every dedup path', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let dbAccess: IDatabaseAccess;
  let sourceRecordRepo: ContactSourceRecordRepository;
  let matcher: UnifiedDedupMatcher;
  let scorePair: MockInstance<UnifiedDedupMatcher['scorePair']>;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.exec(KG_SCHEMA);
    await upDedupMergeTables(db as never);
    await upContactSourceRecords(db as never);
    upSourceOnContactSourceRecords(db as never);
    await upContactBlockingKeys(db as never);
    upContactBlockingKeyValues(db as never);
    dbService = createTransactionEnabledDatabaseWrapper(db) as DatabaseService;
    dbAccess = dbService as unknown as IDatabaseAccess;
    sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    matcher = new UnifiedDedupMatcher({ sourceRecordRepo });
    scorePair = vi.spyOn(matcher, 'scorePair');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  function seedContact(
    id: string,
    properties: Record<string, unknown>,
    embedding?: Float32Array
  ): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, embedding, is_current)
       VALUES (?, 'Contact', ?, ?, ?, 1)`
    ).run(
      id,
      `${String(properties.first_name)} ${String(properties.last_name)}`,
      JSON.stringify(properties),
      embedding
        ? Buffer.from(
            embedding.buffer,
            embedding.byteOffset,
            embedding.byteLength
          )
        : null
    );
  }

  function sourceRecord(options: {
    entityId: string;
    connector: SourceConnector;
    remoteId: string;
    payload?: Record<string, unknown>;
    deleted?: boolean;
  }): void {
    sourceRecordRepo.upsert(
      {
        entityId: options.entityId,
        connector: options.connector,
        source: options.connector,
        remoteId: options.remoteId,
        payload: options.payload ?? {},
        provenance: options.deleted
          ? { method: 'sync-engine-tombstone', deleted: true }
          : {},
        observedAt: Date.now(),
      },
      options.connector
    );
  }

  async function runScan(): Promise<void> {
    const scan = new DuplicateScanService(dbService, matcher);
    const result = await scan.runFullScan({ persist: false });
    expect(result.success).toBe(true);
  }

  /** The records and result of the one scored A/B pair. */
  function scoredPair(): {
    records: [FsComparisonRecord, FsComparisonRecord];
    result: UnifiedMatchResult;
  } {
    const index = scorePair.mock.calls.findIndex(([a, b]) => {
      return [a.entityId, b.entityId].sort().join() === [A_ID, B_ID].join();
    });
    expect(index).toBeGreaterThanOrEqual(0);
    const [a, b] = scorePair.mock.calls[index];
    const records: [FsComparisonRecord, FsComparisonRecord] =
      a.entityId === A_ID ? [a, b] : [b, a];
    return {
      records,
      result: scorePair.mock.results[index].value as UnifiedMatchResult,
    };
  }

  function createSweep(
    mergeEntities: EntityMergeService['mergeEntities'] = vi.fn()
  ): HistoricalDedupSweep {
    return new HistoricalDedupSweep({
      db: dbAccess,
      matcher,
      blockingKeyService: createStoredStateBlockingKeyService(
        dbAccess,
        sourceRecordRepo
      ),
      duplicateGroupRepo: new DuplicateGroupRepository(dbAccess),
      entityMergeService: {
        mergeEntities,
      } as unknown as EntityMergeService,
      sourceRecordRepo,
    });
  }

  function fieldAgreement(result: UnifiedMatchResult, field: string): string {
    return (
      result.fieldBreakdown.find((entry) => entry.field === field)?.agreement ??
      'absent'
    );
  }

  test('parity: the sweep and the scan hand the matcher identical records', async () => {
    const vector = new Float32Array([0.6, 0.8, 0, 0]);
    seedContact(
      A_ID,
      {
        first_name: 'Grace',
        last_name: 'Hopper',
        company: 'US Navy',
        emails: [
          { address: 'grace@navy.mil', is_primary: true },
          { address: 'g.hopper@yale.edu' },
        ],
      },
      vector
    );
    seedContact(
      B_ID,
      {
        first_name: 'Grace',
        last_name: 'Hopper',
        email: 'G.Hopper@Yale.edu',
      },
      vector
    );
    // B's company and phone live only in its source record (stored state).
    sourceRecord({
      entityId: B_ID,
      connector: 'apple',
      remoteId: 'GH-B:ABPerson',
      payload: { organization: 'Yale University', phone: '+41 79 111 22 33' },
    });

    await createSweep().run({ autoMerge: false });
    const fromSweep = scoredPair().records;

    scorePair.mockClear();
    await runScan();
    const fromScan = scoredPair().records;

    expect(fromScan).toEqual(fromSweep);
    // The pair scores the shared address, each side's own spelling, and B's
    // source-record company.
    expect(fromScan[0].email).toBe('g.hopper@yale.edu');
    expect(fromScan[1].email).toBe('G.Hopper@Yale.edu');
    expect(fromScan[1].company).toBe('Yale University');
    expect(fromScan[1].phone).toBe('+41 79 111 22 33');
  });

  test("the scan scores a pair sharing only A's non-precedence email as an email match", async () => {
    seedContact(A_ID, {
      first_name: 'Anna',
      last_name: 'Muster',
      emails: [
        { address: 'anna@home.ch', is_primary: true },
        { address: 'anna.muster@work.ch' },
      ],
    });
    seedContact(B_ID, {
      first_name: 'Anna',
      last_name: 'Muster',
      email: 'anna.muster@work.ch',
    });

    await runScan();

    const { result } = scoredPair();
    expect(fieldAgreement(result, 'email')).toBe('agree');
  });

  test('the scan ignores a tombstoned shared connector, even with equal properties.source strings', async () => {
    seedContact(A_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'apple',
    });
    seedContact(B_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'apple',
    });
    sourceRecord({ entityId: A_ID, connector: 'manual', remoteId: 'm-a' });
    // A's deleted Apple card is the only connector the two share.
    sourceRecord({
      entityId: A_ID,
      connector: 'apple',
      remoteId: 'HL-A:ABPerson',
      deleted: true,
    });
    sourceRecord({ entityId: B_ID, connector: 'gmail', remoteId: 'g-b' });
    sourceRecord({
      entityId: B_ID,
      connector: 'apple',
      remoteId: 'HL-B:ABPerson',
    });

    await runScan();

    expect(scoredPair().result.sameSource).toBe(false);
  });

  test('the scan marks a live shared connector same-source, even with different properties.source strings', async () => {
    seedContact(A_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'csv',
    });
    seedContact(B_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'manual',
    });
    sourceRecord({ entityId: A_ID, connector: 'linkedin', remoteId: 'li-a' });
    sourceRecord({ entityId: B_ID, connector: 'linkedin', remoteId: 'li-b' });

    await runScan();

    expect(scoredPair().result.sameSource).toBe(true);
  });

  test('DW-361: a side with no live record is not same-source on the sweep and the scan, even with equal properties.source strings', async () => {
    seedContact(A_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'apple',
    });
    seedContact(B_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'apple',
    });
    // A has a live Apple card; B has no live record at all.
    sourceRecord({ entityId: A_ID, connector: 'apple', remoteId: 'HL-A' });

    await createSweep().run({ autoMerge: false });
    const fromSweep = scoredPair().result.sameSource;
    scorePair.mockClear();
    await runScan();
    const fromScan = scoredPair().result.sameSource;

    expect(fromSweep).toBe(false);
    expect(fromScan).toBe(false);
  });

  test('the scan does not mark different live connectors same-source, even with equal properties.source strings', async () => {
    seedContact(A_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'apple',
    });
    seedContact(B_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'apple',
    });
    sourceRecord({ entityId: A_ID, connector: 'apple', remoteId: 'HL-A' });
    sourceRecord({ entityId: B_ID, connector: 'gmail', remoteId: 'g-b' });

    await runScan();

    expect(scoredPair().result.sameSource).toBe(false);
  });

  test('the scan reads stored state once, only for contacts it can pair, and never per pair', async () => {
    seedContact(A_ID, { first_name: 'Anna', last_name: 'Muster' });
    seedContact(B_ID, { first_name: 'Anne', last_name: 'Muster' });
    // Alone in its blocks: never paired, never read.
    seedContact('00000000-0000-4000-8000-0000000000cc', {
      first_name: 'Zed',
      last_name: 'Xu',
    });
    const reader = {
      loadStoredFieldsBatch: vi.fn((_ids: readonly string[]) => new Map()),
      loadLiveConnectors: vi.fn((_ids: readonly string[]) => new Map()),
    };
    const getLiveByEntity = vi.spyOn(sourceRecordRepo, 'getLiveByEntity');

    const scan = new DuplicateScanService(dbService, matcher, reader);
    const result = await scan.runFullScan({ persist: false });

    expect(result.success).toBe(true);
    expect(reader.loadStoredFieldsBatch).toHaveBeenCalledTimes(1);
    expect(reader.loadLiveConnectors).toHaveBeenCalledTimes(1);
    expect([...reader.loadStoredFieldsBatch.mock.calls[0][0]].sort()).toEqual([
      A_ID,
      B_ID,
    ]);
    expect(getLiveByEntity).not.toHaveBeenCalled();
  });

  test('a failing stored-state read never aborts the scan: it scores the properties and reads same-source from live records by id', async () => {
    seedContact(A_ID, {
      first_name: 'Anna',
      last_name: 'Muster',
      email: 'anna@work.ch',
      source: 'csv',
    });
    seedContact(B_ID, {
      first_name: 'Anna',
      last_name: 'Muster',
      email: 'Anna@Work.ch',
      source: 'CSV',
    });
    // Live records from different connectors. DW-361: the failed load
    // leaves no preloaded sets, so the matcher reads them by id (its repo
    // is wired) and the equal strings are not consulted.
    sourceRecord({ entityId: A_ID, connector: 'apple', remoteId: 'a-1' });
    sourceRecord({ entityId: B_ID, connector: 'gmail', remoteId: 'b-1' });
    const reader = {
      loadStoredFieldsBatch: vi.fn(() => {
        throw new Error('no such table: relations');
      }),
      loadLiveConnectors: vi.fn(() => new Map()),
    };

    const scan = new DuplicateScanService(dbService, matcher, reader);
    const result = await scan.runFullScan({ persist: false });

    expect(result.success).toBe(true);
    expect(result.data!.suggestions).toHaveLength(1);
    const { result: scored } = scoredPair();
    expect(fieldAgreement(scored, 'email')).toBe('agree');
    expect(scored.sameSource).toBe(false);
  });

  test('DW-359: a sweep pair sharing only a role mailbox, with matching names, does not reach the auto band through email', async () => {
    seedContact(A_ID, {
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'info@acme.com',
    });
    seedContact(B_ID, {
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'Info@Acme.com',
    });
    const sweep = createSweep();

    await sweep.run({ autoMerge: false });
    const fromSweep = scoredPair();
    scorePair.mockClear();
    await runScan();
    const fromScan = scoredPair();

    for (const { records, result } of [fromSweep, fromScan]) {
      expect(records[0].email).toBeNull();
      expect(records[1].email).toBeNull();
      expect(fieldAgreement(result, 'email')).toBe('missing');
      expect(result.band).not.toBe('auto');
    }
  });

  test('DW-361: the creation-time check (no new-contact id) still uses the source strings', () => {
    seedContact(B_ID, {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      source: 'csv',
    });
    // The candidate has a live record; the new contact cannot have one.
    sourceRecord({ entityId: B_ID, connector: 'gmail', remoteId: 'g-b' });
    const candidate = {
      id: B_ID,
      type: 'Contact',
      name: 'Hedy Lamarr',
      properties: {
        first_name: 'Hedy',
        last_name: 'Lamarr',
        email: 'hedy@lamarr.ch',
        source: 'csv',
      },
    } as unknown as Entity;

    const result = scoreBestMatchCandidate(
      matcher,
      {
        first_name: 'Hedy',
        last_name: 'Lamarr',
        email: 'hedy@lamarr.ch',
        source: 'CSV',
      } as never,
      candidate
    );

    expect(result?.sameSource).toBe(true);
  });

  test("the creation-time check scores a new contact whose second email is the candidate's only one as an email match", () => {
    const candidate = {
      id: B_ID,
      type: 'Contact',
      name: 'Anna Muster',
      properties: {
        first_name: 'Anna',
        last_name: 'Muster',
        email: 'anna.muster@work.ch',
      },
    } as unknown as Entity;

    const result = scoreBestMatchCandidate(
      matcher,
      {
        first_name: 'Anna',
        last_name: 'Muster',
        email: 'anna@home.ch',
        emails: [
          { address: 'anna@home.ch', is_primary: true },
          { address: 'Anna.Muster@work.ch' },
        ],
      } as never,
      candidate
    );

    expect(result).not.toBeNull();
    expect(fieldAgreement(result!, 'email')).toBe('agree');
    const [newRecord, candidateRecord] = scorePair.mock.calls[0];
    expect(newRecord.email).toBe('Anna.Muster@work.ch');
    expect(candidateRecord.email).toBe('anna.muster@work.ch');
  });

  describe('Story 91.8: a mid-band pair goes to review without AI (status not ready, never read by the live paths)', () => {
    const { autoMerge: AUTO, reviewThreshold: REVIEW } =
      DEFAULT_DEDUP_CONFIG.thresholds;
    const anna = {
      first_name: 'Anna',
      last_name: 'Muster',
      company: 'Acme AG',
      phone: '+41 79 111 22 33',
    };
    // Same name, different company, a phone on one side only: mid-band (≈ 0.88).
    const annaB = {
      first_name: 'Anna',
      last_name: 'Muster',
      company: 'Globex GmbH',
    };

    function spyOnTheBand() {
      // Local AI is not ready. The live paths are deterministic and never
      // read the status or reach the band, so this stub cannot change their
      // outcome: the test pins that a mid-band pair is reviewed without AI.
      const statusRead = vi
        .spyOn(AIProviderManager.prototype, 'getLocalAIStatus')
        .mockResolvedValue({ state: 'not_running' } as never);
      const managerBand = vi.spyOn(
        AIProviderManager.prototype,
        'analyzeForDuplication'
      );
      const serviceBand = vi.spyOn(
        DuplicationIntelligenceService.prototype,
        'analyzeDuplication'
      );
      return { statusRead, managerBand, serviceBand };
    }

    test('the sweep with autoMerge: true queues it for review and never merges; the scan bands it review', async () => {
      const band = spyOnTheBand();
      seedContact(A_ID, anna);
      seedContact(B_ID, annaB);
      // Live records from different connectors on both sides, so the sweep's
      // source-safety guard is NOT what keeps the pair from merging.
      sourceRecord({ entityId: A_ID, connector: 'apple', remoteId: 'am-a' });
      sourceRecord({ entityId: B_ID, connector: 'gmail', remoteId: 'am-b' });
      const mergeEntities = vi.fn();

      const result = await createSweep(mergeEntities).run({ autoMerge: true });

      const { result: scored } = scoredPair();
      expect(scored.sameSource).toBe(false);
      expect(scored.band).toBe('review');
      expect(scored.overall).toBeGreaterThanOrEqual(REVIEW);
      expect(scored.overall).toBeLessThan(AUTO);
      expect(mergeEntities).not.toHaveBeenCalled();
      expect(result.autoMerged).toBe(0);
      expect(result.queued).toBe(1);

      // The queued review group is pending, deterministic and carries no
      // `llm_verified` anywhere; both contacts are still current.
      const groups = db
        .prepare('SELECT * FROM duplicate_groups')
        .all() as Array<Record<string, unknown>>;
      expect(groups).toHaveLength(1);
      expect(groups[0]).toMatchObject({
        status: 'pending',
        detection_method: 'fuzzy',
      });
      const members = db
        .prepare('SELECT * FROM duplicate_group_members')
        .all() as Array<Record<string, unknown>>;
      expect(members.map((m) => m.entity_id).sort()).toEqual([A_ID, B_ID]);
      expect(JSON.stringify([groups, members])).not.toContain('llm_verified');
      const current = db
        .prepare('SELECT COUNT(*) AS n FROM entities WHERE is_current = 1')
        .get() as { n: number };
      expect(current.n).toBe(2);

      // The scan bands the same pair review, too.
      scorePair.mockClear();
      await runScan();
      expect(scoredPair().result.band).toBe('review');

      expect(band.managerBand).not.toHaveBeenCalled();
      expect(band.serviceBand).not.toHaveBeenCalled();
      expect(band.statusRead).not.toHaveBeenCalled();
    });

    test('the creation-time check bands it review', () => {
      const band = spyOnTheBand();
      const candidate = {
        id: B_ID,
        type: 'Contact',
        name: 'Anna Muster',
        properties: { ...annaB, source: 'gmail' },
      } as unknown as Entity;

      const result = scoreBestMatchCandidate(
        matcher,
        { ...anna, source: 'apple' } as never,
        candidate
      );

      expect(result).not.toBeNull();
      expect(result!.sameSource).toBe(false);
      expect(result!.band).toBe('review');
      expect(result!.overall).toBeGreaterThanOrEqual(REVIEW);
      expect(result!.overall).toBeLessThan(AUTO);
      expect(band.managerBand).not.toHaveBeenCalled();
      expect(band.serviceBand).not.toHaveBeenCalled();
      expect(band.statusRead).not.toHaveBeenCalled();
    });
  });
});
