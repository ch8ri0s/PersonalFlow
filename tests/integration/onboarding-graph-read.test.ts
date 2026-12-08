// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 93.2 — the onboarding graph pane's compact read
 * (`RelationshipServiceFacade.getOnboardingGraph`) over the REAL migration
 * chain: true totals, arrival order, the live-row and current-`works_at`
 * filters, the 10,000 cap, and a timing measurement on a 10k address book.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';
import { createRelationshipServiceFacade } from '../helpers/facade-factory';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';

let db: BetterSqlite3.Database;
let facade: RelationshipServiceFacade;

/** A timestamp `n` seconds after a fixed origin, so arrival order is explicit. */
const at = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString();

function insertEntity(
  id: string,
  type: 'Contact' | 'Company' | 'Tag',
  createdSecond: number,
  options: { name?: string; deleted?: boolean; current?: boolean } = {}
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, deleted_at)
     VALUES (?, ?, ?, '{}', ?, ?, ?)`
  ).run(
    id,
    type,
    options.name ?? id,
    options.current === false ? 0 : 1,
    at(createdSecond),
    options.deleted ? at(createdSecond + 1) : null
  );
}

function insertWorksAt(
  id: string,
  contactId: string,
  companyId: string,
  options: { current?: boolean; deleted?: boolean; type?: string } = {}
): void {
  db.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, deleted_at)
     VALUES (?, ?, ?, ?, '{}', ?, ?, ?)`
  ).run(
    id,
    contactId,
    companyId,
    options.type ?? 'works_at',
    options.current === false ? 0 : 1,
    at(0),
    options.deleted ? at(1) : null
  );
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  facade = createRelationshipServiceFacade(db as never);
  await facade.initialize();
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('Story 93.2: getOnboardingGraph', () => {
  it('returns an empty graph on an empty database', async () => {
    const result = await facade.getOnboardingGraph();
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      contact_total: 0,
      organisation_total: 0,
      contacts: [],
      organisations: [],
      links: [],
    });
  });

  it('returns live contacts and organisations in arrival order, and only current works_at links', async () => {
    insertEntity('c-late', 'Contact', 30);
    insertEntity('c-early', 'Contact', 10);
    insertEntity('c-gone', 'Contact', 5, { deleted: true });
    insertEntity('c-old-version', 'Contact', 6, { current: false });
    insertEntity('acme', 'Company', 20, { name: 'Acme' });
    insertEntity('globex', 'Company', 15, { name: 'Globex' });
    insertEntity('tag', 'Tag', 1);

    insertWorksAt('r1', 'c-early', 'acme');
    insertWorksAt('r2', 'c-late', 'globex', { current: false });
    insertWorksAt('r3', 'c-late', 'acme', { deleted: true });
    insertWorksAt('r4', 'c-late', 'globex', { type: 'knows' });

    const result = await facade.getOnboardingGraph();
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      contact_total: 2,
      organisation_total: 2,
      contacts: [{ id: 'c-early' }, { id: 'c-late' }],
      organisations: [
        { id: 'globex', name: 'Globex' },
        { id: 'acme', name: 'Acme' },
      ],
      links: [{ contact_id: 'c-early', organisation_id: 'acme' }],
    });
  });

  it('caps the rows at the limit but keeps the true totals', async () => {
    for (let i = 0; i < 5; i += 1) insertEntity(`c${i}`, 'Contact', i);
    insertEntity('acme', 'Company', 100);
    insertWorksAt('r-last', 'c4', 'acme');

    const result = await facade.getOnboardingGraph(3);
    expect(result.data!.contact_total).toBe(5);
    expect(result.data!.contacts.map((c) => c.id)).toEqual(['c0', 'c1', 'c2']);
    // c4 is past the cap, so its link is not returned.
    expect(result.data!.links).toEqual([]);
  });

  it('reads a 10,000-contact address book compactly (timing logged)', async () => {
    const insertContact = db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at)
       VALUES (?, 'Contact', ?, '{"notes":"a long property blob the read must not ship"}', 1, ?)`
    );
    const insertCompany = db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at)
       VALUES (?, 'Company', ?, '{}', 1, ?)`
    );
    const insertRelation = db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
       VALUES (?, ?, ?, 'works_at', '{}', 1, ?)`
    );
    db.transaction(() => {
      for (let o = 0; o < 800; o += 1)
        insertCompany.run(`org-${o}`, `Org ${o}`, at(o));
      for (let c = 0; c < 10500; c += 1) {
        insertContact.run(`contact-${c}`, `Contact ${c}`, at(1000 + c));
        if (c % 4 !== 0)
          insertRelation.run(
            `rel-${c}`,
            `contact-${c}`,
            `org-${c % 800}`,
            at(1000 + c)
          );
      }
    })();

    const started = performance.now();
    const result = await facade.getOnboardingGraph();
    const elapsedMs = performance.now() - started;
    process.stdout.write(
      `[93.2] getOnboardingGraph on 10,500 contacts / 800 organisations: ${elapsedMs.toFixed(1)}ms\n`
    );

    expect(result.success).toBe(true);
    const data = result.data!;
    expect(data.contact_total).toBe(10500);
    expect(data.organisation_total).toBe(800);
    expect(data.contacts).toHaveLength(10000);
    expect(data.contacts[0]).toEqual({ id: 'contact-0' });
    expect(data.organisations).toHaveLength(800);
    // Links only for returned contacts (the first 10,000), 3 of every 4.
    expect(data.links).toHaveLength(7500);
    expect(Object.keys(data.contacts[0])).toEqual(['id']);
    // ~12ms measured locally. Generous bound for slow CI; the earlier SQL
    // join of relations to the capped id sets took ~1.2s here.
    expect(elapsedMs).toBeLessThan(500);
  });
});
