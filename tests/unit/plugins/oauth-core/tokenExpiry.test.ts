// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for oauth-core token-expiry math + response normalization.
 */
import { describe, it, expect } from 'vitest';
import {
  isAccessTokenExpiring,
  normalizeTokenResponse,
  TOKEN_EXPIRY_BUFFER_MS,
  DEFAULT_TOKEN_EXPIRY_SECONDS,
} from '../../../../src/plugins/oauth-core/tokenExpiry';

describe('isAccessTokenExpiring', () => {
  it('is false when there is no expiry stamp', () => {
    expect(isAccessTokenExpiring(undefined)).toBe(false);
  });

  it('is true for a token already past expiry', () => {
    expect(isAccessTokenExpiring(new Date(Date.now() - 1000))).toBe(true);
  });

  it('is true for a token inside the buffer window', () => {
    expect(
      isAccessTokenExpiring(
        new Date(Date.now() + TOKEN_EXPIRY_BUFFER_MS - 1000)
      )
    ).toBe(true);
  });

  it('is false for a token comfortably beyond the buffer', () => {
    expect(
      isAccessTokenExpiring(
        new Date(Date.now() + TOKEN_EXPIRY_BUFFER_MS + 60_000)
      )
    ).toBe(false);
  });

  it('accepts an ISO string as well as a Date', () => {
    expect(
      isAccessTokenExpiring(new Date(Date.now() - 1000).toISOString())
    ).toBe(true);
  });
});

describe('normalizeTokenResponse', () => {
  it('computes expires_at from expires_in', () => {
    const before = Date.now();
    const t = normalizeTokenResponse({ access_token: 'a', expires_in: 100 });
    const at = new Date(t.expires_at as Date).getTime();
    expect(at).toBeGreaterThanOrEqual(before + 100 * 1000);
  });

  it('defaults a missing expires_in to the standard TTL', () => {
    const t = normalizeTokenResponse({ access_token: 'a' });
    expect(t.expires_in).toBe(DEFAULT_TOKEN_EXPIRY_SECONDS);
  });

  it('defaults token_type to Bearer', () => {
    const t = normalizeTokenResponse({ access_token: 'a' });
    expect(t.token_type).toBe('Bearer');
  });

  it('uses the fallback refresh token when the response omits one', () => {
    const t = normalizeTokenResponse({ access_token: 'a' }, 'fallback-refresh');
    expect(t.refresh_token).toBe('fallback-refresh');
  });

  it('prefers a rotated refresh token from the response', () => {
    const t = normalizeTokenResponse(
      { access_token: 'a', refresh_token: 'rotated' },
      'fallback-refresh'
    );
    expect(t.refresh_token).toBe('rotated');
  });
});
