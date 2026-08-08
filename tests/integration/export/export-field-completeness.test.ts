// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Integration test: export field completeness (CSV + vCard).
 *
 * Closes GAP #3 of the 2026-08-07 coverage-gap review (deferred-work.md,
 * 2026-08-08 MED section): the ExportService output was never verified
 * field-by-field against data seeded through the REAL contact-creation
 * workflow, so a whitelist/key drift between the canonical write path
 * (ContactRelationsOrchestrator / CompanyRelationManager) and the export
 * read path (ExportService.assembleFromPrefetched / getFieldValue) could
 * silently blank columns — the entity-mapper-whitelist-drops-new-columns
 * failure class.
 *
 * Behavior classes pinned here:
 *  - every exportable field round-trips with its exact persisted value
 *    (values read back from the real SQLite rows, not from the seed input)
 *  - primary email sorts first in both CSV and vCard output
 *  - CSV escaping: comma / double-quote / embedded newline (RFC-4180) and
 *    the OWASP formula-injection apostrophe guard
 *  - vCard 4.0 escaping: comma and newline in NOTE/FN values
 *  - empty contact_ids means "export all contacts"
 *
 * Seeds through ContactWorkflowService (real services, real in-memory
 * SQLite via kg-test-setup) and calls the same ExportService instance the
 * export:toCsv / export:toVCard handlers construct
 * (src/electron/handlers/migrated/exportHandlers.ts).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Real SQLite + real file output — the global setup mocks both.
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from '../kg/helpers/kg-test-setup';
import { ExportService } from '../../../src/services/kg/export/ExportService';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

// ---------------------------------------------------------------------------
// Parsers (quote-aware, multi-line-record capable)
// ---------------------------------------------------------------------------

/**
 * Full RFC-4180 state machine — a line-based split would corrupt records
 * whose quoted fields contain raw newlines (ExportService keeps embedded
 * newlines inside quotes; see escapeCsvValue in src/utils/csvUtils.ts).
 */
function parseCsvText(text: string): {
  headers: string[];
  rows: Array<Record<string, string>>;
} {
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      record.push(field);
      field = '';
      records.push(record);
      record = [];
      i++;
    } else if (ch === '\n') {
      record.push(field);
      field = '';
      records.push(record);
      record = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  const [headers, ...rest] = records;
  return {
    headers,
    rows: rest
      .filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ''))
      .map((r) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => {
          obj[h] = r[idx] ?? '';
        });
        return obj;
      }),
  };
}

/** Split a .vcf file into per-contact line arrays (handles \r\n and \n). */
function parseVCards(text: string): string[][] {
  const cards: string[][] = [];
  let current: string[] = [];
  for (const rawLine of text.split(/\r\n|\n/)) {
    const line = rawLine.trim();
    if (line === '') continue;
    current.push(line);
    if (line === 'END:VCARD') {
      cards.push(current);
      current = [];
    }
  }
  return cards;
}

function findCard(cards: string[][], fnLine: string): string[] | undefined {
  return cards.find((c) => c.includes(fnLine));
}

// ---------------------------------------------------------------------------
// Fixture values (asserted verbatim below — keep in sync in one place)
// ---------------------------------------------------------------------------

const ALICE = {
  first_name: 'Alice',
  last_name: 'Wonder',
  bio: 'Rocketry enthusiast and part-time beekeeper',
  primaryEmail: 'alice@primary.test',
  workEmail: 'alice.work@acme.test',
  phone: '+41791234567',
  company: 'Acme Rocket Co',
  job_title: 'Chief Rocketeer',
};

const BOB = {
  first_name: 'Bob "The Builder", Sr.',
  last_name: 'Newline',
  bio: 'Line one\nLine "two", with comma',
};

const ALL_FIELD_KEYS = [
  'first_name',
  'last_name',
  'bio',
  'email',
  'phone',
  'company',
  'job_title',
  'social_profile',
  'created_at',
  'updated_at',
];

describe('Export field completeness (CSV + vCard)', () => {
  let env: KGTestEnvironment;
  let exportService: ExportService;
  let outDir: string;
  let aliceId: string;
  let bobId: string;
  let paulaId: string;
  let aliceTimestamps: { created_at: string; updated_at: string };

  let csvText: string; // BOM-stripped CSV for [alice, bob]
  let csvRaw: string; // raw file content incl. BOM
  let vcardText: string;

  beforeAll(async () => {
    env = await setupKGTestEnvironment();
    outDir = mkdtempSync(join(tmpdir(), 'pf-export-test-'));

    // --- Seed Alice through the REAL creation workflow -------------------
    const aliceResult = await env.contactWorkflowService.createContact({
      contact_data: {
        first_name: ALICE.first_name,
        last_name: ALICE.last_name,
        // Deliberately NOT primary-first: export must sort primary first.
        emails: [
          { address: ALICE.workEmail, type: 'work', is_primary: false },
          { address: ALICE.primaryEmail, type: 'personal', is_primary: true },
        ],
        phones: [{ number: ALICE.phone, type: 'mobile', is_primary: true }],
        company: ALICE.company,
        job_title: ALICE.job_title,
        properties: { bio: ALICE.bio },
      },
      skip_deduplication: true,
      create_relations: true,
    });
    expect(aliceResult.success).toBe(true);
    expect(aliceResult.data?.contact?.id).toBeDefined();
    aliceId = aliceResult.data!.contact!.id;

    // --- Seed Bob (special characters) -----------------------------------
    const bobResult = await env.contactWorkflowService.createContact({
      contact_data: {
        first_name: BOB.first_name,
        last_name: BOB.last_name,
        properties: { bio: BOB.bio },
      },
      skip_deduplication: true,
      create_relations: true,
    });
    expect(bobResult.success).toBe(true);
    bobId = bobResult.data!.contact!.id;

    // --- Seed Paula: ONLY a past employment (no current company) ---------
    const paulaResult = await env.contactWorkflowService.createContact({
      contact_data: { first_name: 'Paula', last_name: 'Past' },
      skip_deduplication: true,
      create_relations: true,
    });
    expect(paulaResult.success).toBe(true);
    paulaId = paulaResult.data!.contact!.id;

    const oldCoResult = await env.entityService.createEntity({
      type: 'Company',
      data: { name: 'Bygone Industries' },
    });
    expect(oldCoResult.success).toBe(true);
    // Mirror the shape CompanyRelationManager writes for a PAST employment:
    // properties.is_current=false + end_date, row stays active (soft-delete
    // row flag is a different axis — see src/services/kg/CLAUDE.md).
    const pastRel = await env.relationshipService.createRelation({
      from: paulaId,
      to: oldCoResult.data!.id,
      type: 'works_at',
      properties: {
        title: 'Former Analyst',
        start_date: '2020-01-01',
        end_date: '2022-06-30',
        is_current: false,
      },
    });
    expect(pastRel.success).toBe(true);

    // Read the persisted timestamps back from the real row — the CSV
    // metadata columns must echo the STORED values, not "now".
    aliceTimestamps = env.db
      .prepare('SELECT created_at, updated_at FROM entities WHERE id = ?')
      .get(aliceId) as { created_at: string; updated_at: string };

    // --- Run both exports once (same instance shape the handler builds) --
    exportService = new ExportService(
      env.dbService as unknown as IDatabaseAccess,
      env.entityService,
      env.relationshipService
    );
    await exportService.initialize();

    const csvPath = join(outDir, 'contacts.csv');
    const csvResult = await exportService.exportToCsv(
      [aliceId, bobId],
      ALL_FIELD_KEYS,
      csvPath
    );
    expect(csvResult.success).toBe(true);
    expect(csvResult.data?.count).toBe(2);
    csvRaw = readFileSync(csvPath, 'utf-8');
    csvText = csvRaw.replace(/^\uFEFF/, '');

    const vcfPath = join(outDir, 'contacts.vcf');
    const vcfResult = await exportService.exportToVCard(
      [aliceId, bobId],
      vcfPath
    );
    expect(vcfResult.success).toBe(true);
    expect(vcfResult.data?.count).toBe(2);
    vcardText = readFileSync(vcfPath, 'utf-8');
  });

  afterAll(async () => {
    await teardownKGTestEnvironment(env);
    rmSync(outDir, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------------
  // CSV
  // -------------------------------------------------------------------------

  it('CSV starts with a UTF-8 BOM and the exact header labels', () => {
    expect(csvRaw.startsWith('\uFEFF')).toBe(true);
    const { headers } = parseCsvText(csvText);
    expect(headers).toEqual([
      'First Name',
      'Last Name',
      'Bio',
      'Email',
      'Phone',
      'Company',
      'Job Title',
      'Social Profile',
      'Created At',
      'Updated At',
    ]);
  });

  it('CSV row carries every seeded field with its exact persisted value (primary email first)', () => {
    const { rows } = parseCsvText(csvText);
    expect(rows).toHaveLength(2);
    const alice = rows.find((r) => r['First Name'] === ALICE.first_name);
    expect(alice).toBeDefined();

    expect(alice!['Last Name']).toBe(ALICE.last_name);
    expect(alice!['Bio']).toBe(ALICE.bio);
    // Primary email must sort first (Story 10.2 W1), joined with '; '.
    expect(alice!['Email']).toBe(`${ALICE.primaryEmail}; ${ALICE.workEmail}`);
    // Leading '+' triggers the OWASP formula-injection apostrophe guard
    // (escapeCsvValue) — the exported cell is 'the E.164 value.
    expect(alice!['Phone']).toBe(`'${ALICE.phone}`);
    expect(alice!['Company']).toBe(ALICE.company);
    // No social profile seeded — must be empty, not garbage.
    expect(alice!['Social Profile']).toBe('');
    // Metadata columns echo the STORED row timestamps (read back above).
    expect(alice!['Created At']).toBe(aliceTimestamps.created_at);
    expect(alice!['Updated At']).toBe(aliceTimestamps.updated_at);
  });

  /**
   * PRODUCT BUG (GAP #3 — entity-mapper key drift, works_at title):
   *
   * The canonical write path stores the job title under
   * `properties.title` on the works_at relation
   * (src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts:260
   * — `title: jobTitle || ''`), but ExportService reads
   * `rel.properties?.job_title`
   * (src/services/kg/export/ExportService.ts:341). Every contact created
   * through ContactWorkflowService therefore exports an EMPTY "Job Title"
   * CSV column and NO vCard TITLE line, even though the title is persisted
   * and shown in the app (ContactHydrationService reads
   * `position || job_title`... a second reader drifting from the writer).
   *
   * Runtime evidence: seeding job_title 'Chief Rocketeer' via
   * createContact persists `{"title":"Chief Rocketeer",...}` on the
   * works_at relation; exportToCsv emits '' for the Job Title column.
   *
   * `it.fails` = the assertion below states the CORRECT behavior and is
   * expected to fail while the bug lives; when the export read path is
   * fixed this test flips red, prompting removal of the `.fails` marker.
   */
  it.fails(
    'CSV Job Title column carries the persisted works_at title (KNOWN PRODUCT BUG: title/job_title key drift)',
    () => {
      const { rows } = parseCsvText(csvText);
      const alice = rows.find((r) => r['First Name'] === ALICE.first_name);
      // Prove the value IS persisted (guards against a vacuous pin).
      const rel = env.db
        .prepare(
          `SELECT properties FROM relations
           WHERE from_entity_id = ? AND relation_type = 'works_at' AND is_current = 1`
        )
        .get(aliceId) as { properties: string };
      expect(JSON.parse(rel.properties).title).toBe(ALICE.job_title);
      // Correct behavior: the persisted title reaches the CSV column.
      expect(alice!['Job Title']).toBe(ALICE.job_title);
    }
  );

  it('CSV escapes comma, double-quote and embedded newline per RFC-4180 and round-trips exactly', () => {
    const { rows } = parseCsvText(csvText);
    const bob = rows.find((r) => r['Last Name'] === BOB.last_name);
    expect(bob).toBeDefined();
    // Round-trip: parser recovers the exact original values.
    expect(bob!['First Name']).toBe(BOB.first_name);
    expect(bob!['Bio']).toBe(BOB.bio);
    // Pin the actual escaping bytes: doubled quotes, whole field quoted.
    expect(csvText).toContain('"Bob ""The Builder"", Sr."');
    // The embedded newline stays RAW inside the quoted field.
    expect(csvText).toContain('"Line one\nLine ""two"", with comma"');
  });

  it('empty contact_ids exports ALL contacts', async () => {
    const allPath = join(outDir, 'contacts-all.csv');
    const result = await exportService.exportToCsv(
      [],
      ['first_name', 'last_name'],
      allPath
    );
    expect(result.success).toBe(true);
    expect(result.data?.count).toBe(3);
    const { rows } = parseCsvText(
      readFileSync(allPath, 'utf-8').replace(/^\uFEFF/, '')
    );
    expect(rows.map((r) => r['First Name']).sort()).toEqual([
      ALICE.first_name,
      BOB.first_name,
      'Paula',
    ]);
  });

  // -------------------------------------------------------------------------
  // vCard
  // -------------------------------------------------------------------------

  it('vCard carries every seeded field as RFC 6350 lines (primary email first)', () => {
    const cards = parseVCards(vcardText);
    expect(cards).toHaveLength(2);
    const alice = findCard(cards, `FN:${ALICE.first_name} ${ALICE.last_name}`);
    expect(alice).toBeDefined();

    expect(alice![0]).toBe('BEGIN:VCARD');
    expect(alice![1]).toBe('VERSION:4.0');
    expect(alice).toContain(`N:${ALICE.last_name};${ALICE.first_name};;;`);

    // Both emails present, primary (personal) first.
    const emailLines = alice!.filter((l) => l.startsWith('EMAIL'));
    expect(emailLines).toEqual([
      `EMAIL;TYPE=PERSONAL:${ALICE.primaryEmail}`,
      `EMAIL;TYPE=WORK:${ALICE.workEmail}`,
    ]);

    expect(alice).toContain(`TEL;TYPE=MOBILE:${ALICE.phone}`);
    expect(alice).toContain(`ORG:${ALICE.company}`);
    expect(alice).toContain(`NOTE:${ALICE.bio}`);
    // REV derives from updated_at: basic-format UTC timestamp.
    expect(alice!.some((l) => /^REV:\d{8}T\d{6}Z$/.test(l))).toBe(true);
    expect(alice![alice!.length - 1]).toBe('END:VCARD');
  });

  /**
   * PRODUCT BUG — same title/job_title key drift as the CSV pin above:
   * ExportService.contactToVCard emits TITLE from the (never-written)
   * `job_title` relation property, so no TITLE line is produced for
   * workflow-created contacts. See the CSV fixme block for evidence and
   * root cause (ExportService.ts:341 vs CompanyRelationManager.ts:260).
   */
  it.fails(
    'vCard emits a TITLE line for the current employment (KNOWN PRODUCT BUG: title/job_title key drift)',
    () => {
      const cards = parseVCards(vcardText);
      const alice = findCard(
        cards,
        `FN:${ALICE.first_name} ${ALICE.last_name}`
      );
      expect(alice).toContain(`TITLE:${ALICE.job_title}`);
    }
  );

  it('vCard escapes comma and newline in FN and NOTE values', () => {
    const cards = parseVCards(vcardText);
    // escapeVCardValue: \ -> \\, , -> \, ; -> \; and newline -> \n
    const bobFn = `FN:Bob "The Builder"\\, Sr. ${BOB.last_name}`;
    const bob = findCard(cards, bobFn);
    expect(bob).toBeDefined();
    expect(bob).toContain(`N:${BOB.last_name};Bob "The Builder"\\, Sr.;;;`);
    expect(bob).toContain('NOTE:Line one\\nLine "two"\\, with comma');
  });

  // -------------------------------------------------------------------------
  // Employment currency axis
  // -------------------------------------------------------------------------

  /**
   * PRODUCT BUG (works_at currency axis drift):
   *
   * Employment currency lives in the relation's `properties.is_current`
   * (canonical: CompanyRelationManager writes it there; ContactHydrationService
   * and src/services/kg/CLAUDE.md read it there). ExportService instead
   * derives `is_current` from the relation ROW soft-delete flag
   * (src/services/kg/export/ExportService.ts:342 — `rel.is_current !== false`),
   * so a PAST employment (properties.is_current=false, row still active)
   * is exported as the CURRENT company/ORG.
   *
   * Runtime evidence: Paula has exactly one works_at relation with
   * `properties.is_current=false` + end_date; exportToCsv emits
   * 'Bygone Industries' in her Company column and exportToVCard emits
   * ORG:Bygone Industries.
   *
   * Correct behavior asserted below: no current employment -> empty
   * Company column and no ORG line.
   */
  it.fails(
    'past-only employment is NOT exported as current company (KNOWN PRODUCT BUG: row flag used for employment currency)',
    async () => {
      const csvPath = join(outDir, 'paula.csv');
      const csvResult = await exportService.exportToCsv(
        [paulaId],
        ['first_name', 'company', 'job_title'],
        csvPath
      );
      expect(csvResult.success).toBe(true);
      const { rows } = parseCsvText(
        readFileSync(csvPath, 'utf-8').replace(/^\uFEFF/, '')
      );
      expect(rows[0]['Company']).toBe('');

      const vcfPath = join(outDir, 'paula.vcf');
      const vcfResult = await exportService.exportToVCard([paulaId], vcfPath);
      expect(vcfResult.success).toBe(true);
      const paulaCard = parseVCards(readFileSync(vcfPath, 'utf-8'))[0];
      expect(paulaCard.some((l) => l.startsWith('ORG:'))).toBe(false);
    }
  );

  it('exporting only non-existent ids fails loudly instead of writing an empty file', async () => {
    const result = await exportService.exportToCsv(
      ['no-such-contact-id'],
      ['first_name'],
      join(outDir, 'empty.csv')
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('No contacts found to export');
  });
});
