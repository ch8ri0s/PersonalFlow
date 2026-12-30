// SPDX-License-Identifier: EUPL-1.2
/**
 * #801 / #802, end to end on real SQLite.
 *
 * #801: `createEntity` stored a `Date` property as `{}`, so expiry checks
 * compared against an invalid date and never expired.
 * #802: the `session_token` filter was dropped, so any token resolved to the
 * newest Session row.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { UserSessionService } from '../../src/services/kg/UserSessionService';
import { createEntityServiceFacade } from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import {
  createDmaConsentEntity,
  getDmaConsent,
  isDmaConsentExpired,
} from '../../src/plugins/linkedin/dma/dmaConsent';
import { KG_SCHEMA } from '../setup/testSchema';

const HOUR_MS = 60 * 60 * 1000;

describe('Date storage and session lookup', () => {
  let db: Database.Database;
  let entityService: EntityServiceFacade;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    entityService = createEntityServiceFacade(db);
    await entityService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  const storedProperties = (id: string): Record<string, unknown> => {
    const row = db
      .prepare('SELECT properties FROM entities WHERE id = ?')
      .get(id) as { properties: string };
    return JSON.parse(row.properties) as Record<string, unknown>;
  };

  it('stores Date properties as ISO strings, nested ones included (#801)', async () => {
    const when = new Date('2026-03-01T10:00:00.000Z');
    const result = await entityService.createEntity('Consent', {
      consent_type: 'test',
      granted_at: when,
      nested: { seen_at: when },
      broken_at: new Date('not a date'),
    });

    expect(result.success).toBe(true);
    const stored = storedProperties(result.data!.id);
    expect(stored.granted_at).toBe('2026-03-01T10:00:00.000Z');
    expect(stored.nested).toEqual({ seen_at: '2026-03-01T10:00:00.000Z' });
    expect(stored).not.toHaveProperty('broken_at');
  });

  it('a stored DMA consent expires (#801)', async () => {
    const store = entityService as unknown as Parameters<
      typeof createDmaConsentEntity
    >[0];
    const grantedAt = new Date('2026-01-01T00:00:00.000Z');
    await createDmaConsentEntity(store, { grantedScopes: ['r'], grantedAt });

    const consent = await getDmaConsent(store);
    const daysLater = (days: number): Date =>
      new Date(grantedAt.getTime() + days * 24 * HOUR_MS);

    expect(isDmaConsentExpired(consent!.expires_at, daysLater(1))).toBe(false);
    expect(isDmaConsentExpired(consent!.expires_at, daysLater(400))).toBe(true);
  });

  describe('sessions (#802)', () => {
    let userId: string;

    beforeEach(async () => {
      const user = await entityService.createEntity('User', {
        name: 'Test User',
        email: 'user@example.com',
      });
      expect(user.success).toBe(true);
      userId = user.data!.id;
    });

    const createSession = async (
      token: string,
      expiresAt: Date
    ): Promise<void> => {
      const result = await new UserSessionService(entityService).createSession({
        user_id: userId,
        session_token: token,
        expires_at: expiresAt,
      });
      expect(result.success).toBe(true);
    };

    // A fresh service has an empty cache, so every lookup reaches SQLite.
    const freshService = (): UserSessionService =>
      new UserSessionService(entityService);

    it('returns the session that owns the token, not the newest one', async () => {
      const later = new Date(Date.now() + HOUR_MS);
      await createSession('older', later);
      await createSession('newer', later);

      for (const token of ['older', 'newer']) {
        const result = await freshService().validateSession(token);
        expect(result.success).toBe(true);
        expect(result.data?.session.properties.session_token).toBe(token);
      }
    });

    it('rejects an unknown token', async () => {
      await createSession('real', new Date(Date.now() + HOUR_MS));

      const result = await freshService().validateSession('made-up');
      expect(result.success).toBe(false);
    });

    it('rejects an expired session read back from the database', async () => {
      await createSession('stale', new Date(Date.now() - HOUR_MS));

      const result = await freshService().validateSession('stale');
      expect(result.success).toBe(false);
    });

    it('deletes only the session that owns the token', async () => {
      const later = new Date(Date.now() + HOUR_MS);
      await createSession('older', later);
      await createSession('newer', later);

      await freshService().deleteSession('older');

      expect((await freshService().validateSession('older')).success).toBe(
        false
      );
      expect((await freshService().validateSession('newer')).success).toBe(
        true
      );
    });
  });
});
