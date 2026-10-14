// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * OAuthCallback (Story 86.7): every exit — success and each error path —
 * lands on Settings through `navigateClassic('/settings')`, so a stored Graph
 * mode never shows the graph over the Settings route. The callback page
 * itself renders outside the shell (pinned in `AppRoutes.classicRouter`).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

const { mockCompleteOAuth } = vi.hoisted(() => ({
  mockCompleteOAuth: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  gmailClient: { completeOAuth: mockCompleteOAuth },
}));

import { OAuthCallback } from '../../../src/renderer/src/pages/OAuthCallback';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';
import { spyOnNavigateClassic } from '../renderer/components/helpers/shellStore';

const renderCallbackAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/oauth/callback${search}`]}>
      <OAuthCallback />
    </MemoryRouter>
  );

/** Lets the callback's async exchange settle, then runs `ms` of timers. */
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe('OAuthCallback exits through navigateClassic (Story 86.7)', () => {
  let navigateClassicSpy: ReturnType<typeof spyOnNavigateClassic>;

  beforeEach(() => {
    vi.useFakeTimers();
    mockCompleteOAuth.mockReset();
    useUIStore.setState({ viewMode: 'graph' });
    navigateClassicSpy = spyOnNavigateClassic();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('on success, completes the exchange and goes to Settings after 2 s', async () => {
    mockCompleteOAuth.mockResolvedValue({ success: true });
    renderCallbackAt('?code=abc&state=xyz');

    await advance(0);
    expect(mockCompleteOAuth).toHaveBeenCalledWith({
      code: 'abc',
      state: 'xyz',
    });
    expect(
      screen.getByTestId('page-oauth-callback-success')
    ).toBeInTheDocument();
    expect(navigateClassicSpy).not.toHaveBeenCalled();

    await advance(2000);
    expect(navigateClassicSpy).toHaveBeenCalledTimes(1);
    expect(navigateClassicSpy).toHaveBeenCalledWith('/settings');
  });

  it('on a provider error, goes to Settings after 3 s without an exchange', async () => {
    renderCallbackAt('?error=access_denied');

    await advance(0);
    expect(screen.getByTestId('page-oauth-callback-error')).toHaveTextContent(
      'Authentication failed: access_denied'
    );
    expect(mockCompleteOAuth).not.toHaveBeenCalled();

    await advance(2999);
    expect(navigateClassicSpy).not.toHaveBeenCalled();
    await advance(1);
    expect(navigateClassicSpy).toHaveBeenCalledWith('/settings');
  });

  it('with missing parameters, goes to Settings after 3 s', async () => {
    renderCallbackAt('?code=abc');

    await advance(3000);
    expect(screen.getByTestId('page-oauth-callback-error')).toHaveTextContent(
      'Invalid OAuth callback - missing parameters'
    );
    expect(navigateClassicSpy).toHaveBeenCalledWith('/settings');
  });

  it('when the exchange fails, goes to Settings after 3 s', async () => {
    mockCompleteOAuth.mockResolvedValue({
      success: false,
      error: 'invalid_grant',
    });
    renderCallbackAt('?code=abc&state=xyz');

    await advance(3000);
    expect(screen.getByTestId('page-oauth-callback-error')).toHaveTextContent(
      'invalid_grant'
    );
    expect(navigateClassicSpy).toHaveBeenCalledWith('/settings');
  });

  it('when the exchange throws, goes to Settings after 3 s', async () => {
    mockCompleteOAuth.mockRejectedValue(new Error('IPC down'));
    renderCallbackAt('?code=abc&state=xyz');

    await advance(3000);
    expect(screen.getByTestId('page-oauth-callback-error')).toHaveTextContent(
      'An unexpected error occurred'
    );
    expect(navigateClassicSpy).toHaveBeenCalledTimes(1);
    expect(navigateClassicSpy).toHaveBeenCalledWith('/settings');
  });
});
