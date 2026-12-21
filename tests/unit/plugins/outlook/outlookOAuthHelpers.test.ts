// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook OAuth pure helpers — Story 54.1.
 *
 * Pins the exact scope string, the tenant guard, the per-tenant endpoints,
 * the PKCE auth URL params, and the Graph `/me` mapping.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockLogger } = vi.hoisted(() => ({
  mockLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../../src/utils/logger', () => ({ logger: mockLogger }));

import {
  DEFAULT_OUTLOOK_TENANT,
  OUTLOOK_NOT_CONFIGURED_ERROR,
  OUTLOOK_OAUTH_KEYCHAIN_SERVICE,
  OUTLOOK_OAUTH_SCOPES,
  buildOutlookAuthUrl,
  buildOutlookOAuthConfig,
  buildOutlookOAuthProfile,
  getOutlookUserInfo,
  resolveOutlookTenant,
  isValidOutlookTenant,
  normalizeOutlookClientId,
} from '../../../../src/plugins/outlook/services/oauth/outlookOAuthHelpers';

const originalFetch = global.fetch;

beforeEach(() => {
  vi.clearAllMocks();
  global.fetch = vi.fn() as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe('constants', () => {
  it('requests exactly the read-only v1 scope string', () => {
    expect(OUTLOOK_OAUTH_SCOPES.join(' ')).toBe(
      'Contacts.Read offline_access openid profile User.Read'
    );
  });

  it('uses its own keychain service, not the calendar Microsoft blob', () => {
    expect(OUTLOOK_OAUTH_KEYCHAIN_SERVICE).toBe('personalflow-outlook-oauth');
  });

  it('points at the connect-time entry, not at a build variable, in the not-configured error', () => {
    expect(OUTLOOK_NOT_CONFIGURED_ERROR).toBe(
      'Outlook is not set up yet: enter your Microsoft application (client) ID when connecting Outlook.'
    );
    expect(OUTLOOK_NOT_CONFIGURED_ERROR).not.toContain('MICROSOFT_CLIENT_ID');
  });
});

describe('normalizeOutlookClientId', () => {
  it('trims and lower-cases a GUID', () => {
    expect(
      normalizeOutlookClientId('  ABCDEF12-3456-7890-ABCD-EF1234567890 ')
    ).toBe('abcdef12-3456-7890-abcd-ef1234567890');
  });

  it.each([
    undefined,
    null,
    '',
    '   ',
    'client-123',
    '11111111-2222-3333-4444-55555555555',
    '11111111-2222-3333-4444-555555555555x',
    '{11111111-2222-3333-4444-555555555555}',
  ])('rejects %p', (raw) => {
    expect(normalizeOutlookClientId(raw)).toBeNull();
  });
});

describe('isValidOutlookTenant', () => {
  it.each([
    'common',
    'organizations',
    'contoso.onmicrosoft.com',
    '11111111-2222-3333-4444-555555555555',
  ])('accepts %p', (tenant) => {
    expect(isValidOutlookTenant(tenant)).toBe(true);
  });

  it.each(['evil/../x', 'a b', 'x?y=1', ''])('rejects %p', (tenant) => {
    expect(isValidOutlookTenant(tenant)).toBe(false);
  });
});

describe('resolveOutlookTenant', () => {
  it.each([undefined, null, '', '   '])('defaults %p to common', (raw) => {
    expect(resolveOutlookTenant(raw)).toBe(DEFAULT_OUTLOOK_TENANT);
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });

  it.each([
    'common',
    'organizations',
    'consumers',
    'contoso.onmicrosoft.com',
    '72f988bf-86f1-41af-91ab-2d7cd011db47',
    'a',
  ])('accepts %s', (tenant) => {
    expect(resolveOutlookTenant(tenant)).toBe(tenant);
  });

  it('trims surrounding whitespace', () => {
    expect(resolveOutlookTenant('  organizations ')).toBe('organizations');
  });

  it.each([
    'common/../evil',
    'a b',
    'x?y=1',
    'evil.com#',
    'tenant/oauth2',
    // URL normalisation would collapse these into a different path.
    '.',
    '..',
    '.common',
    'common.',
    '-tenant',
    'tenant-',
  ])('falls back to common and warns for unsafe %s', (tenant) => {
    expect(resolveOutlookTenant(tenant)).toBe('common');
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
  });
});

describe('buildOutlookOAuthProfile', () => {
  it('builds tenant-scoped v2.0 endpoints for a public client', () => {
    const profile = buildOutlookOAuthProfile('organizations');
    expect(profile).toEqual({
      id: 'outlook',
      authUrl:
        'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize',
      tokenUrl:
        'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
      scopes: OUTLOOK_OAUTH_SCOPES,
      usesClientSecret: false,
      extraAuthParams: { response_mode: 'query', prompt: 'select_account' },
    });
  });
});

describe('buildOutlookOAuthConfig + buildOutlookAuthUrl', () => {
  const config = buildOutlookOAuthConfig({
    client_id: 'client-123',
    tenant: 'common',
    redirect_uri: 'http://127.0.0.1:50123/callback',
  });

  it('carries no secret field at all', () => {
    expect(Object.keys(config)).not.toContain('client_secret');
    expect(config.token_url).toBe(
      'https://login.microsoftonline.com/common/oauth2/v2.0/token'
    );
  });

  it('builds the PKCE S256 authorize URL with response_mode=query and an account picker', () => {
    const url = new URL(buildOutlookAuthUrl(config, 'state-xyz', 'challenge'));
    expect(`${url.origin}${url.pathname}`).toBe(
      'https://login.microsoftonline.com/common/oauth2/v2.0/authorize'
    );
    const params = url.searchParams;
    expect(params.get('client_id')).toBe('client-123');
    expect(params.get('redirect_uri')).toBe('http://127.0.0.1:50123/callback');
    expect(params.get('response_type')).toBe('code');
    expect(params.get('scope')).toBe(
      'Contacts.Read offline_access openid profile User.Read'
    );
    expect(params.get('state')).toBe('state-xyz');
    expect(params.get('code_challenge')).toBe('challenge');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('response_mode')).toBe('query');
    // Never sign in silently as the browser's only Microsoft session: the
    // user must be able to pick a work or a personal account.
    expect(params.get('prompt')).toBe('select_account');
    expect(params.has('client_secret')).toBe(false);
  });
});

describe('getOutlookUserInfo', () => {
  function respond(status: number, body: unknown): void {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as Response);
  }

  it('calls Graph /me with the bearer token and prefers mail', async () => {
    respond(200, {
      id: 'user-1',
      displayName: 'Ada Lovelace',
      mail: 'ada@contoso.com',
      userPrincipalName: 'ada_upn@contoso.com',
    });
    await expect(getOutlookUserInfo('tok')).resolves.toEqual({
      email: 'ada@contoso.com',
      id: 'user-1',
      name: 'Ada Lovelace',
    });
    const [url, init] = vi.mocked(global.fetch).mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/graph\.microsoft\.com\/v1\.0\/me/);
    expect((init as RequestInit).headers).toEqual({
      Authorization: 'Bearer tok',
    });
  });

  it('falls back to userPrincipalName when mail is null', async () => {
    respond(200, {
      id: 'user-2',
      displayName: null,
      mail: null,
      userPrincipalName: 'grace@outlook.com',
    });
    await expect(getOutlookUserInfo('tok')).resolves.toEqual({
      email: 'grace@outlook.com',
      id: 'user-2',
      name: undefined,
    });
  });

  it('throws on a non-2xx response', async () => {
    respond(401, { error: { code: 'InvalidAuthenticationToken' } });
    await expect(getOutlookUserInfo('tok')).rejects.toThrow('401');
  });

  it('throws when Graph returns no identity', async () => {
    respond(200, { id: 'user-3', mail: null, userPrincipalName: null });
    await expect(getOutlookUserInfo('tok')).rejects.toThrow(/no id or email/);
    respond(200, { mail: 'x@y.z' });
    await expect(getOutlookUserInfo('tok')).rejects.toThrow(/no id or email/);
  });
});
