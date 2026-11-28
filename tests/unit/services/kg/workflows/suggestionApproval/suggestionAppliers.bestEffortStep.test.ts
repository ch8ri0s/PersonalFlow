// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-336 — the contact applier's best-effort steps (email, company) each
 * open one nested transaction and close it exactly once on every path:
 * success (RELEASE), a write returning `success: false`, a throw, and a
 * RELEASE that itself throws (then ROLLBACK). A failed step contributes
 * nothing to the outcome; a savepoint rollback that throws fails the applier.
 * The real-SQLite behaviour is covered by
 * tests/integration/kg/suggestion-approval-best-effort-steps.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { SUGGESTION_APPLIERS } from '../../../../../../src/services/kg/workflows/suggestionApproval/suggestionAppliers';
import type { ApplierContext } from '../../../../../../src/services/kg/workflows/suggestionApproval/suggestionAppliers';

function fakeDb() {
  let depth = 0;
  const calls: string[] = [];
  return {
    calls,
    get depth() {
      return depth;
    },
    beginTransaction: vi.fn(() => {
      calls.push('begin');
      depth++;
    }),
    commitTransaction: vi.fn(() => {
      calls.push('commit');
      depth--;
    }),
    rollbackTransaction: vi.fn(() => {
      calls.push('rollback');
      depth--;
    }),
  };
}

let nextId = 0;
const ok = (type: string) => ({
  success: true,
  data: { id: `${type}-${++nextId}`, type },
});

function context(opts: {
  db: ReturnType<typeof fakeDb>;
  createRelation: (o: { type: string }) => Promise<unknown>;
}): ApplierContext {
  return {
    suggestion: {
      id: 's-1',
      suggestionType: 'contact',
      payload: {
        first_name: 'Ada',
        email: 'ada@x.test',
        company: { company_name: 'Acme' },
      },
    } as never,
    user_id: 'u1',
    actor: 'u1',
    db: opts.db as never,
    deps: {
      entityService: {
        createEntity: vi.fn(async (type: string) => ok(type)),
      },
      relationshipService: { createRelation: vi.fn(opts.createRelation) },
    } as never,
  };
}

describe('contact applier best-effort steps (DW-336)', () => {
  it('commits each step once and keeps its rows on success', async () => {
    const db = fakeDb();
    const outcome = await SUGGESTION_APPLIERS.contact(
      context({ db, createRelation: async (o) => ok(o.type) })
    );

    expect(db.calls).toEqual(['begin', 'commit', 'begin', 'commit']);
    expect(db.depth).toBe(0);
    expect(outcome.result.emailEntity).toBeDefined();
    expect(outcome.result.emailRelation).toBeDefined();
    expect(outcome.result.companyEntity).toBeDefined();
    expect(outcome.result.relation).toBeDefined();
    expect(outcome.touched).toHaveLength(5);
  });

  it.each([
    ['returns success: false', async () => ({ success: false, error: 'x' })],
    [
      'throws',
      async () => {
        throw new Error('boom');
      },
    ],
  ])(
    'rolls the step back once and drops its rows when the relation %s',
    async (_label, failing) => {
      const db = fakeDb();
      const outcome = await SUGGESTION_APPLIERS.contact(
        context({
          db,
          createRelation: (o) =>
            o.type === 'has_email' ? failing() : Promise.resolve(ok(o.type)),
        })
      );

      expect(db.calls).toEqual(['begin', 'rollback', 'begin', 'commit']);
      expect(db.depth).toBe(0);
      expect(outcome.result.emailEntity).toBeUndefined();
      expect(outcome.result.emailRelation).toBeUndefined();
      expect(outcome.result.companyEntity).toBeDefined();
      // contact + company + works_at; nothing from the email step
      expect(outcome.touched).toHaveLength(3);
    }
  );

  it('rolls back when the RELEASE throws, and drops the rows', async () => {
    const db = fakeDb();
    db.commitTransaction.mockImplementationOnce(() => {
      db.calls.push('commit-failed');
      throw new Error('SQLITE_BUSY');
    });

    const outcome = await SUGGESTION_APPLIERS.contact(
      context({ db, createRelation: async (o) => ok(o.type) })
    );

    expect(db.calls).toEqual([
      'begin',
      'commit-failed',
      'rollback',
      'begin',
      'commit',
    ]);
    expect(db.depth).toBe(0);
    expect(outcome.result.emailEntity).toBeUndefined();
    expect(outcome.result.relation).toBeDefined();
  });

  it('fails the applier when the savepoint rollback itself throws', async () => {
    const db = fakeDb();
    db.rollbackTransaction.mockImplementationOnce(() => {
      throw new Error('rollback failed');
    });

    await expect(
      SUGGESTION_APPLIERS.contact(
        context({
          db,
          createRelation: async () => ({ success: false }),
        })
      )
    ).rejects.toThrow('rollback failed');
  });

  it('opens no savepoint when there is nothing to link', async () => {
    const db = fakeDb();
    const ctx = context({ db, createRelation: async (o) => ok(o.type) });
    ctx.suggestion = {
      ...ctx.suggestion,
      payload: { first_name: 'Ada' },
    } as never;

    const outcome = await SUGGESTION_APPLIERS.contact(ctx);

    expect(db.calls).toEqual([]);
    expect(outcome.touched).toHaveLength(1);
  });

  it('without a db keeps the pre-DW-336 behaviour: rows kept, no rollback', async () => {
    const ctx = context({
      db: fakeDb(),
      createRelation: async (o) =>
        o.type === 'has_email' ? { success: false } : ok(o.type),
    });
    ctx.db = undefined;

    const outcome = await SUGGESTION_APPLIERS.contact(ctx);

    // The Email the failed step created is still reported, as before.
    expect(outcome.result.emailEntity).toBeDefined();
    expect(outcome.result.emailRelation).toBeUndefined();
    expect(outcome.touched).toHaveLength(4);
  });

  it('fails the approval when the savepoint stack moved under the step', async () => {
    const db = fakeDb();
    let depth = 1;
    Object.assign(db, {
      getTransactionDepth: () => depth,
    });
    db.beginTransaction.mockImplementation(() => {
      depth++;
    });

    await expect(
      SUGGESTION_APPLIERS.contact(
        context({
          db,
          createRelation: async (o) => {
            depth++; // another chain opened a level and left it open
            return ok(o.type);
          },
        })
      )
    ).rejects.toThrow('Savepoint stack moved');
    expect(db.commitTransaction).not.toHaveBeenCalled();
    expect(db.rollbackTransaction).not.toHaveBeenCalled();
  });

  it('fails the approval when SQLite ended the whole transaction', async () => {
    const db = fakeDb();
    const raw = { inTransaction: true, prepare: vi.fn() };
    Object.assign(db, { db: raw });

    await expect(
      SUGGESTION_APPLIERS.contact(
        context({
          db,
          createRelation: async () => {
            raw.inTransaction = false;
            throw new Error('constraint: RAISE(ROLLBACK)');
          },
        })
      )
    ).rejects.toThrow('SQLite ended the approval transaction');
    expect(db.rollbackTransaction).not.toHaveBeenCalled();
  });

  it('abandons the whole transaction when ROLLBACK TO throws, then rethrows', async () => {
    const db = fakeDb();
    const run = vi.fn();
    const raw = {
      inTransaction: true,
      prepare: vi.fn(() => ({ run })),
    };
    Object.assign(db, { db: raw });
    db.rollbackTransaction.mockImplementationOnce(() => {
      throw new Error('rollback failed');
    });

    await expect(
      SUGGESTION_APPLIERS.contact(
        context({ db, createRelation: async () => ({ success: false }) })
      )
    ).rejects.toThrow('rollback failed');
    expect(raw.prepare).toHaveBeenCalledWith('ROLLBACK');
    expect(run).toHaveBeenCalled();
  });
});
