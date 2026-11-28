// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-325 — no duplicate suggestion names a deleted contact.
 *
 * On real SQLite with the shipped `duplicate_suggestions` schema:
 *  - the persisted full scan skips a pair whose contact was soft-deleted
 *    between the scan's read and its write (deletes are soft, so the foreign
 *    keys still resolve and the row would otherwise be stored);
 *  - `getDuplicateSuggestions` hides a pre-existing row naming a non-current
 *    contact, whatever the status filter; the row itself stays.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { DuplicateScanService } from '../../../src/services/kg/workflows/DuplicateScanService';
import { up as duplicateSuggestionsUp } from '../../../src/database/migrations/20260209000000-add-duplicate-suggestions';

describe('duplicate suggestions never name a deleted contact (DW-325)', () => {
  let env: KGTestEnvironment;
  let scan: DuplicateScanService;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    env = await setupKGTestEnvironment();
    await duplicateSuggestionsUp(
      env.db as unknown as BetterSqlite3Ciphers.Database
    );
    scan = new DuplicateScanService(env.dbService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  async function contact(first_name: string, email: string): Promise<string> {
    const result = await env.entityService.createEntity('Contact', {
      first_name,
      last_name: 'Lovelace',
      email,
    });
    return result.data!.id;
  }

  function softDelete(id: string): void {
    env.db
      .prepare(
        `UPDATE entities SET is_current = 0, valid_to = datetime('now') WHERE id = ?`
      )
      .run(id);
  }

  function storedPairs(): Array<[string, string]> {
    return (
      env.db
        .prepare(
          `SELECT contact1_id, contact2_id FROM duplicate_suggestions ORDER BY id`
        )
        .all() as Array<{ contact1_id: string; contact2_id: string }>
    ).map((r) => [r.contact1_id, r.contact2_id]);
  }

  function insertSuggestion(
    a: string,
    b: string,
    status: 'pending' | 'confirmed' | 'dismissed'
  ): void {
    const [c1, c2] = a < b ? [a, b] : [b, a];
    env.db
      .prepare(
        `INSERT INTO duplicate_suggestions (id, contact1_id, contact2_id, confidence, match_reasons, status)
         VALUES (?, ?, ?, 0.9, '[]', ?)`
      )
      .run(`ds-${c1}-${c2}`, c1, c2, status);
  }

  it('stores the pair when both contacts are still current', async () => {
    const a = await contact('Ada', 'ada@analytical.test');
    const b = await contact('Ada', 'ada@analytical.test');

    const result = await scan.runFullScan({});

    expect(result.data!.duplicates_found).toBe(1);
    expect(storedPairs()).toEqual([[a, b].sort() as [string, string]]);
  });

  it('skips a pair whose contact was deleted while the scan ran', async () => {
    await contact('Ada', 'ada@analytical.test');
    const deleted = await contact('Ada', 'ada@analytical.test');
    // Soft-delete after the scan read its pool, before it writes.
    const original = (
      scan as unknown as { processBlocks: (...args: unknown[]) => unknown }
    ).processBlocks.bind(scan);
    vi.spyOn(scan as never, 'processBlocks' as never).mockImplementation(
      (async (...args: unknown[]) => {
        const suggestions = await original(...args);
        softDelete(deleted);
        return suggestions;
      }) as never
    );

    const result = await scan.runFullScan({});

    expect(result.success).toBe(true);
    // Neither persisted nor reported.
    expect(result.data!.duplicates_found).toBe(0);
    expect(result.data!.suggestions).toEqual([]);
    expect(storedPairs()).toEqual([]);
  });

  it('a persist: false scan never returns a pair naming a contact deleted mid-scan', async () => {
    await contact('Ada', 'ada@analytical.test');
    const deleted = await contact('Ada', 'ada@analytical.test');
    const original = (
      scan as unknown as { processBlocks: (...args: unknown[]) => unknown }
    ).processBlocks.bind(scan);
    vi.spyOn(scan as never, 'processBlocks' as never).mockImplementation(
      (async (...args: unknown[]) => {
        const suggestions = await original(...args);
        softDelete(deleted);
        return suggestions;
      }) as never
    );

    const result = await scan.runFullScan({ persist: false });

    expect(result.data!.suggestions).toEqual([]);
  });

  it('the write itself re-checks currency, so a delete after the filter is not stored', async () => {
    const a = await contact('Ada', 'ada@analytical.test');
    const b = await contact('Ada', 'ada@analytical.test');
    softDelete(b);
    const [c1, c2] = [a, b].sort();
    const store = (
      scan as unknown as {
        storeDuplicateSuggestions: (s: unknown[]) => Promise<void>;
      }
    ).storeDuplicateSuggestions.bind(scan);

    await store([
      {
        id: 'ds-x',
        contact1_id: c1,
        contact2_id: c2,
        confidence: 0.9,
        match_reasons: [],
        status: 'pending',
        created_at: '2026-11-27T00:00:00.000Z',
        updated_at: '2026-11-27T00:00:00.000Z',
      },
    ]);

    expect(storedPairs()).toEqual([]);
  });

  it('hides a stored row naming a deleted contact, whatever the status filter', async () => {
    const a = await contact('Ada', 'ada@a.test');
    const b = await contact('Grace', 'grace@b.test');
    const c = await contact('Alan', 'alan@c.test');
    const d = await contact('Katherine', 'kj@d.test');
    insertSuggestion(a, b, 'pending');
    insertSuggestion(c, d, 'pending');
    insertSuggestion(a, c, 'dismissed');
    softDelete(b);
    softDelete(c);

    for (const status of [undefined, 'pending', 'dismissed'] as const) {
      const result = await scan.getDuplicateSuggestions(status);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    }

    // The stale rows are hidden, not deleted.
    expect(storedPairs()).toHaveLength(3);
  });

  it('still lists rows whose contacts are both current', async () => {
    const a = await contact('Ada', 'ada@a.test');
    const b = await contact('Grace', 'grace@b.test');
    const c = await contact('Alan', 'alan@c.test');
    insertSuggestion(a, b, 'pending');
    insertSuggestion(a, c, 'pending');
    softDelete(c);

    const result = await scan.getDuplicateSuggestions('pending');

    expect(
      result.data!.map((s) => [s.contact1_id, s.contact2_id].sort())
    ).toEqual([[a, b].sort()]);
  });
});
