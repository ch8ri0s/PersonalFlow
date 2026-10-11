// SPDX-License-Identifier: EUPL-1.2
/**
 * EngagementSuggestionService unit tests — Story 55.2.
 *
 * Exercises the real ranking logic over a real in-memory SQLite database (no DB
 * mocks): stalest-first ordering, days_since_contact, urgency tiers, graceful
 * degradation when interaction data is absent, and the never-verified EXCLUDE
 * policy. Time is frozen so seeded offsets map to exact day counts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Real better-sqlite3 — the global setup mocks it.
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EngagementSuggestionService } from '../../../../../src/services/kg/relationship/EngagementSuggestionService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

const NOW = new Date('2026-07-12T00:00:00.000Z').getTime();
const MS_PER_DAY = 86_400_000;

/** ISO string for N whole days before the frozen NOW. */
const daysAgo = (n: number): string =>
  new Date(NOW - n * MS_PER_DAY).toISOString();

describe('EngagementSuggestionService', () => {
  let db: Database.Database;
  let dbAccess: IDatabaseAccess;
  let service: EngagementSuggestionService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    db = new Database(':memory:');
    // Story 55.5: the interaction signal now lives on `entities.last_interaction_at`
    // (denormalized from contact_interactions), not `contact_list_cache`.
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        last_verified_at DATETIME,
        last_interaction_at TEXT
      );
      CREATE TABLE contact_list_cache (
        id TEXT PRIMARY KEY,
        name TEXT,
        primary_email TEXT,
        primary_phone TEXT,
        linkedin_url TEXT
      );
    `);

    // Minimal IDatabaseAccess adapter — only `all` is used by the service.
    dbAccess = {
      all: async <T = unknown>(sql: string, params: unknown[] = []) =>
        db.prepare(sql).all(...(params as never[])) as T[],
    } as unknown as IDatabaseAccess;

    service = new EngagementSuggestionService(dbAccess);
  });

  afterEach(() => {
    vi.useRealTimers();
    db.close();
  });

  const seed = (opts: {
    id: string;
    name?: string | null;
    verifiedDaysAgo?: number | null;
    interactionDaysAgo?: number | null;
    email?: string | null;
    phone?: string | null;
    linkedin?: string | null;
  }): void => {
    db.prepare(
      'INSERT INTO entities (id, last_verified_at, last_interaction_at) VALUES (?, ?, ?)'
    ).run(
      opts.id,
      opts.verifiedDaysAgo == null ? null : daysAgo(opts.verifiedDaysAgo),
      opts.interactionDaysAgo == null ? null : daysAgo(opts.interactionDaysAgo)
    );
    db.prepare(
      `INSERT INTO contact_list_cache
         (id, name, primary_email, primary_phone, linkedin_url)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      opts.id,
      opts.name ?? `Contact ${opts.id}`,
      opts.email ?? null,
      opts.phone ?? null,
      opts.linkedin ?? null
    );
  };

  it('ranks stalest-first, derives urgency tiers, and computes days_since_contact', async () => {
    seed({ id: 'A', verifiedDaysAgo: 400, email: 'a@example.com' }); // high
    seed({ id: 'B', verifiedDaysAgo: 200, linkedin: 'https://lnkd/b' }); // medium
    seed({ id: 'C', interactionDaysAgo: 10, phone: '+1' }); // low, interaction-only
    seed({ id: 'D', verifiedDaysAgo: 300, interactionDaysAgo: 5 }); // low, max = 5d

    const result = await service.getReconnectSuggestions();

    // E was never seeded; A..D all have a signal. Ascending score = stalest first.
    expect(result.map((s) => s.contact_id)).toEqual(['A', 'B', 'C', 'D']);

    const [a, b, c, d] = result;

    expect(a.urgency).toBe('high');
    expect(a.context.days_since_contact).toBe(400);
    expect(b.urgency).toBe('medium');
    expect(b.context.days_since_contact).toBe(200);
    expect(c.urgency).toBe('low');
    expect(c.context.days_since_contact).toBe(10);
    // D uses max(verified 300d, interaction 5d) = 5d — the fresher signal.
    expect(d.urgency).toBe('low');
    expect(d.context.days_since_contact).toBe(5);
  });

  it('emits the snake_case, i18n-key payload with suggestion_type "reconnect" (no baked prose)', async () => {
    seed({
      id: 'A',
      name: 'Ada Lovelace',
      verifiedDaysAgo: 400,
      email: 'ada@x.io',
    });

    const [s] = await service.getReconnectSuggestions();

    expect(s).toMatchObject({
      id: 'reconnect:A',
      contact_id: 'A',
      contact_name: 'Ada Lovelace',
      suggestion_type: 'reconnect',
      urgency: 'high',
      title_key: 'suggestions.reconnect.title',
      description_key: 'suggestions.reconnect.description',
      description_params: { name: 'Ada Lovelace', days: 400 },
    });
    // No localized prose is baked into the payload (i18n happens in the UI).
    expect(s).not.toHaveProperty('title');
    expect(s).not.toHaveProperty('description');
    // snake_case boundary keys must be literally present (the client camelCases).
    expect(s.context).toHaveProperty('days_since_contact', 400);
    expect(s.context).toHaveProperty('last_interaction', null); // verification-only
    expect(s.context).toHaveProperty('recency_source', 'verification');
    expect(s.recommended_actions).toEqual([
      { action_key: 'suggestions.action.email', channel: 'email' },
    ]);
    // Backend stays snake_case; camelCase is the renderer client's job.
    expect(s).not.toHaveProperty('contactId');
    expect(s.context).not.toHaveProperty('daysSinceContact');
  });

  it('reports recency_source and a real last_interaction date accurately', async () => {
    // Interaction is the fresher signal → source 'interaction', real date kept.
    seed({ id: 'I', verifiedDaysAgo: 300, interactionDaysAgo: 20 });
    // Verification is the only signal → source 'verification', last_interaction null.
    seed({ id: 'V', verifiedDaysAgo: 50 });

    const byId = new Map(
      (await service.getReconnectSuggestions()).map((s) => [s.contact_id, s])
    );

    expect(byId.get('I')!.context.recency_source).toBe('interaction');
    expect(byId.get('I')!.context.last_interaction).toBe(daysAgo(20));
    expect(byId.get('I')!.context.days_since_contact).toBe(20);

    expect(byId.get('V')!.context.recency_source).toBe('verification');
    expect(byId.get('V')!.context.last_interaction).toBeNull();
  });

  it('rejects a future-dated signal (corruption/clock-skew defense)', async () => {
    // A future last_verified_at must NOT make a stale contact look fresh.
    seed({ id: 'future', verifiedDaysAgo: -30, interactionDaysAgo: 250 });

    const [s] = await service.getReconnectSuggestions();

    // The future verification is rejected, so interaction (250d) wins.
    expect(s.context.days_since_contact).toBe(250);
    expect(s.context.recency_source).toBe('interaction');
    expect(s.urgency).toBe('medium');
  });

  it('gracefully degrades to verification-only ranking when interaction data is absent', async () => {
    // Neither contact has interaction data (Story 55.4 not landed).
    seed({ id: 'older', verifiedDaysAgo: 500 });
    seed({ id: 'newer', verifiedDaysAgo: 100 });

    const result = await service.getReconnectSuggestions();

    expect(result.map((s) => s.contact_id)).toEqual(['older', 'newer']);
    expect(result[0].context.days_since_contact).toBe(500);
    expect(result[1].context.days_since_contact).toBe(100);
  });

  it('breaks score ties deterministically by contact_id, independent of row order (AC7)', async () => {
    // Identical recency → identical score. Insertion order is reverse-sorted,
    // so a missing/no-op tiebreaker would leave them reversed (SQLite row order).
    seed({ id: 'zeta', verifiedDaysAgo: 100 });
    seed({ id: 'alpha', verifiedDaysAgo: 100 });

    const result = await service.getReconnectSuggestions();

    // Tie on score → ascending contact_id order, not the seeded row order.
    expect(result.map((s) => s.contact_id)).toEqual(['alpha', 'zeta']);
    expect(result[0].context.days_since_contact).toBe(
      result[1].context.days_since_contact
    );
  });

  it('excludes never-verified contacts (both signals NULL — EXCLUDE policy)', async () => {
    seed({ id: 'verified', verifiedDaysAgo: 300 });
    seed({ id: 'never', verifiedDaysAgo: null, interactionDaysAgo: null }); // excluded

    const result = await service.getReconnectSuggestions();

    expect(result.map((s) => s.contact_id)).toEqual(['verified']);
  });

  it('tier boundaries are strict >: exactly 365 days is medium, exactly 180 days is low', async () => {
    // urgencyFor uses days > 365 → high and days > 180 → medium. A contact at
    // EXACTLY the cutoff must land in the LOWER tier; one day past crosses.
    seed({ id: 'at-365', verifiedDaysAgo: 365 });
    seed({ id: 'past-365', verifiedDaysAgo: 366 });
    seed({ id: 'at-180', verifiedDaysAgo: 180 });
    seed({ id: 'past-180', verifiedDaysAgo: 181 });

    const byId = new Map(
      (await service.getReconnectSuggestions()).map((s) => [s.contact_id, s])
    );

    expect(byId.get('at-365')!.context.days_since_contact).toBe(365);
    expect(byId.get('at-365')!.urgency).toBe('medium');
    expect(byId.get('past-365')!.urgency).toBe('high');

    expect(byId.get('at-180')!.context.days_since_contact).toBe(180);
    expect(byId.get('at-180')!.urgency).toBe('low');
    expect(byId.get('past-180')!.urgency).toBe('medium');
  });

  it('filters to a single urgency tier when requested', async () => {
    seed({ id: 'A', verifiedDaysAgo: 400 }); // high
    seed({ id: 'B', verifiedDaysAgo: 200 }); // medium
    seed({ id: 'C', verifiedDaysAgo: 10 }); // low

    const highOnly = await service.getReconnectSuggestions({ urgency: 'high' });
    expect(highOnly.map((s) => s.contact_id)).toEqual(['A']);

    const mediumOnly = await service.getReconnectSuggestions({
      urgency: 'medium',
    });
    expect(mediumOnly.map((s) => s.contact_id)).toEqual(['B']);
  });

  it('applies the requested limit (stalest kept)', async () => {
    seed({ id: 'A', verifiedDaysAgo: 400 });
    seed({ id: 'B', verifiedDaysAgo: 300 });
    seed({ id: 'C', verifiedDaysAgo: 200 });

    const result = await service.getReconnectSuggestions({ limit: 2 });
    expect(result.map((s) => s.contact_id)).toEqual(['A', 'B']);
  });

  it('falls back to a meeting action when no contact channel is on file', async () => {
    seed({ id: 'A', verifiedDaysAgo: 400 });

    const [s] = await service.getReconnectSuggestions();
    expect(s.recommended_actions).toEqual([
      { action_key: 'suggestions.action.meeting', channel: 'meeting' },
    ]);
  });

  it('returns an empty list when there are no candidates', async () => {
    const result = await service.getReconnectSuggestions();
    expect(result).toEqual([]);
  });

  it('Story 55.5: drives the interaction signal from entities.last_interaction_at (not the dead cache)', async () => {
    // Interaction-only candidate: NO verification, interaction ONLY on entities.
    // If the service still read contact_list_cache.last_interaction_date it would
    // find nothing here (that column no longer exists) and drop the candidate.
    db.prepare(
      'INSERT INTO entities (id, last_verified_at, last_interaction_at) VALUES (?, NULL, ?)'
    ).run('X', daysAgo(200));
    db.prepare(
      `INSERT INTO contact_list_cache (id, name, primary_email, primary_phone, linkedin_url)
       VALUES ('X', 'Xavier', 'x@e.io', NULL, NULL)`
    ).run();

    const [s] = await service.getReconnectSuggestions();
    expect(s.contact_id).toBe('X');
    expect(s.context.recency_source).toBe('interaction');
    expect(s.context.last_interaction).toBe(daysAgo(200));
    expect(s.context.days_since_contact).toBe(200);
  });
});
