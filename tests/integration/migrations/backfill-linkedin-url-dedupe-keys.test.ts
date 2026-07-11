// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: Story 50.2 backfill of dedupe_keys.linkedin_url_key.
 *
 * Seeds a real in-memory SQLite DB with Contacts, runs the backfill migration,
 * and asserts the URL key is computed from the canonical form while existing
 * email/phone/primary keys are preserved. The expected key is derived from the
 * SHARED normalizeLinkedInUrlOrNull + generateDedupeKey, so this test also
 * guards against the migration's inlined logic drifting from the shared code.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { up } from '../../../src/database/migrations/20260709000100-backfill-linkedin-url-dedupe-keys';
import { normalizeLinkedInUrlOrNull } from '../../../src/shared/linkedin/normalizeUrl';
import { generateDedupeKey } from '../../../src/utils/hashUtils';

function createSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function seedContact(
  db: Database.Database,
  id: string,
  properties: Record<string, unknown>,
  isCurrent = 1
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, 'Contact', ?, ?, ?)`
  ).run(id, id, JSON.stringify(properties), isCurrent);
}

function readProps(db: Database.Database, id: string): Record<string, any> {
  const row = db
    .prepare(`SELECT properties FROM entities WHERE id = ?`)
    .get(id) as { properties: string } | undefined;
  return row ? JSON.parse(row.properties) : {};
}

const EXISTING_KEYS = {
  primary_key: 'a1b2c3d4e5f6a7b8',
  email_keys: ['e1e2e3e4e5e6e7e8'],
  phone_keys: ['p1p2p3p4p5p6p7p8'],
  generated_at: '2026-01-01T00:00:00.000Z',
};

describe('backfill-linkedin-url-dedupe-keys migration', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    createSchema(db);
  });

  afterEach(() => {
    db?.close();
  });

  it('backfills linkedin_url_key from the canonical form, preserving other keys', () => {
    const rawUrl = 'https://www.linkedin.com/in/Jane-Doe/?utm_source=x';
    seedContact(db, 'c-profile', {
      linkedin_url: rawUrl,
      dedupe_keys: { ...EXISTING_KEYS },
    });

    up(db);

    const props = readProps(db, 'c-profile');
    const expectedKey = generateDedupeKey(normalizeLinkedInUrlOrNull(rawUrl)!);
    expect(props.dedupe_keys.linkedin_url_key).toBe(expectedKey);
    // Existing keys untouched
    expect(props.dedupe_keys.primary_key).toBe(EXISTING_KEYS.primary_key);
    expect(props.dedupe_keys.email_keys).toEqual(EXISTING_KEYS.email_keys);
    expect(props.dedupe_keys.phone_keys).toEqual(EXISTING_KEYS.phone_keys);
    expect(props.dedupe_keys.generated_at).toBe(EXISTING_KEYS.generated_at);
  });

  it('collapses raw variants of the same profile to the identical key', () => {
    seedContact(db, 'c-a', {
      linkedin_url: 'https://FR.linkedin.com/in/jane-doe/#exp',
      dedupe_keys: { ...EXISTING_KEYS },
    });
    seedContact(db, 'c-b', {
      linkedin_url: 'linkedin.com/in/JANE-DOE',
      dedupe_keys: { ...EXISTING_KEYS },
    });

    up(db);

    expect(readProps(db, 'c-a').dedupe_keys.linkedin_url_key).toBe(
      readProps(db, 'c-b').dedupe_keys.linkedin_url_key
    );
  });

  it('skips non-profile URLs (writes no empty key)', () => {
    seedContact(db, 'c-company', {
      linkedin_url: 'https://www.linkedin.com/company/acme',
      dedupe_keys: { ...EXISTING_KEYS },
    });

    up(db);

    expect(
      readProps(db, 'c-company').dedupe_keys.linkedin_url_key
    ).toBeUndefined();
  });

  it('skips contacts with no linkedin_url', () => {
    seedContact(db, 'c-nolink', { dedupe_keys: { ...EXISTING_KEYS } });

    up(db);

    expect(
      readProps(db, 'c-nolink').dedupe_keys.linkedin_url_key
    ).toBeUndefined();
  });

  it('is idempotent — a second run writes no rows for already-keyed contacts', () => {
    seedContact(db, 'c-idem', {
      linkedin_url: 'linkedin.com/in/jane-doe',
      dedupe_keys: { ...EXISTING_KEYS },
    });

    up(db);
    const after1 = readProps(db, 'c-idem');

    // Spy on the actual UPDATE execution: an idempotent second run must issue
    // zero UPDATE statements (the migration doesn't touch updated_at, so a
    // timestamp comparison would be vacuous).
    let updateRuns = 0;
    const realPrepare = db.prepare.bind(db);
    const prepareSpy = vi.spyOn(db, 'prepare').mockImplementation(((
      sql: string
    ) => {
      const stmt = realPrepare(sql);
      if (/^\s*UPDATE\s+entities/i.test(sql)) {
        const realRun = stmt.run.bind(stmt);
        stmt.run = ((...args: unknown[]) => {
          updateRuns++;
          return realRun(...(args as Parameters<typeof realRun>));
        }) as typeof stmt.run;
      }
      return stmt;
    }) as typeof db.prepare);

    up(db);
    prepareSpy.mockRestore();

    const after2 = readProps(db, 'c-idem');
    expect(after2.dedupe_keys.linkedin_url_key).toBe(
      after1.dedupe_keys.linkedin_url_key
    );
    expect(updateRuns).toBe(0);
  });

  it('treats array-typed dedupe_keys as empty (no numeric-key corruption)', () => {
    const rawUrl = 'linkedin.com/in/jane-doe';
    // A malformed contact whose dedupe_keys is a JSON array, not an object.
    seedContact(db, 'c-array', {
      linkedin_url: rawUrl,
      dedupe_keys: ['garbage', 'values'] as unknown as Record<string, unknown>,
    });

    up(db);

    const props = readProps(db, 'c-array');
    const expectedKey = generateDedupeKey(normalizeLinkedInUrlOrNull(rawUrl)!);
    // dedupe_keys is rebuilt as a plain object holding only the URL key —
    // no numeric "0"/"1" keys leaked in from spreading the array.
    expect(Array.isArray(props.dedupe_keys)).toBe(false);
    expect(props.dedupe_keys).toEqual({ linkedin_url_key: expectedKey });
    expect(props.dedupe_keys['0']).toBeUndefined();
  });
});
