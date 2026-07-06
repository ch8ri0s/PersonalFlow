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
import { up } from '../../../src/database/migrations/20260706000100-backfill-linkedin-url-dedupe-keys';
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

  it('is idempotent — a second run makes no change', () => {
    seedContact(db, 'c-idem', {
      linkedin_url: 'linkedin.com/in/jane-doe',
      dedupe_keys: { ...EXISTING_KEYS },
    });

    up(db);
    const after1 = readProps(db, 'c-idem');
    const updatedAt1 = db
      .prepare(`SELECT updated_at FROM entities WHERE id = 'c-idem'`)
      .get() as { updated_at: string };

    up(db);
    const after2 = readProps(db, 'c-idem');

    expect(after2.dedupe_keys.linkedin_url_key).toBe(
      after1.dedupe_keys.linkedin_url_key
    );
    // Second run must not touch the row (idempotent no-op).
    const updatedAt2 = db
      .prepare(`SELECT updated_at FROM entities WHERE id = 'c-idem'`)
      .get() as { updated_at: string };
    expect(updatedAt2.updated_at).toBe(updatedAt1.updated_at);
  });
});
