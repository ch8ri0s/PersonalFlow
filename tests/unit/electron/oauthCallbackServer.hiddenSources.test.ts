// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Story 89.1 — the shared OAuth callback server serves only hidden sources
 * (LinkedIn extension routes, legacy Google callback), so AD-31 keeps it off
 * while all of them are hidden.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  app: { getPath: vi.fn(() => '/tmp'), getVersion: vi.fn(() => '1.0.0') },
}));

vi.mock('../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

import {
  resetHiddenSources,
  setHiddenSources,
} from '../../helpers/hiddenSourcesMock';
import {
  OAUTH_CALLBACK_SERVER_SOURCES,
  getOAuthCallbackPort,
  startOAuthCallbackServerForVisibleSources,
  stopOAuthCallbackServer,
} from '../../../src/electron/oauthCallbackServer';

const windowMock = {
  isDestroyed: () => false,
  webContents: { send: vi.fn(), getURL: () => '' },
} as unknown as import('electron').BrowserWindow;

describe('startOAuthCallbackServerForVisibleSources (AD-31)', () => {
  afterEach(() => {
    stopOAuthCallbackServer();
    resetHiddenSources();
    vi.unstubAllEnvs();
  });

  it('serves only hidden sources: LinkedIn extension and the Google callback', () => {
    expect(OAUTH_CALLBACK_SERVER_SOURCES).toEqual([
      'gmail',
      'calendar',
      'linkedin',
    ]);
  });

  it('does not start the server while every source it serves is hidden', async () => {
    resetHiddenSources();
    await expect(
      startOAuthCallbackServerForVisibleSources(windowMock)
    ).resolves.toBeNull();
    expect(getOAuthCallbackPort()).toBe(0);
  });

  it('starts the server when a source it serves is visible', async () => {
    vi.stubEnv('OAUTH_CALLBACK_PORT', '0');
    setHiddenSources(['gmail', 'calendar', 'outlook']);
    const port = await startOAuthCallbackServerForVisibleSources(windowMock);
    expect(port).toBeGreaterThan(0);
    expect(getOAuthCallbackPort()).toBe(port);
  });
});
