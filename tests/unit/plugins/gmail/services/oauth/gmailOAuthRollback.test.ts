// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { rollbackStoredTokens } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthRollback';
import type { OAuthTokens } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthTypes';

const tokens: OAuthTokens = {
  access_token: 'at-old',
  refresh_token: 'rt-old',
  expires_at: new Date().toISOString(),
  scope: 'https://www.googleapis.com/auth/gmail.metadata',
};

describe('rollbackStoredTokens', () => {
  it('restores the previous grant when one was snapshotted', async () => {
    const tokenStore = {
      store: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn(),
    };

    await rollbackStoredTokens(tokenStore as never, 'int-1', tokens);

    expect(tokenStore.store).toHaveBeenCalledWith('int-1', tokens);
    expect(tokenStore.delete).not.toHaveBeenCalled();
  });

  it('deletes the half-written grant when there was no previous blob', async () => {
    const tokenStore = {
      store: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    await rollbackStoredTokens(tokenStore as never, 'int-1', null);

    expect(tokenStore.delete).toHaveBeenCalledWith('int-1');
    expect(tokenStore.store).not.toHaveBeenCalled();
  });

  it('swallows a keychain failure so the callback can still return', async () => {
    const tokenStore = {
      store: vi.fn().mockRejectedValue(new Error('locked')),
      delete: vi.fn(),
    };

    await expect(
      rollbackStoredTokens(tokenStore as never, 'int-1', tokens)
    ).resolves.toBeUndefined();
  });
});
