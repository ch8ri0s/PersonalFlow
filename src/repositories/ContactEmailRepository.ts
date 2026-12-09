// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactEmailRepository (Story 90.3) — the read path behind the
 * deterministic email search: every current address of every current
 * contact.
 *
 * Addresses are `Email` entities linked from the contact by a `has_email`
 * relation (from = contact, to = email), the address in
 * `properties.address`. Some writers also keep one on the contact's own
 * `properties.email`; both are read. Only current, non-deleted contacts,
 * relations and emails; every JSON read is guarded with `json_valid`.
 *
 * No index: the matcher does substring matching in memory, which a B-tree
 * cannot serve (proved fast enough on 10,000 contacts by
 * `tests/integration/kg/ContactLookupService.release-gate.test.ts`).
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

/** One address of one current contact. */
export interface ContactEmailRow {
  contact_id: string;
  /** The contact's name, so callers can order matches without a second read. */
  contact_name: string | null;
  address: string | null;
}

/** `$.<key>` of `alias.properties` as text, NULL when not valid JSON. */
function jsonTextSql(alias: string, key: string): string {
  return `CASE WHEN json_valid(${alias}.properties)
            THEN CAST(json_extract(${alias}.properties, '$.${key}') AS TEXT) END`;
}

/** BaseRepository CRUD is not supported here; rejects like the async API it stands in for. */
function notSupported<T>(): Promise<T> {
  return Promise.reject(
    new Error('not supported: read-only contact email repository')
  );
}

export class ContactEmailRepository extends BaseRepository<Entity> {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /**
   * Every current address of every current, non-deleted contact: linked
   * Email entities (address, falling back to the entity name when it is
   * missing or empty), then the contact's own `properties.email` and each
   * entry of the contact form's `properties.emails` list (`{address}`
   * objects or plain strings). With an agent scope, the contact and the
   * Email entity must both be in scope.
   */
  listContactEmails(agent_scope?: AgentReadScope): ContactEmailRow[] {
    const scopedContact = agent_scope
      ? ` AND ${agentScopedEntitySql('c')}`
      : '';
    const scopedEmail = agent_scope ? ` AND ${agentScopedEntitySql('em')}` : '';
    const currentContact = `c.type = 'Contact' AND c.is_current = 1 AND c.deleted_at IS NULL${scopedContact}`;
    return this.executeQuery<ContactEmailRow>(
      `SELECT c.id AS contact_id, c.name AS contact_name,
              COALESCE(NULLIF(${jsonTextSql('em', 'address')}, ''), em.name) AS address
       FROM relations r
       JOIN entities c ON c.id = r.from_entity_id
       JOIN entities em ON em.id = r.to_entity_id
       WHERE r.relation_type = 'has_email'
         AND r.is_current = 1 AND r.deleted_at IS NULL
         AND ${currentContact}
         AND em.type = 'Email' AND em.is_current = 1 AND em.deleted_at IS NULL${scopedEmail}
       UNION ALL
       SELECT c.id, c.name, ${jsonTextSql('c', 'email')}
       FROM entities c
       WHERE ${currentContact}
         AND ${jsonTextSql('c', 'email')} IS NOT NULL
       UNION ALL
       SELECT c.id, c.name,
              CASE je.type
                WHEN 'object' THEN CAST(json_extract(je.value, '$.address') AS TEXT)
                WHEN 'text' THEN je.value
              END
       FROM entities c,
            json_each(CASE WHEN json_valid(c.properties)
                             AND json_type(c.properties, '$.emails') = 'array'
                           THEN c.properties ELSE '{"emails":[]}' END,
                      '$.emails') je
       WHERE ${currentContact}`
    );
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
