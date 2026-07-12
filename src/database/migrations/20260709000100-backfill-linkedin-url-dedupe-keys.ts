// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Backfill LinkedIn URL Dedupe Keys (Story 50.2)
 *
 * Populates `dedupe_keys.linkedin_url_key` for every current Contact that has
 * a `linkedin_url` but predates the key (e.g. contacts whose dedupe_keys were
 * generated before Story 50.2, which the service backfill skips because they
 * already carry `generated_at`).
 *
 * Key = SHA-256(canonical LinkedIn URL) truncated to 16 hex — computed exactly
 * the way `DedupeKeyService` does (Story 50.1 `normalizeLinkedInUrlOrNull` +
 * `hashUtils.generateDedupeKey`). Existing email_keys / phone_keys /
 * primary_key / generated_at are preserved untouched.
 *
 * Idempotent: a row already carrying the correct key is skipped. Contacts with
 * no `linkedin_url`, or a non-profile / invalid URL (canonical → null), are
 * skipped — no empty key is written. This is key population ONLY; the historical
 * dedup *sweep* (merging existing duplicates) is Epic 52 / FR-AR46.
 *
 * IMPORTANT: migrations run via bundler-less dynamic import of .ts source, so
 * this file must NOT import project modules — the normalize + hash logic is
 * inlined below (mirrors src/shared/linkedin/normalizeUrl.ts and
 * src/utils/hashUtils.ts; a migration test cross-checks against those to guard
 * against drift).
 */

import type Database from 'better-sqlite3-multiple-ciphers';
import { createHash } from 'node:crypto';

const BATCH_SIZE = 100;
const SCHEME_PREFIX = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Inlined mirror of Story 50.1 `normalizeLinkedInUrlOrNull` (profile → canonical, else null). */
function normalizeLinkedInUrlOrNull(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  const withScheme = SCHEME_PREFIX.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }

  const labels = url.hostname.toLowerCase().split('.');
  if (labels.length < 2 || labels.slice(-2).join('.') !== 'linkedin.com') {
    return null;
  }

  const rawNoScheme = trimmed.replace(SCHEME_PREFIX, '');
  const rawBeforeQuery = rawNoScheme.split(/[?#]/, 1)[0];
  const firstSlash = rawBeforeQuery.indexOf('/');
  const rawPath = firstSlash >= 0 ? rawBeforeQuery.slice(firstSlash) : '';

  const segments = rawPath.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 0) return null;
  if (segments[0].toLowerCase() !== 'in') return null;

  const rawSlug = segments[1];
  if (!rawSlug) return null;

  return `linkedin.com/in/${rawSlug.toLowerCase()}`;
}

/** Inlined mirror of `hashUtils.generateDedupeKey` (SHA-256 → 16 hex). */
function generateDedupeKey(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return createHash('sha256').update(trimmed).digest('hex').slice(0, 16);
}

interface ContactRow {
  id: string;
  properties: string | null;
}

type RowOutcome = 'updated' | 'skipped';

/**
 * Backfill one Contact row: compute its `linkedin_url_key` from the canonical
 * URL and merge it into `dedupe_keys`. Returns 'skipped' for unparseable
 * properties, a non-profile / invalid URL (no key), or an already-current key
 * (idempotent no-op); 'updated' when a new key was written. Extracted from the
 * batch loop to keep cognitive complexity low.
 */
function backfillRow(
  row: ContactRow,
  updateStmt: Database.Statement
): RowOutcome {
  let props: Record<string, unknown>;
  try {
    props = row.properties ? JSON.parse(row.properties) : {};
  } catch {
    return 'skipped';
  }

  const canonical = normalizeLinkedInUrlOrNull(props.linkedin_url);
  const key = canonical ? generateDedupeKey(canonical) : '';
  if (!key) return 'skipped'; // non-profile / invalid URL — never write an empty key

  // A JSON array is `typeof === 'object'` too; spreading one would corrupt
  // dedupe_keys with numeric keys, so treat array (or any non-plain-object)
  // dedupe_keys as empty before merging.
  const existing =
    props.dedupe_keys &&
    typeof props.dedupe_keys === 'object' &&
    !Array.isArray(props.dedupe_keys)
      ? (props.dedupe_keys as Record<string, unknown>)
      : {};
  if (existing.linkedin_url_key === key) return 'skipped'; // already current — idempotent

  props.dedupe_keys = { ...existing, linkedin_url_key: key };
  updateStmt.run(JSON.stringify(props), row.id);
  return 'updated';
}

export function up(db: Database.Database): void {
  console.log('[backfill-linkedin-url-dedupe-keys] starting...');

  const selectStmt = db.prepare<[number, number], ContactRow>(`
    SELECT id, properties FROM entities
    WHERE type = 'Contact' AND is_current = 1
      AND json_extract(properties, '$.linkedin_url') IS NOT NULL
    ORDER BY id
    LIMIT ? OFFSET ?
  `);
  const updateStmt = db.prepare(
    `UPDATE entities SET properties = ? WHERE id = ?`
  );

  let processed = 0;
  let updated = 0;
  let skipped = 0;
  let offset = 0;

  // The WHERE filter (linkedin_url IS NOT NULL) is unaffected by our writes
  // (we only add linkedin_url_key), so LIMIT/OFFSET paging is stable.
  for (;;) {
    const rows = selectStmt.all(BATCH_SIZE, offset);
    if (rows.length === 0) break;

    for (const row of rows) {
      processed++;
      if (backfillRow(row, updateStmt) === 'updated') {
        updated++;
      } else {
        skipped++;
      }
    }

    offset += BATCH_SIZE;
  }

  console.log(
    `[backfill-linkedin-url-dedupe-keys] processed=${processed} updated=${updated} skipped=${skipped}`
  );
}

export function down(_db: Database.Database): void {
  // Non-reversible data backfill: the linkedin_url_key is recomputable from
  // linkedin_url at any time, so there is nothing meaningful to undo.
  console.log(
    '[backfill-linkedin-url-dedupe-keys] down: no-op (data backfill)'
  );
}
