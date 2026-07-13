// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach } from 'vitest';
import { JobChangeHintSuppressionRepository } from '../../../src/repositories/JobChangeHintSuppressionRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

/**
 * Story 55.6 — the suppression store, unit-tested against a mocked db handle
 * (native-module-free). The mock models the `(contact_id, sender_domain)`
 * UNIQUE index + `ON CONFLICT DO NOTHING` semantics with a Map so idempotency
 * is provable without a real SQLite build.
 */
function makeMockDb(): { db: IDatabaseAccess; store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  const prepare = (sql: string) => {
    if (sql.includes('SELECT 1')) {
      return {
        get: (contactId: string, senderDomain: string) =>
          store.has(`${contactId}|${senderDomain}`) ? { 1: 1 } : undefined,
      };
    }
    // INSERT ... ON CONFLICT(contact_id, sender_domain) DO NOTHING
    return {
      run: (
        id: string,
        contactId: string,
        senderDomain: string,
        dismissedBy: string | null,
        suggestionId: string | null
      ) => {
        const key = `${contactId}|${senderDomain}`;
        if (!store.has(key)) {
          store.set(key, {
            id,
            contactId,
            senderDomain,
            dismissedBy,
            suggestionId,
          });
        }
      },
    };
  };
  return { db: { prepare } as unknown as IDatabaseAccess, store };
}

describe('JobChangeHintSuppressionRepository (Story 55.6)', () => {
  let repo: JobChangeHintSuppressionRepository;
  let store: Map<string, unknown>;

  beforeEach(() => {
    const mock = makeMockDb();
    store = mock.store;
    repo = new JobChangeHintSuppressionRepository(mock.db);
  });

  it('isSuppressed is false before any write, true after addSuppression for the same pair', () => {
    expect(repo.isSuppressed('c-jane', 'newco.com')).toBe(false);
    repo.addSuppression({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
      suggestion_id: 's-1',
    });
    expect(repo.isSuppressed('c-jane', 'newco.com')).toBe(true);
  });

  it('is scoped to the exact (contact_id, sender_domain) pair', () => {
    repo.addSuppression({ contact_id: 'c-jane', sender_domain: 'newco.com' });
    expect(repo.isSuppressed('c-jane', 'other.com')).toBe(false);
    expect(repo.isSuppressed('c-bob', 'newco.com')).toBe(false);
  });

  it('is idempotent: adding the same pair twice keeps exactly one row', () => {
    repo.addSuppression({ contact_id: 'c-jane', sender_domain: 'newco.com' });
    repo.addSuppression({ contact_id: 'c-jane', sender_domain: 'newco.com' });
    expect(store.size).toBe(1);
  });
});
