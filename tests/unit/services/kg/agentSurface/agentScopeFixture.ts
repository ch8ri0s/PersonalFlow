// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 unit fixture: an in-memory KG (core schema + the 72.1
 * `entity_sensitivity` satellite) seeded with the agent-scope matrix.
 *
 * - `carl` is Sensitive; `note-c` and `email-c` hang off him alone,
 *   `note-s` off him and `ada`; `eve` is reachable only through him.
 * - Companies `acme` and `socgen` are Sensitive: `vera` works at `acme`
 *   (D2), `lea` carries "societe  generale" as legacy text (D7).
 * - `audit` / `setting` are system types; `gone` is soft-deleted.
 *
 * Callers must `vi.unmock('better-sqlite3')` first.
 */
import Database from 'better-sqlite3';
import { createKgCoreSchema } from '../../../../helpers/kg-core-schema';
import { ensureMigratedContactInteractionsTable } from '../../../../helpers/facade-factory';
import { up as addEntitySensitivity } from '../../../../../src/database/migrations/20261116000000-add-entity-sensitivity';

const ENTITIES: Array<[string, string, string, Record<string, unknown>]> = [
  [
    'ada',
    'Contact',
    'Ada Visible',
    {
      first_name: 'Ada',
      last_name: 'Visible',
      company: 'Open Co',
      tags: ['vip'],
    },
  ],
  [
    'bob',
    'Contact',
    'Bob Visible',
    { first_name: 'Bob', last_name: 'Visible' },
  ],
  [
    'carl',
    'Contact',
    'Carl Secret',
    {
      first_name: 'Carl',
      last_name: 'Secret',
      tags: ['vip'],
      job_title: 'Zanzibar envoy',
    },
  ],
  [
    'dora',
    'Contact',
    'Dora Visible',
    { first_name: 'Dora', last_name: 'Visible' },
  ],
  ['eve', 'Contact', 'Eve Behind', { first_name: 'Eve', last_name: 'Behind' }],
  [
    'vera',
    'Contact',
    'Vera Employed',
    {
      first_name: 'Vera',
      last_name: 'Employed',
      company: 'Acme',
      company_id: 'acme',
      job_title: 'Engineer',
      // D8: more keys that carry the private employer's name.
      headline: 'Engineer at Acme',
      company_logo_url: 'https://cdn.example/acme-logo.png',
    },
  ],
  [
    'lea',
    'Contact',
    'Lea Legacy',
    {
      first_name: 'Lea',
      last_name: 'Legacy',
      company_name: 'societe  generale',
    },
  ],
  [
    'walt',
    'Contact',
    'Carl Secret',
    { first_name: 'Carl', last_name: 'Secret' },
  ],
  ['acme', 'Company', 'Acme', { name: 'Acme' }],
  ['socgen', 'Company', 'Société Générale', { name: 'Société Générale' }],
  ['openco', 'Company', 'Open Co', { name: 'Open Co' }],
  ['note-c', 'Note', 'Zanzibar memo', { content: 'Zanzibar memo' }],
  ['note-s', 'Note', 'Quokka memo', { content: 'Quokka memo' }],
  ['note-a', 'Note', 'Ada memo', { content: 'Ada memo' }],
  [
    'email-c',
    'Email',
    'carl.private@secret.example',
    { address: 'carl.private@secret.example' },
  ],
  [
    'email-a',
    'Email',
    'ada@visible.example',
    { address: 'ada@visible.example' },
  ],
  ['audit', 'AuditLog', 'Zanzibar audit', { description: 'Zanzibar audit' }],
  ['setting', 'Setting', 'zanzibar_setting', { key: 'zanzibar_setting' }],
];

const RELATIONS: Array<[string, string, string, string]> = [
  ['r-ada-carl', 'ada', 'carl', 'knows'],
  ['r-carl-bob', 'carl', 'bob', 'knows'],
  ['r-carl-eve', 'carl', 'eve', 'knows'],
  ['r-ada-dora', 'ada', 'dora', 'knows'],
  ['r-dora-bob', 'dora', 'bob', 'knows'],
  ['r-dora-carl', 'dora', 'carl', 'knows'],
  ['r-ada-openco', 'ada', 'openco', 'works_at'],
  ['r-dora-openco', 'dora', 'openco', 'works_at'],
  ['r-vera-acme', 'vera', 'acme', 'works_at'],
  ['r-carl-note', 'carl', 'note-c', 'has_note'],
  ['r-carl-shared', 'carl', 'note-s', 'has_note'],
  ['r-ada-shared', 'ada', 'note-s', 'has_note'],
  ['r-ada-note', 'ada', 'note-a', 'has_note'],
  ['r-carl-email', 'carl', 'email-c', 'has_email'],
  ['r-ada-email', 'ada', 'email-a', 'has_email'],
];

export const SENSITIVE_IDS = ['carl', 'acme', 'socgen'] as const;

/** Ids an agent must never see. */
export const HIDDEN_IDS = [
  'carl',
  'acme',
  'socgen',
  'note-c',
  'note-s',
  'email-c',
  'audit',
  'setting',
  'gone',
] as const;

export function createAgentScopeDb(): Database.Database {
  const raw = new Database(':memory:');
  createKgCoreSchema(raw);
  raw.exec('ALTER TABLE entities ADD COLUMN last_interaction_at TEXT');
  ensureMigratedContactInteractionsTable(raw);
  // The gap engine's disposition reads (Story 49.4).
  raw.exec(`CREATE TABLE merge_history (
    id TEXT PRIMARY KEY,
    source_entity_ids TEXT NOT NULL,
    target_entity_id TEXT NOT NULL,
    merged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_undone INTEGER DEFAULT 0
  )`);
  addEntitySensitivity(raw as never);
  const insertEntity = raw.prepare(
    `INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)`
  );
  for (const [id, type, name, props] of ENTITIES) {
    insertEntity.run(id, type, name, JSON.stringify(props));
  }
  raw
    .prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, deleted_at)
       VALUES ('gone', 'Contact', 'Gone Contact', '{"first_name":"Gone"}', 0, '2026-01-01')`
    )
    .run();
  const insertRelation = raw.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type) VALUES (?, ?, ?, ?)`
  );
  for (const [id, from, to, type] of RELATIONS) {
    insertRelation.run(id, from, to, type);
  }
  raw
    .prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current)
       VALUES ('r-ended', 'ada', 'bob', 'knows', 0)`
    )
    .run();
  const mark = raw.prepare(
    `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES (?, '2026-11-22')`
  );
  for (const id of SENSITIVE_IDS) mark.run(id);
  return raw;
}

/** The IDatabaseAccess shape repositories need, over `raw`. */
export function dbAccess(raw: Database.Database): any {
  return {
    db: raw,
    prepare: (sql: string) => raw.prepare(sql),
    all: (sql: string, params: unknown[] = []) =>
      raw.prepare(sql).all(...params),
    exec: (sql: string) => raw.exec(sql),
    isConnected: () => true,
  };
}
