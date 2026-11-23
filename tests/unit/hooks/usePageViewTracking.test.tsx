// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';

vi.mock('../../../src/renderer/src/utils/analytics', () => ({
  trackPage: vi.fn().mockResolvedValue(undefined),
}));

import { usePageViewTracking } from '../../../src/renderer/src/hooks/app/usePageViewTracking';
import { trackPage } from '../../../src/renderer/src/utils/analytics';

function renderTracker(initialPath: string) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
  );
  return renderHook(
    () => {
      usePageViewTracking();
      return useNavigate();
    },
    { wrapper }
  );
}

describe('usePageViewTracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('tracks the router pathname on mount', () => {
    renderTracker('/contacts');

    expect(trackPage).toHaveBeenCalledTimes(1);
    expect(trackPage).toHaveBeenCalledWith('/contacts');
  });

  it('tracks one page view per route change', () => {
    const { result } = renderTracker('/dashboard');

    act(() => result.current('/contacts/abc'));
    act(() => result.current('/settings'));

    expect(vi.mocked(trackPage).mock.calls.map((c) => c[0])).toEqual([
      '/dashboard',
      '/contacts/abc',
      '/settings',
    ]);
  });

  it('does not re-track when only the query string changes', () => {
    const { result, rerender } = renderTracker('/recheck-queue');

    act(() => result.current('/recheck-queue?tab=other'));
    rerender();

    expect(trackPage).toHaveBeenCalledTimes(1);
  });
});
