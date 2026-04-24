// SPDX-License-Identifier: EUPL-1.2
/**
 * One-shot normalization of existing Phone entities to E.164.
 *
 * Walks every current Phone entity and rewrites properties.number to
 * E.164, setting properties.country to the ISO-3166 alpha-2 code
 * derived from the number or the system locale. Unparseable numbers
 * are left untouched and counted in the log.
 *
 * Idempotent: rows already in E.164 with a country recorded are
 * skipped without writes.
 *
 * IMPORTANT: this file must not import other project modules. The
 * migration loader uses dynamic import(file://…) against .ts source
 * in dev — it does not run a bundler, so relative imports to sibling
 * source files fail to resolve at runtime. The libphonenumber glue is
 * inlined here for that reason.
 */
import type Database from 'better-sqlite3-multiple-ciphers';
import {
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

function resolveSystemCountry(): CountryCode {
  try {
    const electronModule = 'electron';
    // Dynamic name so bundlers don't try to resolve it.
    const electron = require(electronModule);
    const app = electron?.app;
    if (app && typeof app.getLocaleCountryCode === 'function') {
      const code = app.getLocaleCountryCode();
      if (code && /^[A-Z]{2}$/.test(code)) return code as CountryCode;
    }
  } catch {
    // Not in Electron — fall through.
  }
  const env = process.env.LANG || process.env.LC_ALL || '';
  const match = /_([A-Z]{2})\b/.exec(env);
  if (match) return match[1] as CountryCode;
  return 'US';
}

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

  const systemCountry = resolveSystemCountry();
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
    const defaultCountry: CountryCode =
      hintCountry && /^[A-Z]{2}$/.test(hintCountry)
        ? (hintCountry as CountryCode)
        : systemCountry;

    let parsed;
    try {
      parsed = parsePhoneNumberFromString(currentNumber, defaultCountry);
    } catch {
      unparseable++;
      continue;
    }
    if (!parsed || !parsed.isValid()) {
      unparseable++;
      continue;
    }

    const e164 = parsed.number;
    const country = parsed.country ?? defaultCountry;

    // Skip if already normalized AND country already recorded — avoid
    // touching timestamps unnecessarily.
    if (e164 === currentNumber && props.country === country) {
      skipped++;
      continue;
    }

    const newProps = {
      ...props,
      number: e164,
      country,
      country_code: country,
      ...(e164 !== currentNumber && !props.original_number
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
