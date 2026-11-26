// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  ContactBlockingKeyRow,
  ContactBlockingKeyValueRow,
  ContactBlockingKeys,
} from '../types/contact-blocking-key';

/** The one-value key fields, each backed by a `contact_blocking_keys` column. */
type SingleKeyField = Exclude<
  keyof ContactBlockingKeys,
  'emailNorms' | 'phoneE164s'
>;

/** A candidate-query branch: 0 = strong key, 1 = weak (name/company). */
type KeyStrength = 0 | 1;

/** One candidate-generation SQL statement and its bound parameters. */
export interface CandidateQuery {
  sql: string;
  params: string[];
}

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
 *
 * DW-340: `contact_blocking_key_values` holds EVERY normalised email and
 * phone of a contact (the parent row keeps the single precedence value).
 * `upsert` replaces a contact's child rows in the same transaction as its
 * parent row, `deleteByEntity` clears both, and `getCandidates` adds one
 * index-backed branch per email/phone value through the child table.
 */
export class BlockingKeyRepository {
  /**
   * Field → column mapping, in a fixed order. Column names here are a
   * static whitelist (never derived from user input), so string-building
   * the SQL from this list carries no injection risk.
   */
  private static readonly BLOCKING_COLUMNS: Array<{
    field: SingleKeyField;
    column: string;
    strength: KeyStrength;
  }> = [
    { field: 'emailNorm', column: 'email_norm', strength: 0 },
    { field: 'phoneE164', column: 'phone_e164', strength: 0 },
    { field: 'nameDm', column: 'name_dm', strength: 1 },
    { field: 'companyDomain', column: 'company_domain', strength: 1 },
    { field: 'linkedinUrlNorm', column: 'linkedin_url_norm', strength: 0 },
  ];

  /** Most ids bound in one `IN (...)` list. */
  private static readonly PROPERTIES_CHUNK_SIZE = 500;

  /** Most child email (and phone) values one candidate query looks up. */
  static readonly MAX_CHILD_VALUES_PER_KIND = 200;

  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert or update the blocking-key row for `entityId`. Toggle-safe:
   * calling again for the same entity updates the existing row in place.
   * DW-340: the contact's child email/phone rows are replaced (not merged)
   * in the same transaction, so a removed address stops being a key.
   */
  upsert(entityId: string, keys: ContactBlockingKeys): void {
    this.db.withTransaction(() => {
      this.upsertParentRow(entityId, keys);
      this.replaceKeyValues(entityId, keys);
    });
  }

  /**
   * DW-345: {@link upsert} for many contacts, plus {@link deleteByEntity}
   * for `removedEntityIds`, in ONE transaction (same statements, no savepoint
   * per contact). All-or-nothing: a failing row rolls the whole batch back,
   * so the caller can retry contact by contact. An id listed in both
   * `entries` and `removedEntityIds` is removed, not written: removal wins.
   */
  upsertMany(
    entries: ReadonlyArray<{ entityId: string; keys: ContactBlockingKeys }>,
    removedEntityIds: readonly string[] = []
  ): void {
    const removed = new Set(removedEntityIds);
    const written = entries.filter(({ entityId }) => !removed.has(entityId));
    if (written.length === 0 && removed.size === 0) return;
    this.db.withTransaction(() => {
      for (const { entityId, keys } of written) {
        this.upsertParentRow(entityId, keys);
        this.replaceKeyValues(entityId, keys);
      }
      for (const entityId of removedEntityIds) {
        this.deleteRows(entityId);
      }
    });
  }

  private upsertParentRow(entityId: string, keys: ContactBlockingKeys): void {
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

  private replaceKeyValues(entityId: string, keys: ContactBlockingKeys): void {
    this.db
      .prepare(`DELETE FROM contact_blocking_key_values WHERE entity_id = ?`)
      .run(entityId);
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO contact_blocking_key_values (entity_id, kind, value)
      VALUES (?, ?, ?)
    `);
    for (const value of this.keyValues(keys.emailNorm, keys.emailNorms)) {
      insert.run(entityId, 'email', value);
    }
    for (const value of this.keyValues(keys.phoneE164, keys.phoneE164s)) {
      insert.run(entityId, 'phone', value);
    }
  }

  /** The precedence value plus every listed one, usable and deduplicated. */
  private keyValues(
    single: string | null,
    list: readonly string[] | undefined
  ): string[] {
    return [...new Set([single, ...(list ?? [])])].filter(
      (value): value is string => this.isUsableKey(value)
    );
  }

  /** DW-340: the contact's child email/phone keys, sorted. */
  getKeyValues(entityId: string): { emails: string[]; phones: string[] } {
    const rows = this.db
      .prepare(
        `SELECT entity_id, kind, value FROM contact_blocking_key_values
          WHERE entity_id = ? ORDER BY kind, value`
      )
      .all(entityId) as ContactBlockingKeyValueRow[];
    return {
      emails: rows.filter((r) => r.kind === 'email').map((r) => r.value),
      phones: rows.filter((r) => r.kind === 'phone').map((r) => r.value),
    };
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

  /**
   * DW-300: {@link findCurrentContactProperties} for many ids, one query per
   * chunk of {@link PROPERTIES_CHUNK_SIZE} ids. The map holds an entry only
   * for current Contacts (value `null` when it has no properties).
   */
  findCurrentContactPropertiesBatch(
    entityIds: readonly string[]
  ): Map<string, string | null> {
    const properties = new Map<string, string | null>();
    const chunkSize = BlockingKeyRepository.PROPERTIES_CHUNK_SIZE;
    for (let i = 0; i < entityIds.length; i += chunkSize) {
      const chunk = entityIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.db
        .prepare(
          `SELECT id, properties FROM entities
            WHERE id IN (${placeholders}) AND type = 'Contact' AND is_current = 1`
        )
        .all(...chunk) as Array<{ id: string; properties: string | null }>;
      for (const row of rows) properties.set(row.id, row.properties);
    }
    return properties;
  }

  /**
   * DW-299: drop the key rows (parent and child) of every entity that is no
   * longer a current Contact — e.g. losers soft-deleted before DW-301 made
   * merges remove their keys — so they stop taking fan-out cap slots.
   * Returns how many parent rows were removed.
   */
  purgeNonCurrentContactKeys(): number {
    const NOT_CURRENT = `entity_id NOT IN (
      SELECT id FROM entities WHERE type = 'Contact' AND is_current = 1)`;
    return this.db.withTransaction(() => {
      this.db
        .prepare(`DELETE FROM contact_blocking_key_values WHERE ${NOT_CURRENT}`)
        .run();
      return this.db
        .prepare(`DELETE FROM contact_blocking_keys WHERE ${NOT_CURRENT}`)
        .run().changes as number;
    });
  }

  /**
   * DW-299: one page of current Contact ids after `afterId`, in id order —
   * the keyset pagination the one-time startup re-key walks.
   */
  findCurrentContactIdsAfter(afterId: string, limit: number): string[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM entities
          WHERE type = 'Contact' AND is_current = 1 AND id > ?
          ORDER BY id ASC LIMIT ?`
      )
      .all(afterId, limit) as Array<{ id: string }>;
    return rows.map((row) => row.id);
  }

  /**
   * Drop the contact's parent row AND its child email/phone rows. Contacts
   * are soft-deleted, so the FK cascade never fires for them.
   */
  deleteByEntity(entityId: string): void {
    this.db.withTransaction(() => this.deleteRows(entityId));
  }

  private deleteRows(entityId: string): void {
    this.db
      .prepare(`DELETE FROM contact_blocking_key_values WHERE entity_id = ?`)
      .run(entityId);
    this.db
      .prepare(`DELETE FROM contact_blocking_keys WHERE entity_id = ?`)
      .run(entityId);
  }

  /**
   * Candidate generation: entities (other than `entityId`) that share ANY
   * non-null blocking key with `keys`, in the order a fan-out cap should
   * keep them: contacts sharing a strong key (email, phone, LinkedIn) first,
   * then name-only / company-only ones, each group by id.
   */
  getCandidates(entityId: string, keys: ContactBlockingKeys): string[] {
    const query = this.buildCandidateQuery(entityId, keys);
    if (!query) return [];
    const rows = this.db.prepare(query.sql).all(...query.params) as Array<{
      entity_id: string;
    }>;
    return rows.map((row) => row.entity_id);
  }

  /**
   * The SQL behind {@link getCandidates} (exposed for the index-usage test),
   * or `null` when `keys` holds no usable key. One index-backed equality
   * SELECT per non-null parent column, plus one per email/phone value
   * through `contact_blocking_key_values` (DW-340) — never an OR across
   * columns. Each branch carries its key strength; the outer GROUP BY keeps
   * an entity once, at its strongest branch. Null/empty keys are skipped
   * entirely (never turned into a `column IS NULL` predicate, which would
   * defeat the point of blocking).
   */
  buildCandidateQuery(
    entityId: string,
    keys: ContactBlockingKeys
  ): CandidateQuery | null {
    const branches: string[] = [];
    const params: string[] = [];
    for (const {
      field,
      column,
      strength,
    } of BlockingKeyRepository.BLOCKING_COLUMNS) {
      const value = keys[field];
      if (!this.isUsableKey(value)) continue;
      branches.push(
        `SELECT entity_id, ${strength} AS strength FROM contact_blocking_keys WHERE ${column} = ? AND entity_id != ?`
      );
      params.push(value, entityId);
    }
    // Capped per kind (precedence value first) so a contact with hundreds
    // of addresses stays far below SQLite's compound-SELECT term limit (500).
    const cap = BlockingKeyRepository.MAX_CHILD_VALUES_PER_KIND;
    const childValues: Array<['email' | 'phone', string]> = [
      ...this.keyValues(keys.emailNorm, keys.emailNorms)
        .slice(0, cap)
        .map((value): ['email', string] => ['email', value]),
      ...this.keyValues(keys.phoneE164, keys.phoneE164s)
        .slice(0, cap)
        .map((value): ['phone', string] => ['phone', value]),
    ];
    for (const [kind, value] of childValues) {
      branches.push(
        `SELECT entity_id, 0 AS strength FROM contact_blocking_key_values WHERE kind = ? AND value = ? AND entity_id != ?`
      );
      params.push(kind, value, entityId);
    }
    if (branches.length === 0) return null;
    return {
      sql: `SELECT entity_id FROM (${branches.join(' UNION ALL ')})
        GROUP BY entity_id ORDER BY MIN(strength), entity_id`,
      params,
    };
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
