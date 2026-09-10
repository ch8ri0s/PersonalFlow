// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsent — Story 62.5 AC1: snake_case IPC through the real privacyClient.
 *
 * Must NOT mock privacyClient: the camelCase transform is part of the system
 * under test. Mocking it would reintroduce the blind spot that hid the
 * double-transform defect.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useConsent } from '../../../src/renderer/src/hooks/useConsent';

const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as any).kg = { invoke: mockInvoke };
  (window as any).kg = { invoke: mockInvoke };
});

describe('useConsent', () => {
  it('maps snake_case IPC getConsents through privacyClient to camelCase', async () => {
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:privacy:getConsents') {
        return {
          success: true,
          data: [
            {
              integration_type: 'gmail',
              granted: false,
              scopes: [],
              granted_at: '2025-01-01T00:00:00Z',
              revoked_at: '2026-01-01T00:00:00Z',
              source: 'user_granted',
            },
          ],
        };
      }
      throw new Error(`unexpected channel ${channel}`);
    });

    const { result } = renderHook(() => useConsent());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.consents[0].integrationType).toBe('gmail');
    expect(result.current.consents[0].revokedAt).toBe('2026-01-01T00:00:00Z');
    expect(result.current.consents[0].grantedAt).toBe('2025-01-01T00:00:00Z');
    expect(result.current.consents[0].granted).toBe(false);
  });
});
