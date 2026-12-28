// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 49.2: the graph-wide gap rollup agrees with per-contact `gapAnalysis`
 * on a fully migrated SQLite database.
 *
 * Both sides run through the production `InsightsService` wiring, against the
 * same database and the same frozen clock. The seed covers every 49.1 rule
 * branch (story Task 4.1); for each gap type, `total` must equal the number
 * of contacts whose `gapAnalysis` includes it. `orphan` must also equal the
 * MCP `crm-summary` tool's `orphan_contacts` on the same database (AC4).
 *
 * Story 72.5: the tool now reads through the agent read scope, so its
 * `orphan_contacts` is compared with the rollup under the same scope; the
 * unscoped repository count still equals the unscoped rollup (UI paths).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Epic 49 rules with the AD-31 list inactive: the LinkedIn gap is reported
// while LinkedIn is visible. Story 89.6 hides it while LinkedIn is hidden.
vi.mock('../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import { InsightsService } from '../../../src/services/kg/intelligence/InsightsService';
import { createCrmSummaryHandler } from '../../../src/mcp/plugins/maintenance/tools/crmSummary';
import { CrmSummaryService } from '../../../src/services/kg/intelligence/CrmSummaryService';
import { CrmSummaryRepository } from '../../../src/repositories/CrmSummaryRepository';
import type { ServiceContainer } from '../../../src/mcp/types';
import {
  createAgentReadScope,
  type AgentReadScope,
} from '../../../src/types/kg/agentReadScope';
import type { GapType } from '../../../src/services/kg/IntelligenceService.types';
import { MS_PER_DAY } from '../../../src/services/kg/integrations/recencyConstants';
import {
  resetHiddenSources,
  setHiddenSources,
} from '../../helpers/hiddenSourcesMock';

beforeEach(() => setHiddenSources([]));
afterEach(() => resetHiddenSources());

const NOW = Date.parse('2026-10-15T12:00:00.000Z');

const GAP_TYPES: GapType[] = [
  'orphan',
  'missing_email',
  'missing_company_relation',
  'incomplete_role',
  'stale_interaction',
  'missing_phone',
  'missing_linkedin',
];

let db: BetterSqlite3.Database;
let dbWrapper: ReturnType<typeof createDatabaseWrapper>;
let entities: ReturnType<typeof createEntityServiceFacade>;
let insights: InsightsService;
/** Ids of the live contacts seeded by the current test. */
let contactIds: string[];
let relationSeq = 0;

function isoDaysAgo(days: number): string {
  return new Date(NOW - days * MS_PER_DAY).toISOString();
}

/** SQLite `CURRENT_TIMESTAMP` shape: zone-less, read as UTC. */
function zonelessDaysAgo(days: number): string {
  return isoDaysAgo(days).slice(0, 19).replace('T', ' ');
}

interface ContactSeed {
  properties?: Record<string, unknown>;
  createdAt?: string | null;
  lastInteractionAt?: string | null;
}

function insertEntity(
  id: string,
  type: string,
  {
    properties = {},
    createdAt = isoDaysAgo(365),
    lastInteractionAt = null,
  }: ContactSeed = {}
): void {
  db.prepare(
    `INSERT INTO entities
       (id, type, name, properties, is_current, created_at, last_interaction_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`
  ).run(id, type, id, JSON.stringify(properties), createdAt, lastInteractionAt);
}

function contact(id: string, seed: ContactSeed = {}): string {
  insertEntity(id, 'Contact', seed);
  contactIds.push(id);
  return id;
}

function relate(
  from: string,
  to: string,
  type: string,
  properties: Record<string, unknown> = {},
  isCurrent = 1
): void {
  relationSeq += 1;
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    `rel-${relationSeq}`,
    from,
    to,
    type,
    JSON.stringify(properties),
    isCurrent
  );
}

function interaction(id: string, contactId: string, occurredAt: string): void {
  db.prepare(
    `INSERT INTO contact_interactions
       (id, contact_id, source, interaction_type, occurred_at, source_ref)
     VALUES (?, ?, 'agent', 'email', ?, ?)`
  ).run(id, contactId, occurredAt, id);
}

function softDelete(id: string): void {
  db.prepare(
    `UPDATE entities SET is_current = 0, deleted_at = ? WHERE id = ?`
  ).run(isoDaysAgo(1), id);
}

/** Per-type count of contacts whose `gapAnalysis` includes that type. */
async function perContactCounts(): Promise<Record<GapType, number>> {
  const counts = Object.fromEntries(GAP_TYPES.map((t) => [t, 0])) as Record<
    GapType,
    number
  >;
  for (const id of contactIds) {
    const result = await insights.gapAnalysis(id);
    if (!result.success) {
      throw new Error(`gapAnalysis(${id}) failed: ${result.error}`);
    }
    for (const gap of result.data!) counts[gap.gap_type] += 1;
  }
  return counts;
}

async function rollupTotals(): Promise<Record<GapType, number>> {
  const result = await insights.gapRollup();
  if (!result.success) throw new Error(`gapRollup failed: ${result.error}`);
  return Object.fromEntries(
    GAP_TYPES.map((t) => [t, result.data!.counts[t].total])
  ) as Record<GapType, number>;
}

/** The crm-summary tool's `orphan_contacts`, read under `scope` (72.5). */
async function crmSummaryOrphans(
  scope: AgentReadScope = createAgentReadScope()
): Promise<number> {
  const crm = new CrmSummaryService(new CrmSummaryRepository(dbWrapper));
  const handler = createCrmSummaryHandler({
    agentReadService: {
      queryEntities: (s: AgentReadScope, filters: never, options: never) =>
        entities.queryEntities(filters, options, s),
      getCrmSummaryCounts: (s: AgentReadScope) => crm.getCrmSummaryCounts(s),
    },
  } as unknown as ServiceContainer);
  const response = await handler({}, { scope });
  expect(response.isError).toBeUndefined();
  return JSON.parse(response.content[0].text).orphan_contacts;
}

/** One live contact per 49.1 rule branch (story Task 4.1). */
function seedEveryBranch(): void {
  insertEntity('acme', 'Company');
  insertEntity('email-1', 'Email');
  insertEntity('phone-1', 'Phone');
  insertEntity('social-1', 'SocialProfile');

  // ---- presence: properties ------------------------------------------------
  contact('p-blank', { properties: { email: '' } });
  contact('p-whitespace', { properties: { email: ' \t \n ' } });
  contact('p-empty-entry', { properties: { emails: [''] } });
  contact('p-blank-address', { properties: { emails: [{ address: ' ' }] } });
  contact('p-null-entry', { properties: { phones: [null] } });
  contact('p-value', { properties: { emails: [{ value: 'a@x.test' }] } });
  contact('p-address', { properties: { emails: [{ address: 'a@x.test' }] } });
  contact('p-email-key', { properties: { emails: [{ email: 'a@x.test' }] } });
  contact('p-number-key', { properties: { phones: [{ number: '+41 79' }] } });
  contact('p-phone-key', { properties: { phones: [{ phone: '+41 79' }] } });
  contact('p-url-key', {
    properties: { linkedin: [{ url: 'https://linkedin.com/in/a' }] },
  });
  contact('p-profile-url-key', {
    properties: { linkedin: [{ profile_url: 'https://linkedin.com/in/b' }] },
  });
  contact('p-nested-object', {
    properties: { emails: [{ value: { address: 'deep@x.test' } }] },
  });
  contact('p-finite-number', { properties: { phone: 41791234567 } });
  contact('p-linkedin-url', {
    properties: { linkedin_url: 'https://www.linkedin.com/in/c' },
  });
  contact('p-company-name', { properties: { company_name: 'Acme' } });
  contact('p-company-id', { properties: { company_id: 'acme' } });
  contact('p-job-title', { properties: { job_title: 'Engineer' } });
  contact('p-title', { properties: { title: 'CTO' } });
  contact('p-current-position', { properties: { current_position: 'Lead' } });

  // ---- presence: relations -------------------------------------------------
  relate(contact('r-social-other'), 'social-1', 'has_social_profile', {
    platform: 'twitter',
    url: 'https://x.com/a',
  });
  relate(contact('r-linkedin-platform'), 'social-1', 'has_social_profile', {
    platform: 'LinkedIn',
  });
  relate(contact('r-linkedin-url'), 'social-1', 'has_social_profile', {
    url: 'https://www.LINKEDIN.com/in/d',
  });
  relate(contact('r-linkedin-profile'), 'social-1', 'has_social_profile', {
    profile_url: 'https://linkedin.com/in/e',
  });
  relate(contact('r-email-out'), 'email-1', 'has_email');
  relate('email-1', contact('r-email-in'), 'has_email');
  relate(contact('r-phone-out'), 'phone-1', 'has_phone');
  relate('phone-1', contact('r-phone-in'), 'has_phone');
  relate('social-1', contact('r-linkedin-in'), 'has_social_profile', {
    platform: 'linkedin',
  });
  relate(contact('r-email-ended'), 'email-1', 'has_email', {}, 0);

  // ---- employment ------------------------------------------------------------
  relate(contact('w-current'), 'acme', 'works_at', { start_date: '2024-01' });
  relate(
    contact('w-ended', { properties: { job_title: 'Engineer' } }),
    'acme',
    'works_at',
    { end_date: '2025-06-30' }
  );
  relate(contact('w-not-current'), 'acme', 'works_at', { is_current: false });
  relate(contact('w-incoming'), 'acme', 'works_at', {}, 1);
  relate('acme', contact('w-employs-incoming'), 'works_at');
  contact('w-titled-unlinked', { properties: { title: 'VP' } });
  contact('w-untitled-unlinked');

  // ---- orphan ----------------------------------------------------------------
  relate('acme', contact('o-incoming-only'), 'employs');
  insertEntity('gone-company', 'Company');
  relate(contact('o-deleted-endpoint'), 'gone-company', 'works_at');
  softDelete('gone-company');
  insertEntity('o-deleted-contact', 'Contact');
  softDelete('o-deleted-contact');

  // ---- recency ---------------------------------------------------------------
  contact('t-90-days', { lastInteractionAt: isoDaysAgo(90) });
  contact('t-91-days', { lastInteractionAt: isoDaysAgo(91) });
  contact('t-90-5-days', { lastInteractionAt: isoDaysAgo(90.5) });
  contact('t-future-inside', { lastInteractionAt: isoDaysAgo(-30) });
  contact('t-future-beyond', { lastInteractionAt: isoDaysAgo(-200) });
  // Newest contact_interactions row is corrupt-far-future; the writer also
  // bumped last_interaction_at to it. The older valid row must still count.
  const hidden = contact('t-far-future-hides', {
    lastInteractionAt: isoDaysAgo(-400),
  });
  interaction('i-hidden-valid', hidden, isoDaysAgo(10));
  interaction('i-hidden-far', hidden, isoDaysAgo(-400));
  const onlyRows = contact('t-interaction-only');
  interaction('i-only-old', onlyRows, isoDaysAgo(120));
  interaction('i-only-new', onlyRows, isoDaysAgo(40));
  // 90 days 23 h ago: fresh read as UTC, stale if misread as local time east of UTC.
  contact('t-zoneless-last', {
    lastInteractionAt: zonelessDaysAgo(91 - 1 / 24),
  });
  insertEntity('note-zoneless', 'Note', {
    createdAt: zonelessDaysAgo(91 - 1 / 24),
  });
  relate(contact('t-note-zoneless'), 'note-zoneless', 'has_note');
  insertEntity('note-fresh', 'Note', { createdAt: isoDaysAgo(5) });
  relate(contact('t-note-fresh'), 'note-fresh', 'has_note');
  insertEntity('note-deleted', 'Note', { createdAt: isoDaysAgo(5) });
  relate(contact('t-note-deleted'), 'note-deleted', 'has_note');
  softDelete('note-deleted');
  insertEntity('note-ended', 'Note', { createdAt: isoDaysAgo(5) });
  relate(contact('t-note-ended'), 'note-ended', 'has_note', {}, 0);
  contact('t-unparseable', { lastInteractionAt: 'not-a-date' });
  contact('t-never-90', { createdAt: isoDaysAgo(90) });
  contact('t-never-91', { createdAt: isoDaysAgo(91) });
  contact('t-never-null-created', { createdAt: null });
  contact('t-never-unparseable-created', { createdAt: 'yesterday-ish' });
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  dbWrapper = createDatabaseWrapper(db as never);
  entities = createEntityServiceFacade(db as never, dbWrapper);
  await entities.initialize();
  const relationships = createRelationshipServiceFacade(db as never);
  await relationships.initialize();
  insights = new InsightsService(dbWrapper, entities, null, relationships);
  await insights.initialize();
  contactIds = [];
  relationSeq = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  db?.close();
  vi.restoreAllMocks();
});

describe('gapRollup parity with gapAnalysis on a migrated database (Story 49.2)', () => {
  it('counts each gap type exactly as per-contact gapAnalysis does, on every rule branch (AC3)', async () => {
    seedEveryBranch();

    const expected = await perContactCounts();
    const actual = await rollupTotals();

    expect(actual).toEqual(expected);
    // The seed exercises both outcomes of every rule, so equality is not 0 = 0.
    for (const type of GAP_TYPES) {
      expect(expected[type], type).toBeGreaterThan(0);
      expect(expected[type], type).toBeLessThan(contactIds.length);
    }
  });

  it('reports open equal to total for every type and omits relation_provenance (AC2, AC7)', async () => {
    seedEveryBranch();

    const result = await insights.gapRollup();

    expect(result.success).toBe(true);
    expect(Object.keys(result.data!.counts).sort()).toEqual(
      [...GAP_TYPES].sort()
    );
    for (const type of GAP_TYPES) {
      expect(result.data!.counts[type].open).toBe(
        result.data!.counts[type].total
      );
    }
    expect(result.data).not.toHaveProperty('relation_provenance');
  });

  it('excludes soft-deleted contacts and ignores deleted notes, but keeps relations to deleted endpoints', async () => {
    seedEveryBranch();

    const deleted = await insights.gapAnalysis('o-deleted-contact');
    expect(deleted.success).toBe(false);

    const types = async (id: string) =>
      (await insights.gapAnalysis(id)).data!.map((g) => g.gap_type);
    expect(await types('o-deleted-endpoint')).not.toContain('orphan');
    expect(await types('t-note-deleted')).toContain('stale_interaction');
    expect(await types('t-far-future-hides')).not.toContain(
      'stale_interaction'
    );
    expect(await types('t-zoneless-last')).not.toContain('stale_interaction');
  });

  it('matches crm-summary orphan_contacts (AC4)', async () => {
    seedEveryBranch();
    const scope = createAgentReadScope();

    const result = await insights.gapRollup(scope);

    expect(result.data!.counts.orphan.total).toBe(
      await crmSummaryOrphans(scope)
    );
    expect(result.data!.counts.orphan.total).toBeGreaterThan(0);
    // Unscoped (the app's What to Fix list): the repository agrees too.
    expect((await insights.gapRollup()).data!.counts.orphan.total).toBe(
      new CrmSummaryRepository(dbWrapper).getOrphanCount()
    );
  });

  it('treats a contact whose only relation is "I know them" as an orphan everywhere (Story 95.3)', async () => {
    seedEveryBranch();
    insertEntity('me', 'User');
    relate('me', contact('o-known-only'), 'knows');
    relate('me', 'w-current', 'knows');

    const types = (await insights.gapAnalysis('o-known-only')).data!.map(
      (g) => g.gap_type
    );
    expect(types).toContain('orphan');

    const unscoped = (await insights.gapRollup()).data!.counts.orphan.total;
    expect(unscoped).toBe((await perContactCounts()).orphan);
    expect(unscoped).toBe(new CrmSummaryRepository(dbWrapper).getOrphanCount());
    const scope = createAgentReadScope();
    expect((await insights.gapRollup(scope)).data!.counts.orphan.total).toBe(
      await crmSummaryOrphans(scope)
    );
  });

  it('agrees with crm-summary under the agent scope when a contact is Sensitive (Story 72.5)', async () => {
    seedEveryBranch();
    insertEntity('t-secret', 'Contact');
    insertEntity('t-only-secret', 'Contact');
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current)
       VALUES ('r-only-secret', 't-only-secret', 't-secret', 'knows', 1)`
    ).run();
    db.prepare(
      `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES ('t-secret', ?)`
    ).run(isoDaysAgo(1));
    const scope = createAgentReadScope();

    const scoped = await insights.gapRollup(scope);

    expect(scoped.data!.counts.orphan.total).toBe(
      await crmSummaryOrphans(scope)
    );
    // The Sensitive contact's only neighbour is an orphan for agents only.
    const gapTypes = async (agentScope?: AgentReadScope) =>
      (
        await insights.gapAnalysis('t-only-secret', undefined, agentScope)
      ).data!.map((g) => g.gap_type);
    expect(await gapTypes(scope)).toContain('orphan');
    expect(await gapTypes()).not.toContain('orphan');
  });

  it('returns zero for every type on a base with no contacts (AC5)', async () => {
    insertEntity('acme', 'Company');

    const result = await insights.gapRollup();

    expect(result.success).toBe(true);
    for (const type of GAP_TYPES) {
      expect(result.data!.counts[type]).toEqual({ total: 0, open: 0 });
    }
    expect(await crmSummaryOrphans()).toBe(0);
  });

  it.each(['contact_interactions', 'relations'])(
    'fails rather than reporting zeros when %s is missing (AC6)',
    async (table) => {
      seedEveryBranch();
      db.exec(`DROP TABLE ${table}`);

      const result = await insights.gapRollup();

      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
    }
  );
});

describe('gapRollup performance on a migrated database (AC8)', () => {
  function seedBulk(count: number): void {
    insertEntity('acme', 'Company');
    const insertMany = db.transaction(() => {
      const ent = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, last_interaction_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`
      );
      const rel = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
         VALUES (?, ?, ?, ?, '{}', 1)`
      );
      const ia = db.prepare(
        `INSERT INTO contact_interactions (id, contact_id, source, interaction_type, occurred_at, source_ref)
         VALUES (?, ?, 'agent', 'email', ?, ?)`
      );
      // Story 49.4: dispositions on a share of the contacts, plus inherited
      // ones through merge chains, so `open` is measured with suppression.
      const disposition = db.prepare(
        `INSERT INTO observations
           (id, entity_id, observed_at, observer_type, observation_type, data, created_at)
         VALUES (?, ?, ?, 'user', 'gap_disposition', ?, ?)`
      );
      const merge = db.prepare(
        `INSERT INTO merge_history
           (id, source_entity_ids, source_entity_type, target_entity_id,
            field_selections, merged_by)
         VALUES (?, ?, 'Contact', ?, '{}', 'perf')`
      );
      const dispose = (id: string, i: number, properties: object) =>
        disposition.run(
          `disp-${id}-${i}`,
          id,
          isoDaysAgo(10),
          JSON.stringify({ properties }),
          isoDaysAgo(10)
        );
      for (let i = 0; i < count; i++) {
        const id = `bulk-${i}`;
        const props =
          i % 3 === 0
            ? { email: `p${i}@x.test`, job_title: 'Engineer' }
            : { phones: [{ number: `+41 ${i}` }] };
        ent.run(
          id,
          'Contact',
          id,
          JSON.stringify(props),
          isoDaysAgo(365),
          i % 2 === 0 ? isoDaysAgo(i % 200) : null
        );
        if (i % 4 === 0) rel.run(`bulk-w-${i}`, id, 'acme', 'works_at');
        if (i % 5 === 0) {
          ent.run(`note-${i}`, 'Note', `note-${i}`, '{}', isoDaysAgo(3), null);
          rel.run(`bulk-n-${i}`, id, `note-${i}`, 'has_note');
        }
        if (i % 7 === 0) {
          ia.run(`ia-${i}`, id, isoDaysAgo(i % 120), `ia-${i}`);
        }
        if (i % 6 === 0) {
          dispose(id, 1, { gap_type: 'missing_linkedin', action: 'dismiss' });
          dispose(id, 2, {
            gap_type: 'missing_phone',
            action: 'snooze',
            snooze_until: isoDaysAgo(-30),
          });
        }
        if (i % 50 === 0) {
          // A two-step chain (a into b into this contact) carrying a dismissal.
          const a = `loser-a-${i}`;
          const b = `loser-b-${i}`;
          ent.run(a, 'Contact', a, '{}', isoDaysAgo(365), null);
          ent.run(b, 'Contact', b, '{}', isoDaysAgo(365), null);
          db.prepare(
            `UPDATE entities SET is_current = 0, deleted_at = ? WHERE id IN (?, ?)`
          ).run(isoDaysAgo(20), a, b);
          dispose(a, 1, { gap_type: 'incomplete_role', action: 'dismiss' });
          dispose(a, 2, {
            gap_type: 'missing_company_relation',
            action: 'dismiss',
          });
          merge.run(`m-a-${i}`, JSON.stringify([a]), b);
          merge.run(`m-b-${i}`, JSON.stringify([b]), id);
        }
      }
    });
    insertMany();
  }

  it.each([
    [1_000, 500],
    [10_000, 2_000],
  ])(
    'rolls up %i contacts within %i ms',
    async (count, budgetMs) => {
      seedBulk(count);

      const started = performance.now();
      const result = await insights.gapRollup();
      const elapsed = performance.now() - started;

      expect(result.success).toBe(true);
      expect(result.data!.counts.missing_email.total).toBeGreaterThan(0);
      const counts = result.data!.counts;
      expect(counts.missing_linkedin.open).toBeLessThan(
        counts.missing_linkedin.total
      );
      // Inherited through the merge chains.
      expect(
        counts.incomplete_role.open + counts.missing_company_relation.open
      ).toBeLessThan(
        counts.incomplete_role.total + counts.missing_company_relation.total
      );
      expect(elapsed).toBeLessThan(budgetMs);
    },
    30_000
  );
});
