// SPDX-License-Identifier: EUPL-1.2
/**
 * One-shot normalization of existing Phone entities to E.164.
 *
 * Before this migration, phone numbers were stored in whatever format
 * the user typed (e.g. "077 435 39 34"). Going forward the write path
 * normalizes on insert. This migration walks every current Phone
 * entity and rewrites its `properties.number` to E.164, setting
 * `properties.country` to the ISO-3166 alpha-2 code derived from the
 * number or the system locale.
 *
 * Unparseable numbers are left untouched and logged — the display
 * layer falls back to the raw string for those.
 *
 * Idempotent: rows already in E.164 with a country set parse as
 * themselves and get rewritten to the same value.
 */
import type Database from 'better-sqlite3-multiple-ciphers';
import { normalizePhoneToE164 } from '../../services/kg/contacts/phoneNumberUtils';

interface PhoneRow {
  id: string;
  properties: string | null;
}

export function up(db: Database.Database): void {
  const rows = db
    .prepare(
      `SELECT id, properties FROM entities
       WHERE type = 'Phone' AND is_current = 1 AND deleted_at IS NULL`
    )
    .all() as PhoneRow[];

  const update = db.prepare(
    `UPDATE entities SET properties = ?, updated_at = datetime('now') WHERE id = ?`
  );

  let normalized = 0;
  let skipped = 0;
  let unparseable = 0;

  for (const row of rows) {
    let props: Record<string, unknown>;
    try {
      props = row.properties ? JSON.parse(row.properties) : {};
    } catch {
      skipped++;
      continue;
    }

    const currentNumber =
      (props.number as string | undefined) ||
      (props.phone as string | undefined);
    if (!currentNumber) {
      skipped++;
      continue;
    }

    const hintCountry =
      (props.country as string | undefined) ||
      (props.country_code as string | undefined);

    const result = normalizePhoneToE164(
      currentNumber,
      hintCountry && /^[A-Z]{2}$/.test(hintCountry)
        ? (hintCountry as Parameters<typeof normalizePhoneToE164>[1])
        : undefined
    );

    if (!result) {
      unparseable++;
      continue;
    }

    // Skip if already normalized AND country already recorded — avoid
    // touching timestamps unnecessarily.
    if (result.e164 === currentNumber && props.country === result.country) {
      skipped++;
      continue;
    }

    const newProps = {
      ...props,
      number: result.e164,
      country: result.country,
      country_code: result.country,
      ...(result.e164 !== currentNumber && !props.original_number
        ? { original_number: currentNumber }
        : {}),
    };

    update.run(JSON.stringify(newProps), row.id);
    normalized++;
  }

  // Use console.log (not logger) — logger may not be available during
  // migration. The counts surface in the migration output.
  // eslint-disable-next-line no-console
  console.log(
    `[normalize-phone-entities] normalized=${normalized} skipped=${skipped} unparseable=${unparseable} total=${rows.length}`
  );
}

export function down(_db: Database.Database): void {
  // No-op: normalization is non-destructive (original_number preserved).
  // Reverting would require restoring original_number values per row,
  // which is not worth the operational complexity.
}
