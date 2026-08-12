// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * computeDmaLifecycleState — Story 59.4 (Task 5.1).
 *
 * Pure function table test pinning the priority order: consent_revoked >
 * consent_expired > disconnected > paused > consent_expiring > connected.
 * `error` is never produced by this function (reserved for callers that
 * detect a genuinely unrepresentable state).
 */
import { describe, it, expect } from 'vitest';
import {
  computeDmaLifecycleState,
  type DmaLifecycleStateInput,
} from '../../../../../src/plugins/linkedin/dma/dmaLifecycleState';

function input(
  overrides: Partial<DmaLifecycleStateInput> = {}
): DmaLifecycleStateInput {
  return {
    status: 'connected',
    consentExpiringSoon: false,
    autoSyncEnabled: true,
    ...overrides,
  };
}

describe('computeDmaLifecycleState', () => {
  it('returns consent_revoked when status is consent_revoked, regardless of other flags', () => {
    expect(
      computeDmaLifecycleState(
        input({
          status: 'consent_revoked',
          consentExpiringSoon: true,
          autoSyncEnabled: false,
        })
      )
    ).toBe('consent_revoked');
  });

  it('returns consent_expired when status is expired, regardless of other flags', () => {
    expect(
      computeDmaLifecycleState(
        input({
          status: 'expired',
          consentExpiringSoon: true,
          autoSyncEnabled: false,
        })
      )
    ).toBe('consent_expired');
  });

  it('returns disconnected when status is disconnected, regardless of other flags', () => {
    expect(
      computeDmaLifecycleState(
        input({
          status: 'disconnected',
          consentExpiringSoon: true,
          autoSyncEnabled: false,
        })
      )
    ).toBe('disconnected');
  });

  it('returns paused when connected but auto-sync is disabled (takes priority over expiring)', () => {
    expect(
      computeDmaLifecycleState(
        input({
          status: 'connected',
          autoSyncEnabled: false,
          consentExpiringSoon: true,
        })
      )
    ).toBe('paused');
  });

  it('returns consent_expiring when connected, auto-sync enabled, and expiring soon', () => {
    expect(
      computeDmaLifecycleState(
        input({
          status: 'connected',
          autoSyncEnabled: true,
          consentExpiringSoon: true,
        })
      )
    ).toBe('consent_expiring');
  });

  it('returns connected when connected, auto-sync enabled, and not expiring', () => {
    expect(
      computeDmaLifecycleState(
        input({
          status: 'connected',
          autoSyncEnabled: true,
          consentExpiringSoon: false,
        })
      )
    ).toBe('connected');
  });

  it('maps every input combination to its exact expected state (full 16-row truth table, error never among them)', () => {
    // [status, consentExpiringSoon, autoSyncEnabled] -> expected state.
    const table: Array<
      [
        DmaLifecycleStateInput['status'],
        boolean,
        boolean,
        ReturnType<typeof computeDmaLifecycleState>,
      ]
    > = [
      ['consent_revoked', false, false, 'consent_revoked'],
      ['consent_revoked', false, true, 'consent_revoked'],
      ['consent_revoked', true, false, 'consent_revoked'],
      ['consent_revoked', true, true, 'consent_revoked'],
      ['expired', false, false, 'consent_expired'],
      ['expired', false, true, 'consent_expired'],
      ['expired', true, false, 'consent_expired'],
      ['expired', true, true, 'consent_expired'],
      ['disconnected', false, false, 'disconnected'],
      ['disconnected', false, true, 'disconnected'],
      ['disconnected', true, false, 'disconnected'],
      ['disconnected', true, true, 'disconnected'],
      ['connected', false, false, 'paused'],
      ['connected', true, false, 'paused'],
      ['connected', true, true, 'consent_expiring'],
      ['connected', false, true, 'connected'],
    ];
    expect(table).toHaveLength(16);

    for (const [status, consentExpiringSoon, autoSyncEnabled, expected] of table) {
      expect(
        computeDmaLifecycleState({ status, consentExpiringSoon, autoSyncEnabled })
      ).toBe(expected);
    }
  });

  describe('region_blocked (HTTP 403)', () => {
    it('returns region_blocked when connected and the 403 marker is set', () => {
      expect(
        computeDmaLifecycleState(
          input({ status: 'connected', regionBlocked: true })
        )
      ).toBe('region_blocked');
    });

    it('takes priority over paused and consent_expiring', () => {
      expect(
        computeDmaLifecycleState(
          input({
            status: 'connected',
            regionBlocked: true,
            autoSyncEnabled: false,
            consentExpiringSoon: true,
          })
        )
      ).toBe('region_blocked');
    });

    it('NEVER collapses into consent_revoked — a 403 is not a revocation', () => {
      const state = computeDmaLifecycleState(
        input({ status: 'connected', regionBlocked: true })
      );
      expect(state).not.toBe('consent_revoked');
      expect(state).not.toBe('error');
    });

    it('yields to consent_revoked / consent_expired / disconnected, which explain themselves', () => {
      expect(
        computeDmaLifecycleState(
          input({ status: 'consent_revoked', regionBlocked: true })
        )
      ).toBe('consent_revoked');
      expect(
        computeDmaLifecycleState(
          input({ status: 'expired', regionBlocked: true })
        )
      ).toBe('consent_expired');
      expect(
        computeDmaLifecycleState(
          input({ status: 'disconnected', regionBlocked: true })
        )
      ).toBe('disconnected');
    });

    it('is inert when the marker is absent or explicitly false (behavior of every pre-existing caller)', () => {
      expect(
        computeDmaLifecycleState(
          input({ status: 'connected', regionBlocked: false })
        )
      ).toBe('connected');
      expect(computeDmaLifecycleState(input({ status: 'connected' }))).toBe(
        'connected'
      );
    });
  });

  it('never produces error', () => {
    const statuses: DmaLifecycleStateInput['status'][] = [
      'disconnected',
      'connected',
      'expired',
      'consent_revoked',
    ];
    for (const status of statuses) {
      for (const consentExpiringSoon of [true, false]) {
        for (const autoSyncEnabled of [true, false]) {
          for (const regionBlocked of [true, false]) {
            expect(
              computeDmaLifecycleState({
                status,
                consentExpiringSoon,
                autoSyncEnabled,
                regionBlocked,
              })
            ).not.toBe('error');
          }
        }
      }
    }
  });
});
