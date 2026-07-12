// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 52.3 (Phase B): indexed blocking keys for candidate generation.
 *
 * Introduces `contact_blocking_keys`, a one-row-per-entity substrate holding
 * cheap, indexed lookup keys (normalized email/phone/name-phonetic/company/
 * linkedin) so candidate generation can find "entities that might be the
 * same contact" via indexed equality lookups instead of scanning every
 * entity through the full composite scorer. This is additive infrastructure
 * only — no existing dedup code path reads/writes it yet except the light,
 * non-fatal population tap wired into `ContactWorkflowFacade.createContact`
 * in this same phase.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating contact_blocking_keys table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_blocking_keys (
      entity_id         TEXT PRIMARY KEY,
      email_norm        TEXT,
      phone_e164        TEXT,
      name_dm           TEXT,
      company_domain    TEXT,
      linkedin_url_norm TEXT,
      updated_at        INTEGER NOT NULL,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_cbk_email_norm
      ON contact_blocking_keys(email_norm);
    CREATE INDEX IF NOT EXISTS idx_cbk_phone_e164
      ON contact_blocking_keys(phone_e164);
    CREATE INDEX IF NOT EXISTS idx_cbk_name_dm
      ON contact_blocking_keys(name_dm);
    CREATE INDEX IF NOT EXISTS idx_cbk_company_domain
      ON contact_blocking_keys(company_domain);
    CREATE INDEX IF NOT EXISTS idx_cbk_linkedin_url_norm
      ON contact_blocking_keys(linkedin_url_norm);
  `);

  console.log('contact_blocking_keys table created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping contact_blocking_keys table...');

  db.exec(`DROP TABLE IF EXISTS contact_blocking_keys;`);

  console.log('contact_blocking_keys table dropped');
}
