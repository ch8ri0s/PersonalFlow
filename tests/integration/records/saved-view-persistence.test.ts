// SPDX-License-Identifier: EUPL-1.2
/**
 * Contract AC-053 — the build-order "Done when" restart check, minus the UI:
 * create a Tier select, set it, save a `Tier = A` view, close the database
 * file, reopen it with fresh repositories, and the view (and the filter it
 * holds) still works.
 */
import { vi, describe, it, expect, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as defsMigration from '../../../src/database/migrations/20261018100000-add-attribute-definitions';
import * as valuesMigration from '../../../src/database/migrations/20261018110000-add-entity-attribute-values';
import * as viewsMigration from '../../../src/database/migrations/20261018120000-add-saved-views';
import { AttributeDefinitionRepository } from '../../../src/repositories/AttributeDefinitionRepository';
import { EntityAttributeValueRepository } from '../../../src/repositories/EntityAttributeValueRepository';
import { ObservationRepository } from '../../../src/repositories/ObservationRepository';
import { RecordQueryRepository } from '../../../src/repositories/RecordQueryRepository';
import { SavedViewRepository } from '../../../src/repositories/SavedViewRepository';
import { AttributeDefinitionService } from '../../../src/services/kg/records/AttributeDefinitionService';
import { AttributeValueService } from '../../../src/services/kg/records/AttributeValueService';
import { RecordsQueryService } from '../../../src/services/kg/records/RecordsQueryService';
import { SavedViewService } from '../../../src/services/kg/records/SavedViewService';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

function open(file: string): {
  raw: Database.Database;
  access: IDatabaseAccess;
} {
  const raw = new Database(file);
  raw.pragma('foreign_keys = ON');
  const access = {
    db: raw,
    prepare: (sql: string) => raw.prepare(sql),
    exec: (sql: string) => raw.exec(sql),
    withTransaction: <T>(fn: () => T): T => raw.transaction(fn)(),
  } as unknown as IDatabaseAccess;
  return { raw, access };
}

describe('saved views survive an app restart (AC-053)', () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('reads the saved Tier = A view back from the reopened file and runs it', () => {
    dir = mkdtempSync(join(tmpdir(), 'pf-views-'));
    const file = join(dir, 'records.db');

    const first = open(file);
    first.raw.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT, properties JSON,
        is_current INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, last_interaction_at TEXT);
      CREATE TABLE observations (id TEXT PRIMARY KEY, entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        observed_at DATETIME NOT NULL, observer_type TEXT NOT NULL, observation_type TEXT NOT NULL,
        data JSON, confidence REAL DEFAULT 1.0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO entities (id, type, name) VALUES ('c1', 'Contact', 'Ada'), ('c2', 'Contact', 'Bob');
    `);
    defsMigration.up(first.raw as never);
    valuesMigration.up(first.raw as never);
    viewsMigration.up(first.raw as never);

    const definitions = new AttributeDefinitionRepository(first.access);
    const tier = new AttributeDefinitionService({
      db: first.access,
      definitions,
    }).create({
      entity_type: 'Contact',
      title: 'Tier',
      field_type: 'select',
      options: [{ title: 'A' }, { title: 'B' }],
    });
    const optA = tier.options[0].id;
    new AttributeValueService({
      db: first.access,
      definitions,
      values: new EntityAttributeValueRepository(first.access),
      observations: new ObservationRepository(first.access),
      records: new RecordQueryRepository(first.access),
    }).setValues({
      entity_id: 'c1',
      values: { [tier.id]: optA },
      set_by: 'user',
    });
    const saved = new SavedViewService({
      definitions,
      views: new SavedViewRepository(first.access),
    }).create({
      entity_type: 'Contact',
      name: 'Tier A',
      config: {
        filter: {
          op: 'and',
          children: [
            {
              field: { kind: 'attr', attribute_id: tier.id },
              operator: 'eq',
              value: optA,
            },
          ],
        },
      },
    });
    first.raw.close();

    const second = open(file);
    try {
      const reopenedDefinitions = new AttributeDefinitionRepository(
        second.access
      );
      const views = new SavedViewService({
        definitions: reopenedDefinitions,
        views: new SavedViewRepository(second.access),
      }).list({ entity_type: 'Contact' });
      expect(views.map((v) => [v.id, v.name])).toEqual([[saved.id, 'Tier A']]);

      const page = new RecordsQueryService({
        definitions: reopenedDefinitions,
        values: new EntityAttributeValueRepository(second.access),
        records: new RecordQueryRepository(second.access),
      }).query({
        entity_type: 'Contact',
        view_config: views[0].config,
        limit: 50,
        offset: 0,
      });
      expect(page.rows.map((r) => [r.id, r.values[tier.id]])).toEqual([
        ['c1', optA],
      ]);
    } finally {
      second.raw.close();
    }
  });
});
