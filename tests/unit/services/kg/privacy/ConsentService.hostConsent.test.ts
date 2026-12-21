// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: ConsentService's Assistant Host methods. One Consent per host,
 * keyed on `(agent_host, host_id)`; audited `consent_change` with
 * `integration: 'agent_host'` and `host_id` in the metadata; the generic
 * methods refuse `agent_host`; `getAllConsents` never lists it.
 *
 * The fake store filters on every key, so it cannot see the EntityQueryBuilder
 * allowlist: `tests/integration/privacy/agent-host-consent-lookup.test.ts`
 * pins the no-widening lookup on real SQLite.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import {
  createFakeEntityStore,
  type FakeEntityStore,
} from '../../../../helpers/fakeEntityStore';

describe('ConsentService host consent (Story 71.3)', () => {
  let store: FakeEntityStore;
  let audit: { logEvent: ReturnType<typeof vi.fn> };
  let tx: Record<string, ReturnType<typeof vi.fn>>;
  let service: ConsentService;

  beforeEach(() => {
    store = createFakeEntityStore();
    audit = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
    tx = { beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn() };
    service = new ConsentService(
      { isConnected: () => true, ...tx } as any,
      store.entityService as any,
      audit as any
    );
  });

  const consents = () => store.entities.filter((e) => e.type === 'Consent');

  it('grantHostConsent creates one Consent per host, keyed on host_id, and audits it', async () => {
    const result = await service.grantHostConsent('claude-code');
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      integration_type: 'agent_host',
      host_id: 'claude-code',
      granted: true,
      revoked_at: null,
    });
    expect(consents()).toHaveLength(1);
    expect(consents()[0].properties).toMatchObject({
      integration_type: 'agent_host',
      host_id: 'claude-code',
      granted: true,
    });
    const [eventType, , meta] = audit.logEvent.mock.calls[0];
    expect(eventType).toBe('consent_change');
    expect(meta.integration).toBe('agent_host');
    expect(JSON.parse(meta.metadata_json)).toEqual({
      action: 'grant',
      scopes: ['agent_tools'],
      host_id: 'claude-code',
    });
  });

  it('two hosts get two Consents; re-granting one updates it in place', async () => {
    await service.grantHostConsent('claude-code');
    await service.grantHostConsent('cursor');
    await service.grantHostConsent('claude-code');
    expect(
      consents()
        .map((c) => c.properties.host_id)
        .sort()
    ).toEqual(['claude-code', 'cursor']);
  });

  it('runs prepare inside the same transaction, before the Consent write', async () => {
    const order: string[] = [];
    store.entityService.createEntity.mockImplementationOnce(async () => {
      order.push('consent');
      return { success: true, data: { id: 'c1' } };
    });
    await service.grantHostConsent('goose', {
      prepare: () => {
        order.push('prepare');
        expect(tx.beginTransaction).toHaveBeenCalledTimes(1);
      },
    });
    expect(order).toEqual(['prepare', 'consent']);
    expect(tx.commit).toHaveBeenCalledTimes(1);
  });

  it('a failed audit rolls the grant back and reports failure', async () => {
    audit.logEvent.mockResolvedValueOnce({ success: false, error: 'disk' });
    const result = await service.grantHostConsent('cursor');
    expect(result.success).toBe(false);
    expect(tx.rollback).toHaveBeenCalledTimes(1);
    expect(tx.commit).not.toHaveBeenCalled();
  });

  it('without an audit service (headless) a host write fails', async () => {
    const headless = new ConsentService(
      { isConnected: () => true, ...tx } as any,
      store.entityService as any
    );
    expect((await headless.grantHostConsent('cursor')).success).toBe(false);
  });

  it('revokeHostConsent stamps revoked_at on that host only, audited', async () => {
    await service.grantHostConsent('claude-code');
    await service.grantHostConsent('cursor');
    const revoked = await service.revokeHostConsent('cursor');
    expect(revoked.data).toMatchObject({ granted: false, host_id: 'cursor' });
    expect(revoked.data?.revoked_at).toEqual(expect.any(String));

    const cursor = await service.getHostConsent('cursor');
    expect(cursor.data?.revoked_at).toEqual(expect.any(String));
    const claude = await service.getHostConsent('claude-code');
    expect(claude.data).toMatchObject({ granted: true, revoked_at: null });
    const last = audit.logEvent.mock.calls.at(-1)!;
    expect(JSON.parse(last[2].metadata_json)).toMatchObject({
      action: 'revoke',
      host_id: 'cursor',
    });
  });

  it('revoking a never-granted host records a revoked Consent, audited (Story 71.4: Ignore = revoke)', async () => {
    const result = await service.revokeHostConsent('hermes');
    expect(result.data).toMatchObject({
      host_id: 'hermes',
      granted: false,
      granted_at: null,
      revoked_at: expect.any(String),
    });
    const stored = await service.getHostConsent('hermes');
    expect(stored.data).toMatchObject({
      granted: false,
      revoked_at: expect.any(String),
    });
    expect(audit.logEvent).toHaveBeenCalledTimes(1);
    expect(JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json)).toEqual({
      action: 'revoke',
      scopes: [],
      host_id: 'hermes',
    });
    // Another host is untouched.
    expect(
      (await service.getHostConsent('cursor')).data?.revoked_at
    ).toBeNull();
  });

  it('getHostConsent: absent shape with no row; fails on an unreadable row or query', async () => {
    expect((await service.getHostConsent('cursor')).data).toMatchObject({
      host_id: 'cursor',
      granted: false,
      revoked_at: null,
    });
    store.entities.push({
      id: 'bad',
      type: 'Consent',
      properties: {
        integration_type: 'agent_host',
        host_id: 'cursor',
        granted: 'yes',
      },
    });
    expect((await service.getHostConsent('cursor')).success).toBe(false);
    store.entityService.queryEntities.mockResolvedValueOnce({
      success: false,
      error: 'no db',
    });
    expect((await service.getHostConsent('claude-code')).success).toBe(false);
  });

  it('refuses a host id outside the closed union', async () => {
    expect((await service.grantHostConsent('evil' as any)).success).toBe(false);
    expect((await service.getHostConsent('evil' as any)).success).toBe(false);
  });

  it('the generic methods refuse agent_host', async () => {
    expect((await service.grantConsent('agent_host')).success).toBe(false);
    expect((await service.revokeConsent('agent_host')).success).toBe(false);
    expect((await service.getConsent('agent_host')).success).toBe(false);
    expect((await service.recordDecline('agent_host')).success).toBe(false);
    expect((await service.getConsentHistory('agent_host')).success).toBe(false);
    expect((await service.hasConsent('agent_host')).data).toBe(false);
    expect(store.entityService.createEntity).not.toHaveBeenCalled();
    expect(audit.logEvent).not.toHaveBeenCalled();
  });

  it('getAllConsents never lists agent_host', async () => {
    await service.grantHostConsent('claude-code');
    const all = await service.getAllConsents();
    expect(all.success).toBe(true);
    expect(all.data?.map((c) => c.integration_type)).not.toContain(
      'agent_host'
    );
  });

  it('runHostGrantWrite runs the body in one transaction under the host lock', async () => {
    const result = await service.runHostGrantWrite('cursor', async () => {
      expect(tx.beginTransaction).toHaveBeenCalledTimes(1);
      return 42;
    });
    expect(result).toBe(42);
    expect(tx.commit).toHaveBeenCalledTimes(1);
    await expect(
      service.runHostGrantWrite('cursor', async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(tx.rollback).toHaveBeenCalledTimes(1);
  });
});
