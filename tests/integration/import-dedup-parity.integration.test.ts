// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1294 — CSV / vCard import decides duplicates the way the rest of the app
 * does. Real SQLite, real `BulkImportService` wired as production wires it
 * (`initializeCSVImportServices`), real `UnifiedDedupMatcher`.
 *
 * The reference is the creation-time decision (`scoreBestMatchCandidate`, the
 * one the sweep's band rules share): a row is an existing contact when the
 * best-scoring contact is in the `auto` band. The reference here scores the
 * row against EVERY contact (no blocking), so a recall miss of the import's
 * key index shows up as a disagreement too.
 *
 * Shared fixture set: exact email, name variants, phone, fuzzy near-matches
 * above and below the auto threshold, the identity-key evidence gate, the
 * same-source downgrade, keep-separate (unresolvable for an unsaved row, on
 * both paths), in-file repeats and existing-vs-new. The preview
 * (`previewDuplicates`) and the commit (`bulkImport`) run the same matcher
 * and must name the same outcome per row. In update mode a changed phone
 * no longer vetoes a contact whose email agrees (DW-1305): there the import
 * differs from the creation-time decision on purpose, pinned by
 * `expectedInUpdate`.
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
import { scoreBestMatchCandidate } from '../../src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting';
import { ContactSourceRecordRepository } from '../../src/repositories/ContactSourceRecordRepository';
import type { Entity } from '../../src/services/kg/EntityService.types';
import { AggregationRuleRepository } from '../../src/repositories/AggregationRuleRepository';
import { AggregationRuleService } from '../../src/services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import { createStoredStateBlockingKeyService } from '../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { up as upAggregationRules } from '../../src/database/migrations/20260708000000-add-aggregation-rules';
import { importVCardFiles } from '../../src/services/kg/workflows/vcard/VCardImportService';
import type { BulkImportItem } from '../../src/services/kg/workflows/helpers/types';

type Row = Record<string, unknown>;

const CSV_SOURCE = 'csv_import_parity-session';

/** Existing contacts every case runs against. */
const EXISTING: Record<string, Row> = {
  katherine: {
    first_name: 'Katherine',
    last_name: 'Johnson',
    email: 'k.johnson@nasa.example',
    phone: '+1 757 555 0101',
    company: 'NASA',
  },
  dorothy: {
    first_name: 'Dorothy',
    last_name: 'Vaughan',
    email: 'dorothy@nasa.example',
  },
  mary: {
    first_name: 'Mary',
    last_name: 'Jackson',
    phone: '+1 757 555 0199',
  },
  ada: {
    first_name: 'Ada',
    last_name: 'Lovelace',
    company: 'Analytical Engines',
  },
  alan: {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: '+44 20 7946 0001',
  },
  grace: {
    first_name: 'Grace',
    last_name: 'Hopper',
    email: 'grace@navy.example',
    source: 'apple',
  },
};

/**
 * Rows of the shared fixture, with the outcome the canonical decision gives
 * (`expected`: the existing contact's key, or null = a new contact). The
 * parity assertion below is the real check; `expected` pins which side of
 * the auto threshold each case lands on, so a scoring change that moves a
 * case is seen here, not only as "both paths moved together".
 */
const CASES: Array<{
  name: string;
  row: Row;
  expected: string | null;
  /** Update mode's outcome when it differs (DW-1305), else `expected`. */
  expectedInUpdate?: string;
}> = [
  {
    name: 'exact email and name',
    row: {
      first_name: 'Katherine',
      last_name: 'Johnson',
      email: 'k.johnson@nasa.example',
    },
    expected: 'katherine',
  },
  {
    name: 'email in another case, nickname first name',
    row: {
      first_name: 'Kathy',
      last_name: 'Johnson',
      email: 'K.Johnson@NASA.example',
    },
    expected: 'katherine',
  },
  {
    name: 'last name misspelt, same email',
    row: {
      first_name: 'Dorothy',
      last_name: 'Vaughn',
      email: 'dorothy@nasa.example',
    },
    expected: 'dorothy',
  },
  {
    name: 'same phone written differently, same name, no email',
    row: {
      first_name: 'Mary',
      last_name: 'Jackson',
      phone: '+1 (757) 555-0199',
    },
    expected: 'mary',
  },
  {
    name: 'same name only: review band, a new contact',
    row: { first_name: 'Ada', last_name: 'Lovelace' },
    expected: null,
  },
  {
    name: 'same name and company: two agreeing fields',
    row: {
      first_name: 'Ada',
      last_name: 'Lovelace',
      company: 'Analytical Engines',
    },
    expected: 'ada',
  },
  {
    name: 'evidence gate: same email, conflicting phone',
    row: {
      first_name: 'Alan',
      last_name: 'Turing',
      email: 'alan@bletchley.example',
      phone: '+44 20 7946 9999',
    },
    expected: null,
    // DW-1305: update mode writes the new phone, so the email decides.
    expectedInUpdate: 'alan',
  },
  {
    name: 'brand new person',
    row: {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@film.example',
    },
    expected: null,
  },
  {
    name: 'same name, different email: a different person',
    row: {
      first_name: 'Katherine',
      last_name: 'Johnson',
      email: 'katherine.johnson@other.example',
    },
    expected: null,
  },
];

describe('DW-1294: import dedup agrees with the canonical decision', () => {
  let env: KGTestEnvironment;
  let reference: UnifiedDedupMatcher;
  let rules: AggregationRuleService;
  const ids: Record<string, string> = {};

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    const dbAccess = rawDatabaseAccess(env.db);
    const sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    // Production wiring (`initializeCSVImportServices`), keep-separate rules
    // included, for the import under test and for the reference alike.
    await upAggregationRules(env.db);
    const ruleRepo = new AggregationRuleRepository(dbAccess);
    rules = new AggregationRuleService({
      ruleRepo,
      recomputeService: new AggregateRecomputeService({
        ruleRepo,
        sourceRecordRepo,
      }),
    });
    reference = new UnifiedDedupMatcher({
      sourceRecordRepo,
      aggregationRuleService: rules,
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
      // As production: a failed read throws (it is not an empty pool).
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
    // Grace is a live Apple card: same-source applies to her.
    sourceRecordRepo.upsert(
      {
        entityId: ids.grace!,
        connector: 'apple',
        source: 'apple',
        remoteId: 'apple-grace',
        payload: {},
        provenance: {},
        observedAt: Date.now(),
      },
      'apple'
    );
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  const contacts = (): Entity[] =>
    getAllEntitiesByType(env.db, 'Contact')
      .filter((row) => row.is_current === 1)
      .map((row) => ({
        ...row,
        properties: JSON.parse(row.properties),
      }));

  /** Creation-time decision against every contact: best `auto` or null. */
  function canonical(row: Row, source: string): string | null {
    let best: { id: string; overall: number } | null = null;
    for (const contact of contacts()) {
      const scored = scoreBestMatchCandidate(
        reference,
        { ...row, source } as never,
        contact
      );
      if (scored?.band !== 'auto') continue;
      if (!best || scored.overall > best.overall) {
        best = { id: contact.id, overall: scored.overall };
      }
    }
    return best?.id ?? null;
  }

  const keyOf = (id: string | null) =>
    id === null
      ? null
      : (Object.entries(ids).find(([, v]) => v === id)?.[0] ?? id);

  const items = (rows: Row[], source = CSV_SOURCE): BulkImportItem[] =>
    rows.map((data) => ({ entity_type: 'Contact', data: { ...data }, source }));

  async function preview(
    rows: Row[],
    source = CSV_SOURCE,
    duplicate_handling?: 'skip' | 'update'
  ) {
    const result = await env.bulkImportService.previewDuplicates(
      items(rows, source),
      { duplicate_handling }
    );
    expect(result.success).toBe(true);
    return result.data!;
  }

  for (const { name, row, expected } of CASES) {
    it(`preview agrees with the canonical decision: ${name}`, async () => {
      const [first] = await preview([row]);
      expect(keyOf(first!.match?.id ?? null)).toBe(
        keyOf(canonical(row, CSV_SOURCE))
      );
      expect(keyOf(first!.match?.id ?? null)).toBe(expected);
    });
  }

  for (const { name, row, expected, expectedInUpdate } of CASES) {
    it(`update-mode preview: ${name}`, async () => {
      const [first] = await preview([row], CSV_SOURCE, 'update');
      expect(keyOf(first!.match?.id ?? null)).toBe(
        expectedInUpdate ?? expected
      );
    });
  }

  it('commit (skip) skips exactly the rows the preview matched, on the whole fixture', async () => {
    const rows = CASES.map((c) => c.row);
    const forecast = await preview(rows);

    const result = await env.bulkImportService.bulkImport({
      items: items(rows),
      auto_deduplicate: true,
      duplicate_handling: 'skip',
      source: CSV_SOURCE,
    });
    expect(result.success).toBe(true);
    const report = result.data!;

    const matched = forecast.filter((f) => f.match !== null);
    expect(report.skipped.map((e) => e.id).sort()).toEqual(
      matched.map((f) => f.match!.id).sort()
    );
    expect(report.created).toHaveLength(rows.length - matched.length);
    expect(report.errors).toEqual([]);
  });

  it('commit (update) writes onto exactly the contacts the update preview matched', async () => {
    const rows = CASES.map((c) => c.row);
    const forecast = await preview(rows, CSV_SOURCE, 'update');

    const result = await env.bulkImportService.bulkImport({
      items: items(rows),
      auto_deduplicate: true,
      duplicate_handling: 'update',
      source: CSV_SOURCE,
    });
    expect(result.data!.merged.map((e) => e.id).sort()).toEqual(
      forecast
        .filter((f) => f.match !== null)
        .map((f) => f.match!.id)
        .sort()
    );
  });

  it('same-source: a row from the connector of a live record goes to review (a new contact)', async () => {
    const row = {
      first_name: 'Grace',
      last_name: 'Hopper',
      email: 'grace@navy.example',
    };
    const [fromApple] = await preview([row], 'apple');
    expect(fromApple!.match).toBeNull();
    expect(canonical(row, 'apple')).toBeNull();

    const [fromCsv] = await preview([row], CSV_SOURCE);
    expect(fromCsv!.match?.id).toBe(ids.grace);
    expect(canonical(row, CSV_SOURCE)).toBe(ids.grace);
  });

  it('keep-separate: an unsaved row has no id to look a rule up by, on both paths', async () => {
    // A keep-separate rule binds two saved contacts. The creation-time check
    // cannot resolve one for a contact not yet saved; neither can import.
    // With a real rule on Katherine, both still match her exact email.
    rules.writeRule(ids.katherine!, ids.dorothy!, 'keep_separate', {
      source: 'dismiss',
    });
    expect(rules.isKeepSeparate(ids.katherine!, ids.dorothy!)).toBe(true);
    const row = CASES[0]!.row;
    const [first] = await preview([row]);
    expect(first!.match?.id).toBe(ids.katherine);
    expect(canonical(row, CSV_SOURCE)).toBe(ids.katherine);
  });

  describe('in-file repeats', () => {
    const hedy = {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@film.example',
    };

    it('preview names the earlier row whose new contact a repeat will match', async () => {
      const forecast = await preview([hedy, { ...hedy }, CASES[0]!.row]);
      expect(
        forecast.map((f) => [f.match?.id ?? null, f.same_as_index])
      ).toEqual([
        [null, null],
        [null, 0],
        [ids.katherine, null],
      ]);
    });

    it('commit matches the contact it created a moment earlier (one contact)', async () => {
      const result = await env.bulkImportService.bulkImport({
        items: items([hedy, { ...hedy, first_name: 'HEDY' }]),
        auto_deduplicate: true,
        duplicate_handling: 'skip',
        source: CSV_SOURCE,
      });
      expect(result.data!.created).toHaveLength(1);
      expect(result.data!.skipped).toHaveLength(1);
      expect(
        contacts().filter((c) => c.properties?.email === 'hedy@film.example')
      ).toHaveLength(1);
    });

    it('a repeat across batches still matches (the index outlives a batch)', async () => {
      const result = await env.bulkImportService.bulkImport({
        items: items([hedy, CASES[0]!.row, { ...hedy }]),
        batch_size: 1,
        auto_deduplicate: true,
        duplicate_handling: 'skip',
        source: CSV_SOURCE,
      });
      expect(result.data!.created).toHaveLength(1);
      expect(result.data!.skipped).toHaveLength(2);
    });

    it('a row that fails the import item check is not remembered as a contact', async () => {
      const forecast = await preview([
        { company: 'No Identity Ltd' },
        { company: 'No Identity Ltd' },
      ]);
      expect(forecast.map((f) => f.same_as_index)).toEqual([null, null]);
    });
  });

  it('vCard: the same matcher decides (review-band name-only card creates a new contact)', async () => {
    const result = await env.bulkImportService.bulkImport({
      items: items(
        [
          { first_name: 'Ada', last_name: 'Lovelace' },
          {
            first_name: 'Katherine',
            last_name: 'Johnson',
            email: 'k.johnson@nasa.example',
          },
        ],
        'vcard_import'
      ),
      auto_deduplicate: true,
      duplicate_handling: 'skip',
      source: 'vcard_import',
    });
    expect(result.data!.created).toHaveLength(1);
    expect(result.data!.skipped.map((e) => e.id)).toEqual([ids.katherine]);
  });
});

describe('DW-1294: re-importing the same file adds nobody', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  const people: Row[] = [
    { first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' },
    { first_name: 'Alan', last_name: 'Turing', phone: '+44 20 7946 0001' },
    {
      first_name: 'Grace',
      last_name: 'Hopper',
      email: 'grace@navy.example',
      phone: '+1 202 555 0100',
    },
  ];

  it('CSV: the same rows in a new session are all skipped', async () => {
    for (const session of ['s1', 's2']) {
      const source = `csv_import_${session}`;
      const result = await env.bulkImportService.bulkImport({
        items: people.map((data) => ({
          entity_type: 'Contact',
          data: { ...data },
          source,
        })),
        auto_deduplicate: true,
        duplicate_handling: 'skip',
        source,
      });
      expect(result.data!.created).toHaveLength(session === 's1' ? 3 : 0);
    }
    expect(getAllEntitiesByType(env.db, 'Contact')).toHaveLength(3);
  });

  it('vCard: the same file twice (same source string every time) is all skipped the second time', async () => {
    const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
    const card = (...lines: string[]) =>
      ['BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD'].join('\r\n') +
      '\r\n';
    const file = {
      name: 'people.vcf',
      content_base64: b64(
        card('N:Lovelace;Ada;;;', 'FN:Ada Lovelace', 'EMAIL:ada@example.com') +
          card('N:Turing;Alan;;;', 'FN:Alan Turing', 'TEL:+44 20 7946 0001')
      ),
    };
    const first = await importVCardFiles(env.bulkImportService, {
      files: [file],
      duplicate_handling: 'skip',
    });
    const second = await importVCardFiles(env.bulkImportService, {
      files: [file],
      duplicate_handling: 'skip',
    });
    expect(first.added).toBe(2);
    expect(second).toMatchObject({ added: 0, skipped: 2 });
    expect(getAllEntitiesByType(env.db, 'Contact')).toHaveLength(2);
  });
});

describe('DW-1300 review: a failed contact-pool read fails the run', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    await env.entityService.createEntity('Contact', {
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
    });
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  const rows: BulkImportItem[] = [
    {
      entity_type: 'Contact',
      data: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        email: 'ada@example.com',
      },
      source: CSV_SOURCE,
    },
    {
      entity_type: 'Contact',
      data: {
        first_name: 'Hedy',
        last_name: 'Lamarr',
        email: 'hedy@example.com',
      },
      source: CSV_SOURCE,
    },
  ];

  async function expectRunFails(): Promise<void> {
    const before = getAllEntitiesByType(env.db, 'Contact').length;
    const forecast = await env.bulkImportService.previewDuplicates(rows);
    expect(forecast.success).toBe(false);

    const result = await env.bulkImportService.bulkImport({
      items: rows.map((item) => ({ ...item, data: { ...item.data } })),
      auto_deduplicate: true,
      duplicate_handling: 'skip',
      source: CSV_SOURCE,
    });
    expect(result.success).toBe(false);
    expect(getAllEntitiesByType(env.db, 'Contact')).toHaveLength(before);
  }

  it('a contact row with corrupt properties JSON: preview and commit both fail, nothing is created', async () => {
    env.db
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('00000000-0000-4000-8000-0000000000ff', 'Contact', 'Broken', '{not json', 1)`
      )
      .run();
    await expectRunFails();
  });

  it('a throwing pool read: preview and commit both fail, the pool is read once per run', async () => {
    const searchEntities = vi
      .spyOn(env.entityService, 'searchEntities')
      .mockRejectedValue(new Error('disk I/O error'));
    await expectRunFails();
    // One read for the preview run, one for the commit run.
    expect(searchEntities).toHaveBeenCalledTimes(2);
  });
});

describe('DW-1294: large pool — the in-memory index keeps import linear', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  /**
   * Names spelled in letters: the name key is a metaphone, which drops
   * digits, so "First12 Last3" would put every contact in one name bucket.
   * Ten consonants with distinct metaphone codes, one per decimal digit.
   */
  const SYLLABLES = [
    'Bo',
    'Do',
    'Fo',
    'Ko',
    'Lo',
    'Mo',
    'No',
    'Ro',
    'So',
    'Jo',
  ];
  const spelled = (n: number, width: number) =>
    String(n)
      .padStart(width, '0')
      .split('')
      .map((digit) => SYLLABLES[Number(digit)])
      .join('')
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase());

  it('previews 2,000 rows against 10,000 existing contacts: one pool read, few candidates per row, within the bound', async () => {
    const insert = env.db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Contact', ?, ?, 1)`
    );
    const person = (i: number) => ({
      first_name: spelled(i, 5),
      last_name: spelled(i % 500, 3),
      email: `person${i}@example.com`,
    });
    const seed = env.db.transaction(() => {
      for (let i = 0; i < 10_000; i++) {
        const properties = { ...person(i), company: `Company ${i % 50}` };
        insert.run(
          `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          `${properties.first_name} ${properties.last_name}`,
          JSON.stringify(properties)
        );
      }
    });
    seed();

    // Every 4th row is an existing person (same email and name); the rest
    // are new people with their own names.
    const rows: Row[] = Array.from({ length: 2_000 }, (_, i) =>
      i % 4 === 0
        ? person(i * 5)
        : {
            first_name: spelled(i, 4),
            last_name: 'Newcomer',
            email: `new${i}@import.example`,
          }
    );

    const poolReads = vi.spyOn(env.entityService, 'searchEntities');
    const scored = vi.spyOn(UnifiedDedupMatcher.prototype, 'scorePair');
    const started = performance.now();
    const result = await env.bulkImportService.previewDuplicates(
      rows.map((data) => ({ entity_type: 'Contact', data, source: CSV_SOURCE }))
    );
    const elapsed = performance.now() - started;

    expect(result.success).toBe(true);
    const matched = result.data!.filter((r) => r.match !== null);
    expect(matched).toHaveLength(500);
    expect(matched[0]!.match!.properties?.email).toBe('person0@example.com');
    // The index, not a scan: the pool is read once, and a row is scored
    // against the few contacts sharing a key with it (a scan would score
    // 2,000 x 10,000 pairs).
    expect(poolReads).toHaveBeenCalledTimes(1);
    expect(scored.mock.calls.length).toBeGreaterThanOrEqual(matched.length);
    expect(scored.mock.calls.length).toBeLessThan(rows.length * 10);
    // Generous for CI machines; the structural checks above carry the proof.
    expect(elapsed).toBeLessThan(45_000);
  }, 120_000);
});
