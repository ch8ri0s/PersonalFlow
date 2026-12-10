// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.5 (FR-L11): "Last contacted" counts only what the user or an
 * assistant recorded, end to end on the KG harness with the real migration
 * DDL. Interactions come from the production choke point
 * (`ContactInteractionRepository.recordInteraction`); the NL
 * `last_interaction_before_days` filter runs through the real search and
 * relationship facades (FTS and graph paths) and reads the column.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { up as upContactInteractions } from '../../../src/database/migrations/20260713010000-add-contact-interactions';
import { up as upEntitiesLastInteraction } from '../../../src/database/migrations/20260713050000-add-entities-last-interaction';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import { NLQueryExecutor } from '../../../src/services/kg/intelligence/NLQueryExecutor';
import type { KGQueryPlan } from '../../../src/services/kg/intelligence/nl-query-types';

const DAY_MS = 86_400_000;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY_MS).toISOString();

describe('Last contacted counts recorded sources only (Story 89.5)', () => {
  let env: KGTestEnvironment;
  let interactions: ContactInteractionRepository;
  let executor: NLQueryExecutor;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    env.db.exec('DROP TABLE IF EXISTS contact_interactions');
    await upContactInteractions(env.db as never);
    await upEntitiesLastInteraction(env.db as never);
    interactions = new ContactInteractionRepository(env.dbService);
    executor = new NLQueryExecutor(env.searchService, env.relationshipService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  async function contact(first: string): Promise<string> {
    const result = await env.entityService.createEntity({
      type: 'Contact' as never,
      name: `${first} Zephyrine`,
      data: { first_name: first, last_name: 'Zephyrine' },
    });
    if (!result.success || !result.data) {
      throw new Error(`createEntity failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  function record(contactId: string, source: string, at: string, ref: string) {
    interactions.recordInteraction({
      contact_id: contactId,
      source,
      interaction_type: 'email',
      occurred_at: at,
      source_ref: ref,
    });
  }

  function lastInteractionAt(id: string): string | null {
    return (
      env.db
        .prepare('SELECT last_interaction_at FROM entities WHERE id = ?')
        .get(id) as { last_interaction_at: string | null }
    ).last_interaction_at;
  }

  async function seedThree() {
    const old = await contact('Olga');
    const recent = await contact('Rita');
    const hiddenOnly = await contact('Hana');
    // Olga: an old assistant-recorded email, then a recent Gmail scan row.
    record(old, 'agent', daysAgo(200), 'a-olga');
    record(old, 'gmail', daysAgo(5), 'g-olga');
    // Rita: a recent assistant-recorded email.
    record(recent, 'agent', daysAgo(10), 'a-rita');
    // Hana: only a calendar meeting.
    record(hiddenOnly, 'calendar', daysAgo(3), 'k-hana');
    return { old, recent, hiddenOnly };
  }

  it('keeps hidden rows out of the column and the latest read', async () => {
    const { old, hiddenOnly } = await seedThree();
    const olgaAgentAt = new Date(daysAgo(200)).toISOString().slice(0, 10);

    expect(lastInteractionAt(old)?.slice(0, 10)).toBe(olgaAgentAt);
    expect(interactions.getLatestInteraction(old)?.source).toBe('agent');
    expect(lastInteractionAt(hiddenOnly)).toBeNull();
    expect(interactions.getLatestInteraction(hiddenOnly)).toBeNull();
  });

  it('the NL "not contacted in 90 days" filter reads the column (FTS path)', async () => {
    const { old } = await seedThree();
    const plan: KGQueryPlan = {
      query_type: 'fts',
      entity_types: ['Contact'],
      search_terms: ['Zephyrine'],
      filters: { last_interaction_before_days: 90 },
    } as KGQueryPlan;

    const result = await executor.execute(plan);

    // Olga: recorded 200 days ago (her recent Gmail row does not count).
    // Rita: recorded 10 days ago. Hana: no recorded date → excluded.
    expect(result.results.map((r) => r.entity_id)).toEqual([old]);
  });

  it('the NL filter reads the column on graph results too', async () => {
    const { old, recent, hiddenOnly } = await seedThree();
    const company = await env.entityService.createEntity({
      type: 'Company' as never,
      name: 'Quillfeather AG',
      data: { name: 'Quillfeather AG' },
    });
    if (!company.success || !company.data) throw new Error('company');
    for (const id of [old, recent, hiddenOnly]) {
      const rel = await env.relationshipService.createRelation({
        from: id,
        to: company.data.id,
        type: 'works_at' as never,
      });
      if (!rel.success) throw new Error(`works_at: ${String(rel.error)}`);
    }

    const result = await executor.execute({
      query_type: 'graph',
      entity_types: ['Contact'],
      search_terms: [],
      filters: {
        company_name: 'Quillfeather',
        relation_type: 'works_at',
        last_interaction_before_days: 90,
      },
    } as KGQueryPlan);

    expect(result.results.map((r) => r.entity_id)).toEqual([old]);
  });
});
