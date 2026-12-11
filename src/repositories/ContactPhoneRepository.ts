// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactPhoneRepository (Story 90.4) — the read path behind the
 * deterministic phone search: every current contact phone, and the contact
 * rows for the ids the matcher kept.
 *
 * Phones are `Phone` entities linked from the contact by a `has_phone`
 * relation (from = contact, to = phone), E.164 in `properties.number`. Only
 * current, non-deleted contacts, relations and phones are read; every JSON
 * read is guarded with `json_valid`, so one bad row cannot raise.
 *
 * No digits index: a B-tree cannot serve substring matching, so the matcher
 * scans this list in memory (proved fast enough on 10,000 contacts by
 * `tests/integration/kg/ContactLookupService.phone.test.ts`).
 *
 * Read-only: no try/catch, so an SQL error reaches the caller.
 */

import { BaseRepository } from './BaseRepository';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { Entity } from '../services/kg/EntityService.types';
import {
  agentScopedEntitySql,
  type AgentReadScope,
} from '../types/kg/agentReadScope';

/** One current phone of one current contact. */
export interface ContactPhoneRow {
  contact_id: string;
  /** The contact's name, so callers can order matches without a second read. */
  contact_name: string | null;
  /** Stored number (E.164 when it parsed, raw otherwise); null if absent. */
  number: string | null;
  /** ISO-3166 country stored on the phone, when any. */
  country: string | null;
}

/** A raw `entities` row, as SQLite returns it. */
export interface ContactEntityRow {
  id: string;
  type: string;
  name: string | null;
  properties: string | null;
  [column: string]: unknown;
}

/** SQLite's default bound-parameter ceiling is 999; stay well under it. */
const ID_CHUNK_SIZE = 500;

/**
 * `$.<key>` of `alias.properties` as text, NULL when properties is not valid
 * JSON. CAST so a number stored as a JSON number still reaches the matcher
 * as a string (it would otherwise throw on `.slice`).
 */
function jsonTextSql(alias: string, key: string): string {
  return `CASE WHEN json_valid(${alias}.properties)
            THEN CAST(json_extract(${alias}.properties, '$.${key}') AS TEXT) END`;
}

/** BaseRepository CRUD is not supported here; rejects like the async API it stands in for. */
function notSupported<T>(): Promise<T> {
  return Promise.reject(
    new Error('not supported: read-only contact phone repository')
  );
}

export class ContactPhoneRepository extends BaseRepository<Entity> {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /**
   * Every current phone of every current, non-deleted contact. The number
   * falls back to the phone's name (the factory stores the number there too)
   * and the country to the legacy `country_code`. With an agent scope, both
   * the contact and the Phone entity must be in scope (Story 90.6), so a
   * Sensitive Phone, or one shared with a Sensitive contact, is never read.
   */
  listContactPhones(agent_scope?: AgentReadScope): ContactPhoneRow[] {
    const scoped = agent_scope
      ? ` AND ${agentScopedEntitySql('c')} AND ${agentScopedEntitySql('p')}`
      : '';
    return this.executeQuery<ContactPhoneRow>(
      `SELECT c.id AS contact_id, c.name AS contact_name,
              COALESCE(${jsonTextSql('p', 'number')}, p.name) AS number,
              COALESCE(${jsonTextSql('p', 'country')},
                       ${jsonTextSql('p', 'country_code')}) AS country
       FROM relations r
       JOIN entities c ON c.id = r.from_entity_id
       JOIN entities p ON p.id = r.to_entity_id
       WHERE r.relation_type = 'has_phone'
         AND r.is_current = 1 AND r.deleted_at IS NULL
         AND c.type = 'Contact' AND c.is_current = 1 AND c.deleted_at IS NULL
         AND p.type = 'Phone' AND p.is_current = 1 AND p.deleted_at IS NULL${scoped}`
    );
  }

  /**
   * The current, non-deleted Contact rows among `ids`, in no particular
   * order (callers order them). Unknown, deleted and non-contact ids are
   * left out.
   */
  findContactsByIds(ids: readonly string[]): ContactEntityRow[] {
    const unique = [...new Set(ids)];
    const rows: ContactEntityRow[] = [];
    for (let i = 0; i < unique.length; i += ID_CHUNK_SIZE) {
      const chunk = unique.slice(i, i + ID_CHUNK_SIZE);
      rows.push(
        ...this.executeQuery<ContactEntityRow>(
          `SELECT * FROM entities
           WHERE id IN (${chunk.map(() => '?').join(',')})
             AND type = 'Contact' AND is_current = 1 AND deleted_at IS NULL`,
          chunk
        )
      );
    }
    return rows;
  }

  // ---------------------------------------------------------------------------
  // Read-only repository: BaseRepository's CRUD abstracts are not supported.
  // Deliberate throwing stubs, not dead code.
  // ---------------------------------------------------------------------------

  create(): Promise<Entity> {
    return notSupported();
  }

  createMany(): Promise<Entity[]> {
    return notSupported();
  }

  findById(): Promise<Entity | null> {
    return notSupported();
  }

  findByIds(): Promise<Entity[]> {
    return notSupported();
  }

  update(): Promise<Entity | null> {
    return notSupported();
  }

  delete(): Promise<boolean> {
    return notSupported();
  }
}
