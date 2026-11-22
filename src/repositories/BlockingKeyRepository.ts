// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  ContactBlockingKeyRow,
  ContactBlockingKeys,
} from '../types/contact-blocking-key';

/**
 * Story 52.3 (Phase B): indexed blocking keys for dedup candidate
 * generation.
 *
 * Backs `contact_blocking_keys` — a one-row-per-entity table of cheap,
 * indexed lookup keys (normalized email/phone/name-phonetic/company/
 * linkedin). `getCandidates` is the substrate operation: given an entity's
 * keys, find other entities that share ANY non-null key, using a UNION of
 * per-key equality selects so each branch hits its own single-column index
 * (`idx_cbk_*`) rather than falling back to a full-table scan the way a
 * single OR-joined predicate would.
 */
export class BlockingKeyRepository {
  /**
   * Field → column mapping, in a fixed order. Column names here are a
   * static whitelist (never derived from user input), so string-building
   * the SQL from this list carries no injection risk.
   */
  private static readonly BLOCKING_COLUMNS: Array<{
    field: keyof ContactBlockingKeys;
    column: string;
  }> = [
    { field: 'emailNorm', column: 'email_norm' },
    { field: 'phoneE164', column: 'phone_e164' },
    { field: 'nameDm', column: 'name_dm' },
    { field: 'companyDomain', column: 'company_domain' },
    { field: 'linkedinUrlNorm', column: 'linkedin_url_norm' },
  ];

  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert or update the blocking-key row for `entityId`. Toggle-safe:
   * calling again for the same entity updates the existing row in place.
   */
  upsert(entityId: string, keys: ContactBlockingKeys): void {
    const stmt = this.db.prepare(`
      INSERT INTO contact_blocking_keys
        (entity_id, email_norm, phone_e164, name_dm, company_domain, linkedin_url_norm, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(entity_id) DO UPDATE SET
        email_norm = excluded.email_norm,
        phone_e164 = excluded.phone_e164,
        name_dm = excluded.name_dm,
        company_domain = excluded.company_domain,
        linkedin_url_norm = excluded.linkedin_url_norm,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      entityId,
      keys.emailNorm,
      keys.phoneE164,
      keys.nameDm,
      keys.companyDomain,
      keys.linkedinUrlNorm,
      Date.now()
    );
  }

  getByEntity(entityId: string): ContactBlockingKeys | null {
    const stmt = this.db.prepare(`
      SELECT entity_id, email_norm, phone_e164, name_dm, company_domain, linkedin_url_norm, updated_at
      FROM contact_blocking_keys
      WHERE entity_id = ?
    `);
    const row = stmt.get(entityId) as ContactBlockingKeyRow | undefined;
    return row ? this.toKeys(row) : null;
  }

  /**
   * DW-282: the stored `properties` JSON of a current Contact — the
   * starting point when keys are recomputed from stored state rather than
   * from an incoming payload. `null` when the entity is missing, soft-deleted
   * or not a Contact (the caller then skips it); `{ properties: null }` when
   * the contact exists with no properties.
   */
  findCurrentContactProperties(
    entityId: string
  ): { properties: string | null } | null {
    const stmt = this.db.prepare(`
      SELECT properties FROM entities
      WHERE id = ? AND type = 'Contact' AND is_current = 1
    `);
    const row = stmt.get(entityId) as { properties: string | null } | undefined;
    return row ?? null;
  }

  deleteByEntity(entityId: string): void {
    const stmt = this.db.prepare(
      `DELETE FROM contact_blocking_keys WHERE entity_id = ?`
    );
    stmt.run(entityId);
  }

  /**
   * Candidate generation: entities (other than `entityId`) that share ANY
   * non-null blocking key with `keys`. Built as a UNION of one
   * index-backed per-key SELECT per non-null key — UNION already
   * deduplicates rows, so no extra DISTINCT wrapper is needed. Null/empty
   * keys are skipped entirely (never turned into a `column IS NULL`
   * predicate, which would defeat the point of blocking).
   */
  getCandidates(entityId: string, keys: ContactBlockingKeys): string[] {
    const activeColumns = BlockingKeyRepository.BLOCKING_COLUMNS.filter(
      ({ field }) => this.isUsableKey(keys[field])
    );
    if (activeColumns.length === 0) {
      return [];
    }

    const sql = activeColumns
      .map(
        ({ column }) =>
          `SELECT entity_id FROM contact_blocking_keys WHERE ${column} = ? AND entity_id != ?`
      )
      .join(' UNION ');
    const params = activeColumns.flatMap(({ field }) => [
      keys[field] as string,
      entityId,
    ]);

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as Array<{ entity_id: string }>;
    return rows.map((row) => row.entity_id);
  }

  private isUsableKey(value: string | null): value is string {
    return value != null && value !== '';
  }

  private toKeys(row: ContactBlockingKeyRow): ContactBlockingKeys {
    return {
      emailNorm: row.email_norm,
      phoneE164: row.phone_e164,
      nameDm: row.name_dm,
      companyDomain: row.company_domain,
      linkedinUrlNorm: row.linkedin_url_norm,
    };
  }
}
