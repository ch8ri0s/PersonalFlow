// SPDX-License-Identifier: EUPL-1.2
/**
 * useLinkedInEnrich — unit tests (P3c).
 * State machine: idle → loading → success | error, + reset.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock(
  '../../../src/renderer/src/ipc/operations/linkedinTabOperations',
  () => ({ enrichLinkedInProfile: vi.fn() })
);
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { enrichLinkedInProfile } from '../../../src/renderer/src/ipc/operations/linkedinTabOperations';
import { useLinkedInEnrich } from '../../../src/renderer/src/components/ContactDetail/tabs/useLinkedInEnrich';

const mockEnrich = vi.mocked(enrichLinkedInProfile);

const PROFILE = {
  first_name: 'Grace',
  headline: 'Computer Scientist',
  experiences: [
    { company: 'US Navy', title: 'Rear Admiral', is_current: true },
  ],
  education: [],
  skills: ['COBOL'],
  emails: [],
  phones: [],
};

describe('useLinkedInEnrich', () => {
  beforeEach(() => mockEnrich.mockReset());

  it('starts idle', () => {
    const { result } = renderHook(() => useLinkedInEnrich('c-1'));
    expect(result.current.state).toBe('idle');
    expect(result.current.profile).toBeNull();
  });

  it('transitions to success and exposes profile + provider', async () => {
    mockEnrich.mockResolvedValue({
      success: true,
      data: { profile: PROFILE, provider: 'ollama' },
    });
    const { result } = renderHook(() => useLinkedInEnrich('c-1'));
    await act(async () => {
      await result.current.enrich();
    });
    expect(result.current.state).toBe('success');
    expect(result.current.profile?.first_name).toBe('Grace');
    expect(result.current.provider).toBe('ollama');
    expect(mockEnrich).toHaveBeenCalledWith({ contactId: 'c-1' });
  });

  it('maps a failed ServiceResult to error + errorCode', async () => {
    mockEnrich.mockResolvedValue({
      success: false,
      error: 'LINKEDIN_TAB_SELECTOR_FAILURE',
    });
    const { result } = renderHook(() => useLinkedInEnrich('c-1'));
    await act(async () => {
      await result.current.enrich();
    });
    expect(result.current.state).toBe('error');
    expect(result.current.errorCode).toBe('LINKEDIN_TAB_SELECTOR_FAILURE');
    expect(result.current.profile).toBeNull();
  });

  it('passes a provider-unavailable error code through to the panel', async () => {
    // invokeKg always resolves a ServiceResult (it never throws), so the
    // realistic failure path is a success:false envelope — the code is
    // surfaced verbatim for the panel to map to an i18n message.
    mockEnrich.mockResolvedValue({
      success: false,
      error: 'LINKEDIN_TAB_SERVICE_UNAVAILABLE',
    });
    const { result } = renderHook(() => useLinkedInEnrich('c-1'));
    await act(async () => {
      await result.current.enrich();
    });
    expect(result.current.state).toBe('error');
    expect(result.current.errorCode).toBe('LINKEDIN_TAB_SERVICE_UNAVAILABLE');
  });

  it('reset() returns to idle and clears the profile', async () => {
    mockEnrich.mockResolvedValue({
      success: true,
      data: { profile: PROFILE, provider: 'ollama' },
    });
    const { result } = renderHook(() => useLinkedInEnrich('c-1'));
    await act(async () => {
      await result.current.enrich();
    });
    act(() => result.current.reset());
    expect(result.current.state).toBe('idle');
    expect(result.current.profile).toBeNull();
    expect(result.current.provider).toBeNull();
  });
});
