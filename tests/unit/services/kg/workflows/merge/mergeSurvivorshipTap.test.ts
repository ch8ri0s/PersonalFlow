// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';

vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import {
  collectChangedMergeFields,
  mergedFieldChanged,
  pinChangedMergeFields,
  pinReassignedSourceConflicts,
  revertMergedSurvivorship,
  revertMergedSurvivorshipFromSnapshots,
  unpinMergeCreatedPins,
} from '../../../../../../src/services/kg/workflows/merge/mergeSurvivorshipTap';
import { FieldPinRepository } from '../../../../../../src/repositories/FieldPinRepository';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { FieldProvenanceRepository } from '../../../../../../src/repositories/FieldProvenanceRepository';
import { SurvivorshipService } from '../../../../../../src/services/kg/workflows/survivorship/SurvivorshipService';
import { writeProvenanceFromMerge } from '../../../../../../src/services/kg/workflows/merge/mergeProvenanceHelpers';
import type { SourceConnector } from '../../../../../../src/types/merge-source';
import {
  createDatabaseWrapper,
  ensureMigratedContactFieldPinsTable,
  ensureMigratedContactSourceRecordsTable,
} from '../../../../../helpers/facade-factory';
import { KG_SCHEMA } from '../../../../../setup/testSchema';
import { up as upFieldProvenance } from '../../../../../../src/database/migrations/20260514000000-create-entity-field-provenance';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

describe('mergedFieldChanged', () => {
  it('treats identical scalars as unchanged', () => {
    expect(mergedFieldChanged('Jon', 'Jon')).toBe(false);
    expect(mergedFieldChanged(null, null)).toBe(false);
  });

  it('treats a filled-from-duplicate value as changed', () => {
    expect(mergedFieldChanged(undefined, 'John')).toBe(true);
    expect(mergedFieldChanged('Jon', 'John')).toBe(true);
    expect(mergedFieldChanged('acme', null)).toBe(true);
  });

  it('property: Object.is-equal values never count as changed', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(mergedFieldChanged(value, value)).toBe(false);
      })
    );
  });
});

describe('collectChangedMergeFields', () => {
  it('keeps only fields whose merged value differs from the survivor', () => {
    expect(
      collectChangedMergeFields(
        { first_name: 'Jon', last_name: 'Smith', company: 'Acme' },
        {
          first_name: 'John',
          last_name: 'Smith',
          company: 'Acme',
          title: 'CTO',
        }
      )
    ).toEqual({ first_name: 'John', title: 'CTO' });
  });

  it('preserves an explicit null company_id clear', () => {
    expect(
      collectChangedMergeFields({ company_id: 'co-1' }, { company_id: null })
    ).toEqual({ company_id: null });
  });

  it('skips undefined merged values so pin() does not unpin', () => {
    expect(
      collectChangedMergeFields(
        { first_name: 'Jon' },
        { first_name: undefined }
      )
    ).toEqual({});
  });
});

describe('pinChangedMergeFields', () => {
  it('no-ops when db cannot prepare (unit-test mocks)', () => {
    expect(() =>
      pinChangedMergeFields(
        {} as never,
        'c1',
        { first_name: 'Jon' },
        { first_name: 'John' }
      )
    ).not.toThrow();
  });

  it('pins each changed field on a real prepare() handle', () => {
    const run = vi.fn();
    const db = {
      prepare: vi.fn(() => ({ run })),
    };

    pinChangedMergeFields(
      db as never,
      'c1',
      { first_name: 'Jon', last_name: 'Smith' },
      { first_name: 'John', last_name: 'Smith' }
    );

    expect(db.prepare).toHaveBeenCalled();
    expect(run).toHaveBeenCalledWith(
      'c1',
      'first_name',
      JSON.stringify('John'),
      expect.any(Number)
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('property: every collected change is pinned exactly once', () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.stringMatching(/^[a-z_]{1,12}$/), fc.jsonValue(), {
          minKeys: 1,
          maxKeys: 4,
        }),
        fc.dictionary(fc.stringMatching(/^[a-z_]{1,12}$/), fc.jsonValue(), {
          minKeys: 1,
          maxKeys: 4,
        }),
        (original, merged) => {
          const run = vi.fn();
          const db = { prepare: vi.fn(() => ({ run })) };
          const changed = collectChangedMergeFields(original, merged);

          pinChangedMergeFields(db as never, 'c1', original, merged);

          expect(run).toHaveBeenCalledTimes(Object.keys(changed).length);
          for (const [field, value] of Object.entries(changed)) {
            expect(run).toHaveBeenCalledWith(
              'c1',
              field,
              JSON.stringify(value),
              expect.any(Number)
            );
          }
        }
      )
    );
  });
});

describe('pinReassignedSourceConflicts', () => {
  it('no-ops when db cannot prepare (unit-test mocks)', () => {
    expect(() =>
      pinReassignedSourceConflicts({} as never, 'c1', { company: 'Acme' })
    ).not.toThrow();
  });

  it('pins a kept survivor field that the reassigned loser payload would hide', () => {
    const records = [
      {
        id: 'sr-survivor',
        entity_id: 'c1',
        connector: 'apple',
        remote_id: 'apple-survivor',
        payload: JSON.stringify({
          first_name: 'Jon',
          last_name: 'Smith',
          company: 'Acme',
        }),
        provenance: JSON.stringify({ source: 'apple' }),
        observed_at: 1000,
        created_at: 1000,
        updated_at: 1000,
      },
      {
        id: 'sr-loser',
        entity_id: 'c1',
        connector: 'apple',
        remote_id: 'apple-loser',
        payload: JSON.stringify({
          first_name: 'John',
          last_name: 'Smith',
          company: 'Globex',
        }),
        provenance: JSON.stringify({ source: 'apple' }),
        observed_at: 2000,
        created_at: 2000,
        updated_at: 2000,
      },
    ];
    const existingPins: Array<{ field: string; value: string }> = [];
    const run = vi.fn();
    const db = {
      prepare: vi.fn((sql: string) => {
        if (String(sql).includes('FROM contact_source_records')) {
          return { all: () => records, get: () => undefined, run };
        }
        if (String(sql).includes('FROM contact_field_pins')) {
          return { all: () => existingPins, get: () => undefined, run };
        }
        return { all: () => [], get: () => undefined, run };
      }),
    };

    pinReassignedSourceConflicts(db as never, 'c1', {
      first_name: 'Jon',
      last_name: 'Smith',
      company: 'Acme',
    });

    // Recency would pick the loser's John/Globex. Pin the merge-kept values.
    expect(run).toHaveBeenCalledWith(
      'c1',
      'first_name',
      JSON.stringify('Jon'),
      expect.any(Number)
    );
    expect(run).toHaveBeenCalledWith(
      'c1',
      'company',
      JSON.stringify('Acme'),
      expect.any(Number)
    );
    expect(run).not.toHaveBeenCalledWith(
      'c1',
      'last_name',
      expect.anything(),
      expect.anything()
    );
  });

  it('does not pin when the golden view already matches the merge result', () => {
    const records = [
      {
        id: 'sr-1',
        entity_id: 'c1',
        connector: 'apple',
        remote_id: 'apple-1',
        payload: JSON.stringify({ company: 'Acme' }),
        provenance: JSON.stringify({ source: 'apple' }),
        observed_at: 1000,
        created_at: 1000,
        updated_at: 1000,
      },
    ];
    const run = vi.fn();
    const db = {
      prepare: vi.fn((sql: string) => {
        if (String(sql).includes('FROM contact_source_records')) {
          return { all: () => records, get: () => undefined, run };
        }
        return { all: () => [], get: () => undefined, run };
      }),
    };

    pinReassignedSourceConflicts(db as never, 'c1', { company: 'Acme' });

    expect(run).not.toHaveBeenCalled();
  });
});

describe('revertMergedSurvivorship', () => {
  it('no-ops when db cannot prepare', () => {
    expect(() =>
      revertMergedSurvivorship({
        db: {} as never,
        entityId: 'c1',
        originalProperties: { first_name: 'Jon' },
        duplicateIds: ['d1'],
      })
    ).not.toThrow();
  });

  it('restores reassigned source records even without a snapshot', () => {
    const run = vi.fn().mockReturnValue({ changes: 1 });
    const db = {
      prepare: vi.fn((sql: string) => {
        if (sql.includes('SELECT')) return { all: () => [] };
        return { run };
      }),
    };

    revertMergedSurvivorship({
      db: db as never,
      entityId: 'c1',
      duplicateIds: ['d1'],
    });

    expect(db.prepare).toHaveBeenCalledWith(
      expect.stringContaining(
        "json_extract(provenance, '$.reassigned_from[#-1]')"
      )
    );
    expect(run).toHaveBeenCalledWith('d1', expect.any(Number), 'c1', 'd1');
  });

  it('reads the target snapshot and unpins fields that hide it', () => {
    const pins = [
      {
        entity_id: 'c1',
        field: 'first_name',
        value: JSON.stringify('John'),
        pinned_at: 1,
      },
    ];
    const run = vi.fn().mockReturnValue({ changes: 1 });
    const db = {
      prepare: vi.fn((sql: string) => {
        if (sql.includes('SELECT')) return { all: () => pins };
        return { run };
      }),
    };

    revertMergedSurvivorshipFromSnapshots({
      db: db as never,
      targetEntityId: 'c1',
      sourceEntityIds: ['d1'],
      snapshots: [
        { entity_id: 'c1', snapshot_data: { first_name: 'Jon' } },
        { entity_id: 'd1', snapshot_data: { first_name: 'John' } },
      ],
      // Post-merge value: the pin matches it, so the pin is the merge's.
      currentProperties: { first_name: 'John' },
    });

    expect(run).toHaveBeenCalledWith('c1', 'first_name');
    expect(run).toHaveBeenCalledWith('d1', expect.any(Number), 'c1', 'd1');
  });
});

describe('unpinMergeCreatedPins — against real SQLite', () => {
  function pinDb(): { raw: Database.Database; db: IDatabaseAccess } {
    const raw = new Database(':memory:');
    raw.exec(`
      CREATE TABLE contact_field_pins (
        entity_id TEXT NOT NULL,
        field     TEXT NOT NULL,
        value     TEXT,
        pinned_at INTEGER NOT NULL,
        PRIMARY KEY (entity_id, field)
      );
    `);
    return {
      raw,
      db: {
        db: raw,
        prepare: (sql: string) => raw.prepare(sql),
      } as IDatabaseAccess,
    };
  }

  it('keeps a pre-merge user pin on a field the merge never changed', () => {
    const { raw, db } = pinDb();
    // The user pinned a nickname; entities.properties still says 'Jonathan'.
    new FieldPinRepository(db).pin('p1', 'first_name', 'Johnny');

    // A merge that left first_name alone is undone: snapshot and the
    // post-merge value agree, so the pin is not the merge's doing.
    unpinMergeCreatedPins({
      db,
      entityId: 'p1',
      snapshotProperties: { first_name: 'Jonathan' },
      currentProperties: { first_name: 'Jonathan' },
    });

    expect(new FieldPinRepository(db).getByEntity('p1')).toEqual([
      expect.objectContaining({ field: 'first_name', value: 'Johnny' }),
    ]);
    raw.close();
  });

  it('removes the pin the merge itself wrote', () => {
    const { raw, db } = pinDb();
    // Merge changed first_name from 'Jon' to 'John' and pinned the winner.
    new FieldPinRepository(db).pin('p1', 'first_name', 'John');

    unpinMergeCreatedPins({
      db,
      entityId: 'p1',
      snapshotProperties: { first_name: 'Jon' },
      currentProperties: { first_name: 'John' },
    });

    expect(new FieldPinRepository(db).getByEntity('p1')).toEqual([]);
    raw.close();
  });

  it('keeps a user pin that diverges from both the snapshot and the merged value', () => {
    const { raw, db } = pinDb();
    // Merge changed first_name Jon -> John; the user then pinned 'Jonny'.
    new FieldPinRepository(db).pin('p1', 'first_name', 'Jonny');

    unpinMergeCreatedPins({
      db,
      entityId: 'p1',
      snapshotProperties: { first_name: 'Jon' },
      currentProperties: { first_name: 'John' },
    });

    expect(new FieldPinRepository(db).getByEntity('p1')).toEqual([
      expect.objectContaining({ field: 'first_name', value: 'Jonny' }),
    ]);
    raw.close();
  });

  it('no-ops when db cannot prepare', () => {
    expect(() =>
      unpinMergeCreatedPins({
        db: {} as never,
        entityId: 'p1',
        snapshotProperties: { first_name: 'Jon' },
        currentProperties: { first_name: 'John' },
      })
    ).not.toThrow();
  });
});

describe('DW-357: the merge taps ignore tombstoned source records — against real SQLite', () => {
  const ENTITY = 'c1';

  async function survivorshipDb(): Promise<{
    raw: Database.Database;
    db: IDatabaseAccess;
    sourceRecords: ContactSourceRecordRepository;
  }> {
    const raw = new Database(':memory:');
    raw.exec(KG_SCHEMA);
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, 'Contact', 'Ada', '{}', 1)`
      )
      .run(ENTITY);
    ensureMigratedContactSourceRecordsTable(raw);
    ensureMigratedContactFieldPinsTable(raw);
    await upFieldProvenance(raw as never);
    const db = createDatabaseWrapper(raw) as unknown as IDatabaseAccess;
    return { raw, db, sourceRecords: new ContactSourceRecordRepository(db) };
  }

  function record(
    repo: ContactSourceRecordRepository,
    options: {
      connector: SourceConnector;
      remoteId: string;
      company: string;
      observedAt: number;
      deleted?: boolean;
    }
  ): void {
    repo.upsert(
      {
        entityId: ENTITY,
        connector: options.connector,
        source: options.connector,
        remoteId: options.remoteId,
        payload: { company: options.company },
        provenance: options.deleted
          ? { method: 'sync-engine-tombstone', deleted: true }
          : {},
        observedAt: options.observedAt,
      },
      options.connector
    );
  }

  /** The company winner if every record, tombstones included, counted. */
  function companyCountingTombstones(
    repo: ContactSourceRecordRepository
  ): unknown {
    return new SurvivorshipService().computeGoldenView(
      ENTITY,
      repo.getByEntity(ENTITY),
      { existingProperties: { company: 'Acme' } }
    ).values.company;
  }

  it('pinReassignedSourceConflicts: a reassigned tombstoned loser record does not pin the kept value', async () => {
    const { raw, db, sourceRecords } = await survivorshipDb();
    record(sourceRecords, {
      connector: 'apple',
      remoteId: 'apple-survivor',
      company: 'Acme',
      observedAt: 1000,
    });
    // The loser's deleted Apple card, re-homed onto the survivor: newer,
    // and the only record holding the differing company.
    record(sourceRecords, {
      connector: 'apple',
      remoteId: 'apple-loser',
      company: 'Globex',
      observedAt: 2000,
      deleted: true,
    });
    expect(companyCountingTombstones(sourceRecords)).toBe('Globex');

    pinReassignedSourceConflicts(db, ENTITY, { company: 'Acme' });

    expect(
      new FieldPinRepository(db)
        .getByEntity(ENTITY)
        .filter((pin) => pin.field === 'company')
    ).toEqual([]);
    raw.close();
  });

  it('writeProvenanceFromMerge: provenance never names the tombstoned source', async () => {
    const { raw, db, sourceRecords } = await survivorshipDb();
    record(sourceRecords, {
      connector: 'linkedin',
      remoteId: 'li-c1',
      company: 'Acme',
      observedAt: 1000,
    });
    record(sourceRecords, {
      connector: 'apple',
      remoteId: 'apple-loser',
      company: 'Globex',
      observedAt: 2000,
      deleted: true,
    });
    expect(companyCountingTombstones(sourceRecords)).toBe('Globex');
    const provenanceRepo = new FieldProvenanceRepository(db);

    writeProvenanceFromMerge(provenanceRepo, ENTITY, [], {
      db,
      existingProperties: { company: 'Acme' },
    });

    const rows = provenanceRepo.getByEntity(ENTITY);
    expect(rows.find((row) => row.field === 'company')?.source).toBe(
      'linkedin'
    );
    expect(rows.map((row) => row.source)).not.toContain('apple');
    raw.close();
  });
});
