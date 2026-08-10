// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the extracted Apple consent gate + sync-health helpers.
 *
 * The gate's END-TO-END enforcement (revoke → write-back queue refuses,
 * re-grant → resumes) is pinned by
 * tests/integration/plugins/consent-revoke-gate.test.ts against real
 * services. These tests pin the POLICY itself, which is the part that must
 * not drift: "absent consent is not a revocation" protects every
 * pre-Story-6-4 install from having its sync silently bricked.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  isConsentRevoked,
  isPrivacyConsentRevoked,
} from '../../../../../src/plugins/apple-contacts/services/appleConsentGate';
import { getAppleSyncHealth } from '../../../../../src/plugins/apple-contacts/services/appleSyncHealth';

describe('isConsentRevoked (policy)', () => {
  it('is TRUE only for an explicit, stamped revocation', () => {
    expect(
      isConsentRevoked({ granted: false, revoked_at: '2026-08-10T00:00:00Z' })
    ).toBe(true);
  });

  it('is FALSE when consent is granted', () => {
    expect(isConsentRevoked({ granted: true, revoked_at: null })).toBe(false);
  });

  it('is FALSE when the consent record is absent (legacy install, never granted)', () => {
    // The gate enforces REVOCATION. Treating "no record" as revoked would
    // brick sync for every install predating Story 6-4.
    expect(isConsentRevoked(undefined)).toBe(false);
    expect(isConsentRevoked(null)).toBe(false);
  });

  it('is FALSE for granted:false without a revoked_at stamp (incomplete record)', () => {
    expect(isConsentRevoked({ granted: false, revoked_at: null })).toBe(false);
    expect(isConsentRevoked({ granted: false })).toBe(false);
  });
});

describe('isPrivacyConsentRevoked (reader)', () => {
  it('reads mac_contacts consent at call time and applies the policy', async () => {
    const getConsent = vi.fn().mockResolvedValue({
      success: true,
      data: { granted: false, revoked_at: '2026-08-10T00:00:00Z' },
    });
    await expect(isPrivacyConsentRevoked({ getConsent })).resolves.toBe(true);
    expect(getConsent).toHaveBeenCalledWith('mac_contacts');
  });

  it('does NOT treat an unreadable consent store as a revocation', async () => {
    const getConsent = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'db down' });
    await expect(isPrivacyConsentRevoked({ getConsent })).resolves.toBe(false);
  });

  it('re-reads on every call (never caches a prior verdict)', async () => {
    const getConsent = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: { granted: true } })
      .mockResolvedValueOnce({
        success: true,
        data: { granted: false, revoked_at: '2026-08-10T00:00:00Z' },
      });
    const port = { getConsent };
    await expect(isPrivacyConsentRevoked(port)).resolves.toBe(false);
    // Revocation between calls must take effect immediately.
    await expect(isPrivacyConsentRevoked(port)).resolves.toBe(true);
    expect(getConsent).toHaveBeenCalledTimes(2);
  });
});

describe('getAppleSyncHealth', () => {
  const deps = (over: Partial<Parameters<typeof getAppleSyncHealth>[0]> = {}) =>
    ({
      loadToken: vi.fn().mockResolvedValue('tok'),
      loadLastSyncCompletedAt: vi
        .fn()
        .mockResolvedValue('2026-08-09T12:00:00Z'),
      countOpenConflicts: vi.fn().mockReturnValue(2),
      countQuarantined: vi.fn().mockReturnValue(1),
      ...over,
    }) as Parameters<typeof getAppleSyncHealth>[0];

  it('reports present token state with conflict and quarantine counts', async () => {
    const res = await getAppleSyncHealth(deps());
    expect(res).toEqual({
      success: true,
      data: {
        last_sync: '2026-08-09T12:00:00Z',
        token_state: 'present',
        pending_conflicts: 2,
        quarantined_count: 1,
      },
    });
  });

  it("reports 'resync-pending' when no token is stored", async () => {
    const res = await getAppleSyncHealth(
      deps({ loadToken: vi.fn().mockResolvedValue(null) })
    );
    expect(res.success).toBe(true);
    expect(res.data?.token_state).toBe('resync-pending');
  });

  it('returns a failed ServiceResult (never throws) when a reader blows up', async () => {
    const res = await getAppleSyncHealth(
      deps({
        loadToken: vi.fn().mockRejectedValue(new Error('token store gone')),
      })
    );
    expect(res.success).toBe(false);
    expect(res.error).toBe('token store gone');
  });
});
