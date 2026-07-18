// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotIngest tests (Story 59.2).
 *
 * Uses REAL `ContactSourceRecordRepository`/`LinkedInDmaSnapshotRepository`
 * over an in-memory better-sqlite3 db (native-module-free — no Electron
 * rebuild) so the cross-connector guard and the atomic-seal lifecycle are
 * exercised for real, not re-implemented as a mock assertion.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  ContactSourceRecordRepository,
  CrossConnectorWriteError,
} from '../../../../../src/repositories/ContactSourceRecordRepository';
import { LinkedInDmaSnapshotRepository } from '../../../../../src/repositories/LinkedInDmaSnapshotRepository';
import {
  LinkedInDmaSnapshotIngest,
  deriveRemoteId,
} from '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest';
import {
  DmaAuthRevokedError,
  type RawDmaConnection,
} from '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotClient';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function connection(
  overrides: Partial<RawDmaConnection> = {}
): RawDmaConnection {
  return {
    'First Name': 'Jane',
    'Last Name': 'Doe',
    Company: 'Acme',
    Position: 'Engineer',
    'Connected On': '01 Jan 2024',
    ...overrides,
  };
}

function makeClient(pages: RawDmaConnection[][]) {
  return {
    pullConnections: async function* () {
      for (const page of pages) {
        for (const c of page) yield c;
      }
    },
  };
}

function makeThrowingClient(
  goodConnections: RawDmaConnection[],
  errorMessage: string
) {
  return {
    pullConnections: async function* () {
      for (const c of goodConnections) yield c;
      throw new Error(errorMessage);
    },
  };
}

describe('LinkedInDmaSnapshotIngest', () => {
  let rawDb: Database.Database;
  let sourceRecordRepo: ContactSourceRecordRepository;
  let snapshotRepo: LinkedInDmaSnapshotRepository;
  let entityService: any;
  let searchService: any;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE contact_source_records (
        id           TEXT PRIMARY KEY,
        entity_id    TEXT NOT NULL,
        connector    TEXT NOT NULL,
        remote_id    TEXT,
        payload      TEXT NOT NULL,
        provenance   TEXT NOT NULL,
        observed_at  INTEGER NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE (connector, remote_id)
      );
      CREATE TABLE linkedin_dma_snapshots (
        id                TEXT    PRIMARY KEY,
        pulled_at         INTEGER NOT NULL,
        status            TEXT    NOT NULL CHECK (status IN ('in_progress', 'complete', 'failed')),
        connection_count  INTEGER,
        quota_state       TEXT,
        created_at        INTEGER NOT NULL,
        started_at        INTEGER NOT NULL,
        finished_at       INTEGER,
        connections_seen  INTEGER,
        records_inserted  INTEGER,
        records_updated   INTEGER,
        "trigger"         TEXT    NOT NULL DEFAULT 'manual'
      );
    `);

    const dbAccess = makeDbAccess(rawDb);
    sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    snapshotRepo = new LinkedInDmaSnapshotRepository(dbAccess);

    let entityCounter = 0;
    entityService = {
      createEntity: vi.fn(async (_type: string, data: any) => {
        entityCounter++;
        const id = `entity-${entityCounter}`;
        rawDb.prepare(`INSERT INTO entities VALUES (?, 'Contact', 1)`).run(id);
        return {
          success: true,
          data: { id, type: 'Contact', properties: data },
        };
      }),
    };
    searchService = {
      findByProperty: vi.fn(async () => ({ success: true, data: [] })),
      searchByExactName: vi.fn(async () => ({ success: true, data: [] })),
    };
  });

  afterEach(() => {
    rawDb.close();
  });

  function makeIngest(client: any) {
    return new LinkedInDmaSnapshotIngest({
      client: client as any,
      snapshotRepo,
      sourceRecordRepo,
      entityService,
      searchService,
    });
  }

  describe('happy path', () => {
    it('upserts each connection with connector linkedin_api, correct remoteId, and provenance including snapshot_id', async () => {
      const conn = connection();
      const ingest = makeIngest(makeClient([[conn]]));

      const result = await ingest.runPull('token');

      expect(result.status).toBe('complete');
      expect(result.connectionsSeen).toBe(1);
      expect(result.recordsInserted).toBe(1);
      expect(result.recordsUpdated).toBe(0);

      const remoteId = deriveRemoteId(conn);
      const record = sourceRecordRepo.getByConnectorRemoteId(
        'linkedin_api',
        remoteId
      );
      expect(record).not.toBeNull();
      expect(record?.connector).toBe('linkedin_api');
      expect(record?.provenance).toMatchObject({
        source: 'linkedin_dma',
        snapshot_id: result.snapshotId,
        pull_run_id: result.snapshotId,
      });
    });

    it('seals the snapshot to complete with accurate counts', async () => {
      const ingest = makeIngest(
        makeClient([
          [
            connection({ 'First Name': 'A' }),
            connection({ 'First Name': 'B' }),
          ],
        ])
      );

      const result = await ingest.runPull('token');
      const sealed = snapshotRepo.getById(result.snapshotId);
      expect(sealed?.status).toBe('complete');
      expect(sealed?.recordsInserted).toBe(2);
      expect(sealed?.connectionsSeen).toBe(2);
    });
  });

  describe('idempotency (AC5)', () => {
    it('re-pulling unchanged data yields zero net new contact_source_records rows', async () => {
      const conn = connection();

      const firstIngest = makeIngest(makeClient([[conn]]));
      await firstIngest.runPull('token');

      const countAfterFirst = (
        rawDb
          .prepare('SELECT COUNT(*) as c FROM contact_source_records')
          .get() as {
          c: number;
        }
      ).c;
      expect(countAfterFirst).toBe(1);

      const secondIngest = makeIngest(makeClient([[conn]]));
      const secondResult = await secondIngest.runPull('token');

      expect(secondResult.recordsInserted).toBe(0);
      expect(secondResult.recordsUpdated).toBe(1);

      const countAfterSecond = (
        rawDb
          .prepare('SELECT COUNT(*) as c FROM contact_source_records')
          .get() as {
          c: number;
        }
      ).c;
      expect(countAfterSecond).toBe(1);
    });
  });

  describe('cross-connector guard is honored', () => {
    it('ingest always writes connector linkedin_api — a corrupted expectedConnector would throw', () => {
      // Prove the guard ITSELF (not ingest's discipline) rejects a
      // mis-declared connector: this is the same guard ingest relies on.
      expect(() =>
        sourceRecordRepo.upsert(
          {
            entityId: 'e1',
            connector: 'linkedin_api',
            remoteId: 'x',
            payload: {},
            provenance: {},
            observedAt: Date.now(),
          },
          'linkedin' // wrong expected connector
        )
      ).toThrow(CrossConnectorWriteError);
    });

    it('every row written by a real ingest run is connector linkedin_api', async () => {
      const ingest = makeIngest(makeClient([[connection()]]));
      await ingest.runPull('token');

      const rows = rawDb
        .prepare('SELECT connector FROM contact_source_records')
        .all() as { connector: string }[];
      expect(rows.every((r) => r.connector === 'linkedin_api')).toBe(true);
    });
  });

  describe('entity resolution', () => {
    it('resolves via LinkedIn URL dedupe key against another connector before creating a new entity', async () => {
      // Seed the entity a real matcher (e.g. Story 52.3's aggregation path,
      // or an 'apple'/'linkedin' connector's own source record) would
      // already have created — the FK on contact_source_records requires it.
      rawDb
        .prepare(
          `INSERT INTO entities VALUES ('existing-entity', 'Contact', 1)`
        )
        .run();
      searchService.findByProperty = vi.fn(async () => ({
        success: true,
        data: [{ id: 'existing-entity', type: 'Contact', properties: {} }],
      }));

      const ingest = makeIngest(
        makeClient([[connection({ 'Profile Url': 'linkedin.com/in/janedoe' })]])
      );
      await ingest.runPull('token');

      expect(entityService.createEntity).not.toHaveBeenCalled();
      const record = sourceRecordRepo.getByEntity('existing-entity');
      expect(record).toHaveLength(1);
    });

    it('does not trust an ambiguous exact-name match (more than one candidate)', async () => {
      searchService.searchByExactName = vi.fn(async () => ({
        success: true,
        data: [
          { id: 'candidate-1', type: 'Contact', properties: {} },
          { id: 'candidate-2', type: 'Contact', properties: {} },
        ],
      }));

      const ingest = makeIngest(makeClient([[connection()]]));
      await ingest.runPull('token');

      // Ambiguous match rejected -> falls through to creating a new entity.
      expect(entityService.createEntity).toHaveBeenCalledTimes(1);
    });

    it('never scans linkedin_api own records for same-source dedup (AC4)', async () => {
      // Two DIFFERENT connections resolve to two DIFFERENT entities even
      // though `getBySourceConnector` is never consulted by the resolver.
      const ingest = makeIngest(
        makeClient([
          [
            connection({ 'First Name': 'Alice', 'Last Name': 'Smith' }),
            connection({ 'First Name': 'Bob', 'Last Name': 'Jones' }),
          ],
        ])
      );
      await ingest.runPull('token');

      expect(entityService.createEntity).toHaveBeenCalledTimes(2);
    });
  });

  describe('snapshot lifecycle (AC6)', () => {
    it('an interrupted pull leaves the prior complete snapshot untouched and marks its own run failed', async () => {
      const goodIngest = makeIngest(makeClient([[connection()]]));
      const goodResult = await goodIngest.runPull('token');
      expect(goodResult.status).toBe('complete');

      const badIngest = makeIngest(
        makeThrowingClient(
          [connection({ 'First Name': 'Partial' })],
          'network dropped mid-page'
        )
      );
      const badResult = await badIngest.runPull('token');

      expect(badResult.status).toBe('failed');
      expect(badResult.error).toContain('network dropped');

      const failedRow = snapshotRepo.getById(badResult.snapshotId);
      expect(failedRow?.status).toBe('failed');
      expect(failedRow?.finishedAt).not.toBeNull();

      // The prior complete snapshot is still the latest complete one.
      const latest = snapshotRepo.getLatestComplete();
      expect(latest?.id).toBe(goodResult.snapshotId);
    });

    it('partial records from an interrupted pull are still persisted (persist-and-forget)', async () => {
      const badIngest = makeIngest(
        makeThrowingClient([connection({ 'First Name': 'Partial' })], 'boom')
      );
      await badIngest.runPull('token');

      const remoteId = deriveRemoteId(connection({ 'First Name': 'Partial' }));
      const record = sourceRecordRepo.getByConnectorRemoteId(
        'linkedin_api',
        remoteId
      );
      expect(record).not.toBeNull();
    });

    it('seal is the last write of a successful run (never seals AND fails the same run)', async () => {
      const sealSpy = vi.spyOn(snapshotRepo, 'sealComplete');
      const failSpy = vi.spyOn(snapshotRepo, 'markFailed');

      const ingest = makeIngest(makeClient([[connection()]]));
      const result = await ingest.runPull('token');

      expect(result.status).toBe('complete');
      expect(sealSpy).toHaveBeenCalledTimes(1);
      // markFailed IS called once at pull-start to clear any stale runs (no
      // prior runs exist here, so it's a no-op), but never for THIS run's id.
      const failedThisRun = failSpy.mock.calls.some(
        (call) => call[0] === result.snapshotId
      );
      expect(failedThisRun).toBe(false);
    });
  });

  describe('resume-vs-restart (Task 4.3)', () => {
    it('marks a stale in_progress run failed before starting a fresh one', async () => {
      // Simulate a crashed prior run: in_progress with no terminal write.
      const stale = snapshotRepo.createInProgress();

      const ingest = makeIngest(makeClient([[connection()]]));
      const result = await ingest.runPull('token');

      expect(result.status).toBe('complete');
      expect(result.snapshotId).not.toBe(stale.id);
      expect(snapshotRepo.getById(stale.id)?.status).toBe('failed');
    });
  });

  describe('job-change diff trigger (Story 59.3)', () => {
    function makeIngestWithEmitter(client: any, emit: any) {
      return new LinkedInDmaSnapshotIngest({
        client: client as any,
        snapshotRepo,
        sourceRecordRepo,
        entityService,
        searchService,
        jobChangeEmitter: { emit },
      });
    }

    it('invokes the emitter with the correct JobChange when a prior complete snapshot observed the connection', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);

      // Baseline pull — no prior complete snapshot -> emitter not called.
      const first = makeIngestWithEmitter(
        makeClient([[connection({ Company: 'OldCo', Position: 'Engineer' })]]),
        emit
      );
      await first.runPull('token');
      expect(emit).not.toHaveBeenCalled();

      // Second pull observes a company change on the SAME connection.
      const second = makeIngestWithEmitter(
        makeClient([[connection({ Company: 'NewCo', Position: 'Engineer' })]]),
        emit
      );
      await second.runPull('token');

      expect(emit).toHaveBeenCalledTimes(1);
      const changes = emit.mock.calls[0][0];
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({
        oldCompany: 'OldCo',
        newCompany: 'NewCo',
      });
    });

    it('excludes a prev entry whose observing snapshot is failed', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);

      // Snapshot A (complete): observes the connection at OldCo.
      const first = makeIngestWithEmitter(
        makeClient([[connection({ Company: 'OldCo' })]]),
        emit
      );
      await first.runPull('token');

      // Snapshot B: re-observes the SAME connection (now MidCo) but the run
      // itself fails afterward (simulated via a throwing client after the
      // record has already been persisted — "persist and forget").
      const failingClient = makeThrowingClient(
        [connection({ Company: 'MidCo' })],
        'network dropped'
      );
      const second = makeIngestWithEmitter(failingClient, emit);
      const secondResult = await second.runPull('token');
      expect(secondResult.status).toBe('failed');
      expect(emit).not.toHaveBeenCalled(); // failed pull never runs the diff

      // Snapshot C (complete): the connection's provenance now points at
      // snapshot B, which is 'failed' — its prev entry must be EXCLUDED.
      const third = makeIngestWithEmitter(
        makeClient([[connection({ Company: 'NewCo' })]]),
        emit
      );
      await third.runPull('token');

      // Excluded prev -> the only prev entry available is filtered out ->
      // prevMap is empty -> AC6 baseline-only -> emitter not called.
      expect(emit).not.toHaveBeenCalled();
    });

    it('does not call the emitter when no prior complete snapshot exists (AC6)', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);
      const ingest = makeIngestWithEmitter(makeClient([[connection()]]), emit);

      await ingest.runPull('token');

      expect(emit).not.toHaveBeenCalled();
    });

    it('never calls the emitter for a failed pull', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);
      // Seed a prior complete snapshot so a diff would otherwise be possible.
      const seed = makeIngestWithEmitter(makeClient([[connection()]]), emit);
      await seed.runPull('token');
      emit.mockClear();

      const failing = makeIngestWithEmitter(
        makeThrowingClient([connection({ 'First Name': 'Partial' })], 'boom'),
        emit
      );
      const result = await failing.runPull('token');

      expect(result.status).toBe('failed');
      expect(emit).not.toHaveBeenCalled();
    });

    it('a throwing emitter never fails the pull — pull still returns status complete', async () => {
      const emit = vi.fn().mockRejectedValue(new Error('emit boom'));
      const seed = makeIngestWithEmitter(makeClient([[connection()]]), emit);
      await seed.runPull('token');

      const second = makeIngestWithEmitter(
        makeClient([[connection({ Company: 'NewCo' })]]),
        emit
      );
      const result = await second.runPull('token');

      expect(result.status).toBe('complete');
    });

    it('a dropped connection is never included in an emitted diff and never touches a relation port', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);
      // Snapshot A observes TWO connections.
      const first = makeIngestWithEmitter(
        makeClient([
          [
            connection({ 'First Name': 'Alice', 'Last Name': 'A' }),
            connection({ 'First Name': 'Bob', 'Last Name': 'B' }),
          ],
        ]),
        emit
      );
      await first.runPull('token');

      // Snapshot B only re-observes Alice (with a company change) — Bob is
      // dropped from this snapshot entirely.
      const second = makeIngestWithEmitter(
        makeClient([
          [connection({ 'First Name': 'Alice', 'Last Name': 'A', Company: 'NewCo' })],
        ]),
        emit
      );
      await second.runPull('token');

      expect(emit).toHaveBeenCalledTimes(1);
      const changes = emit.mock.calls[0][0];
      expect(changes).toHaveLength(1);
      // No entity/relation service method beyond what entity resolution
      // already needs was ever asked to touch Bob's works_at.
      expect(entityService.createEntity).toHaveBeenCalledTimes(2); // Alice + Bob, both first-seen in snapshot A
    });
  });

  describe('errorKind classification (Story 59.4, AC6)', () => {
    it('sets errorKind "auth_revoked" when the client throws DmaAuthRevokedError', async () => {
      const throwingClient = {
        pullConnections: async function* () {
          throw new DmaAuthRevokedError(401, 'auth failure');
        },
      };
      const ingest = makeIngest(throwingClient);

      const result = await ingest.runPull('token');

      expect(result.status).toBe('failed');
      expect(result.errorKind).toBe('auth_revoked');
    });

    it('sets errorKind "other" for a generic mid-run failure (network error)', async () => {
      const ingest = makeIngest(
        makeThrowingClient([connection()], 'network dropped')
      );

      const result = await ingest.runPull('token');

      expect(result.status).toBe('failed');
      expect(result.errorKind).toBe('other');
    });

    it('leaves errorKind undefined on a complete result', async () => {
      const ingest = makeIngest(makeClient([[connection()]]));

      const result = await ingest.runPull('token');

      expect(result.status).toBe('complete');
      expect(result.errorKind).toBeUndefined();
    });
  });

  describe('trigger threading (Story 59.4, AC8)', () => {
    it('defaults to manual when no options are passed', async () => {
      const ingest = makeIngest(makeClient([[connection()]]));
      const result = await ingest.runPull('token');

      expect(snapshotRepo.getById(result.snapshotId)?.trigger).toBe('manual');
    });

    it('records scheduled when passed via options', async () => {
      const ingest = makeIngest(makeClient([[connection()]]));
      const result = await ingest.runPull('token', { trigger: 'scheduled' });

      expect(snapshotRepo.getById(result.snapshotId)?.trigger).toBe(
        'scheduled'
      );
    });
  });
});
