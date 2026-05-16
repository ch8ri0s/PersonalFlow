/**
 * UserSessionService — focused unit tests on the in-memory session cache.
 *
 * The Phase B extraction made the previously-private `activeSessions` Map
 * directly testable. The headline invariant is cache-first lookup: the
 * second `validateSession` for the same token must skip the DB
 * `queryEntities` round-trip; `deleteSession` evicts so subsequent calls
 * miss again.
 *
 * Note on dormant code: per UserService.ts's ARCHITECTURAL POLICY comment,
 * none of the session/auth surface is currently exposed to the user. These
 * tests pin behavior in case the surface is reactivated; without them the
 * cache invariant has no test coverage at all.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UserSessionService } from '../../../../src/services/kg/UserSessionService';
import type { SessionEntity } from '../../../../src/services/kg/UserService.types';

interface Harness {
  service: UserSessionService;
  entityService: {
    createEntity: ReturnType<typeof vi.fn>;
    getEntity: ReturnType<typeof vi.fn>;
    updateEntity: ReturnType<typeof vi.fn>;
    queryEntities: ReturnType<typeof vi.fn>;
    deleteEntity: ReturnType<typeof vi.fn>;
  };
}

function makeSessionEntity(
  overrides: Partial<SessionEntity['properties']> = {}
): SessionEntity {
  return {
    id: 'sess-1',
    type: 'Session',
    name: 'Session for user u1',
    properties: {
      user_id: 'u1',
      session_token: 'tok-1',
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      is_active: true,
      ...overrides,
    },
  } as unknown as SessionEntity;
}

function buildHarness(): Harness {
  const entityService = {
    createEntity: vi.fn(),
    getEntity: vi.fn(),
    updateEntity: vi.fn().mockResolvedValue({ data: { id: 'sess-1' } }),
    queryEntities: vi.fn(),
    deleteEntity: vi.fn().mockResolvedValue({ data: undefined }),
  };
  return {
    service: new UserSessionService(entityService),
    entityService,
  };
}

describe('UserSessionService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ─────────────────────────────────────────────────────────────────────
  // constructor
  // ─────────────────────────────────────────────────────────────────────
  describe('constructor', () => {
    it('throws when entityService is missing', () => {
      expect(() => new UserSessionService(null)).toThrow(
        /EntityService is required/
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // createSession
  // ─────────────────────────────────────────────────────────────────────
  describe('createSession', () => {
    it('generates a base64url token when none provided and stores the session in cache', async () => {
      const { service, entityService } = buildHarness();
      const created = makeSessionEntity({ session_token: 'generated-tok' });
      entityService.createEntity.mockResolvedValue({ data: created });

      const result = await service.createSession({ user_id: 'u1' });

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('sess-1');
      // Generated token is base64url; format pinned via the Session entity
      // build helper. We assert the token was passed to createEntity by
      // checking the `data` argument shape.
      const arg = entityService.createEntity.mock.calls[0][0];
      expect(arg.type).toBe('Session');
      expect(arg.data.session_token).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(arg.data.session_token.length).toBeGreaterThanOrEqual(43);
    });

    it('uses the caller-provided session_token when present', async () => {
      const { service, entityService } = buildHarness();
      entityService.createEntity.mockResolvedValue({
        data: makeSessionEntity({ session_token: 'caller-tok' }),
      });

      await service.createSession({
        user_id: 'u1',
        session_token: 'caller-tok',
      });

      const arg = entityService.createEntity.mock.calls[0][0];
      expect(arg.data.session_token).toBe('caller-tok');
    });

    it('returns a failed ServiceResult when entityService produces no data', async () => {
      const { service, entityService } = buildHarness();
      entityService.createEntity.mockResolvedValue({ data: null });

      const result = await service.createSession({ user_id: 'u1' });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Failed to create session entity/);
    });

    it('caches the created session under its token (next validate hits cache)', async () => {
      const { service, entityService } = buildHarness();
      const created = makeSessionEntity({ session_token: 'cached-tok' });
      entityService.createEntity.mockResolvedValue({ data: created });
      // No queryEntities response set — if validateSession hits the DB,
      // searchResult.data will be undefined and the test will throw
      // 'Invalid session token'. Cache hit means we never get there.
      entityService.queryEntities.mockResolvedValue({ data: undefined });
      entityService.getEntity.mockResolvedValue({
        data: { id: 'u1', properties: {} },
      });

      await service.createSession({
        user_id: 'u1',
        session_token: 'cached-tok',
      });
      const validate = await service.validateSession('cached-tok');

      expect(validate.success).toBe(true);
      // Cache hit — DB was never queried
      expect(entityService.queryEntities).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // validateSession — cache-first invariant + expiry semantics
  // ─────────────────────────────────────────────────────────────────────
  describe('validateSession', () => {
    it('throws when the token is unknown to both cache and DB', async () => {
      const { service, entityService } = buildHarness();
      entityService.queryEntities.mockResolvedValue({
        data: { entities: [] },
      });

      const result = await service.validateSession('unknown-tok');

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Invalid session token/);
    });

    it('on cache miss, populates the cache so the next call skips queryEntities', async () => {
      const { service, entityService } = buildHarness();
      const fromDb = makeSessionEntity({ session_token: 'db-tok' });
      entityService.queryEntities.mockResolvedValueOnce({
        data: { entities: [fromDb] },
      });
      entityService.getEntity.mockResolvedValue({
        data: { id: 'u1', properties: {} },
      });

      const r1 = await service.validateSession('db-tok');
      const r2 = await service.validateSession('db-tok');

      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      // queryEntities called exactly once across two validate calls
      expect(entityService.queryEntities).toHaveBeenCalledTimes(1);
    });

    it('deletes an expired session and surfaces "Session expired"', async () => {
      const { service, entityService } = buildHarness();
      const expired = makeSessionEntity({
        session_token: 'old-tok',
        expires_at: new Date(Date.now() - 60 * 1000),
      });
      entityService.queryEntities.mockResolvedValueOnce({
        data: { entities: [expired] },
      });
      // The deleteSession call inside validate will issue another
      // queryEntities → return empty so the delete pathway short-circuits.
      entityService.queryEntities.mockResolvedValueOnce({
        data: { entities: [] },
      });

      const result = await service.validateSession('old-tok');

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Session expired/);
    });

    it('rejects an inactive session without deleting it', async () => {
      const { service, entityService } = buildHarness();
      const inactive = makeSessionEntity({
        session_token: 'inactive-tok',
        is_active: false,
      });
      entityService.queryEntities.mockResolvedValueOnce({
        data: { entities: [inactive] },
      });

      const result = await service.validateSession('inactive-tok');

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Session is inactive/);
      // The "inactive" branch is non-destructive — no delete attempt
      expect(entityService.deleteEntity).not.toHaveBeenCalled();
    });

    it('rejects when the session entity references a missing user', async () => {
      const { service, entityService } = buildHarness();
      const session = makeSessionEntity({ session_token: 'orphan-tok' });
      entityService.queryEntities.mockResolvedValueOnce({
        data: { entities: [session] },
      });
      entityService.getEntity.mockResolvedValue({ data: null });

      const result = await service.validateSession('orphan-tok');

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/User not found/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // deleteSession — cache eviction
  // ─────────────────────────────────────────────────────────────────────
  describe('deleteSession', () => {
    it('evicts the cache so subsequent validate() falls through to the DB', async () => {
      const { service, entityService } = buildHarness();
      const created = makeSessionEntity({ session_token: 'evict-tok' });
      entityService.createEntity.mockResolvedValue({ data: created });
      // First validate: cache hit (after createSession)
      entityService.getEntity.mockResolvedValue({
        data: { id: 'u1', properties: {} },
      });
      // After delete: subsequent validate must hit the DB. If the cache
      // weren't evicted, queryEntities wouldn't be called at all and this
      // test wouldn't catch the bug.
      entityService.queryEntities.mockResolvedValue({
        data: { entities: [] },
      });

      await service.createSession({
        user_id: 'u1',
        session_token: 'evict-tok',
      });
      // Cache hit
      await service.validateSession('evict-tok');
      expect(entityService.queryEntities).toHaveBeenCalledTimes(0);

      await service.deleteSession('evict-tok');
      const after = await service.validateSession('evict-tok');

      // Cache was evicted — the validate call had to consult the DB
      expect(entityService.queryEntities).toHaveBeenCalledTimes(2); // delete + validate
      expect(after.success).toBe(false); // DB returned no rows
    });

    it('is a no-op against the DB when the entity is already absent', async () => {
      const { service, entityService } = buildHarness();
      entityService.queryEntities.mockResolvedValue({
        data: { entities: [] },
      });

      const result = await service.deleteSession('absent-tok');

      expect(result.success).toBe(true);
      expect(entityService.deleteEntity).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // getUserSessions — filters expired records
  // ─────────────────────────────────────────────────────────────────────
  describe('getUserSessions', () => {
    it('returns active sessions and filters out the ones whose expires_at is past', async () => {
      const { service, entityService } = buildHarness();
      const live = makeSessionEntity({
        session_token: 'live',
        expires_at: new Date(Date.now() + 60 * 1000),
      });
      const expired = makeSessionEntity({
        session_token: 'expired',
        expires_at: new Date(Date.now() - 60 * 1000),
      });
      entityService.queryEntities.mockResolvedValue({
        data: { entities: [live, expired] },
      });

      const result = await service.getUserSessions('u1');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0].properties.session_token).toBe('live');
    });

    it('returns an empty array when no sessions exist for the user', async () => {
      const { service, entityService } = buildHarness();
      entityService.queryEntities.mockResolvedValue({
        data: { entities: [] },
      });

      const result = await service.getUserSessions('u-empty');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // revokeAllUserSessions
  // ─────────────────────────────────────────────────────────────────────
  describe('revokeAllUserSessions', () => {
    it('issues deleteSession for every active session of the user', async () => {
      const { service, entityService } = buildHarness();
      const sessions = [
        makeSessionEntity({ id: 's1', session_token: 'tok-A' }),
        makeSessionEntity({ id: 's2', session_token: 'tok-B' }),
      ];
      // First queryEntities → list-active for getUserSessions.
      // Subsequent queryEntities calls → per-token lookups inside
      // deleteSession (we feed empty arrays so the branch short-circuits).
      entityService.queryEntities
        .mockResolvedValueOnce({ data: { entities: sessions } })
        .mockResolvedValue({ data: { entities: [] } });

      const result = await service.revokeAllUserSessions('u1');

      expect(result.success).toBe(true);
      // 1 list call + 2 per-token lookup calls = 3 queryEntities
      expect(entityService.queryEntities).toHaveBeenCalledTimes(3);
    });
  });
});
