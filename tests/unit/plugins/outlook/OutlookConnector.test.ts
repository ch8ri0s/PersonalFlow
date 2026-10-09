// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookConnector — Story 54.1 (connection only, no data path).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  OUTLOOK_SYNC_UNAVAILABLE_ERROR,
  OutlookConnector,
} from '../../../../src/plugins/outlook/OutlookConnector';

function makeOAuth() {
  return {
    startOAuthFlow: vi.fn().mockResolvedValue({
      success: true,
      data: { auth_url: 'https://x', state: 's-1', integration_id: 'int-1' },
    }),
    isAuthenticated: vi.fn().mockResolvedValue(true),
    disconnect: vi.fn().mockResolvedValue({ success: true }),
  };
}

let oauth: ReturnType<typeof makeOAuth>;
let connector: OutlookConnector;

beforeEach(() => {
  oauth = makeOAuth();
  connector = new OutlookConnector(oauth as never);
});

describe('OutlookConnector metadata', () => {
  it('describes an oauth2 contacts source needing only a client id, claiming no capability before 54.2', () => {
    expect(connector.metadata).toMatchObject({
      name: 'outlook',
      displayName: 'Outlook',
      sourceType: 'crm',
      authMethod: 'oauth2',
      requiredCredentials: ['client_id'],
      capabilities: {
        supportsIncrementalSync: false,
        supportsRealTimeSync: false,
        supportsBidirectionalSync: false,
        supportsPagination: false,
        supportsRemoteSearch: false,
        hasRateLimits: false,
      },
    });
  });

  it('implements IDataConnector directly (no BaseDataConnector)', () => {
    expect(Object.getPrototypeOf(OutlookConnector.prototype)).toBe(
      Object.prototype
    );
  });
});

describe('validate', () => {
  it('is valid when client_id is non-empty', async () => {
    expect(
      await connector.validate({
        connectorName: 'outlook',
        credentials: { client_id: 'abc' },
      })
    ).toEqual({ valid: true });
  });

  it.each([{}, { client_id: '' }, { client_id: '   ' }])(
    'is invalid for credentials %j',
    async (credentials) => {
      expect(
        await connector.validate({
          connectorName: 'outlook',
          credentials: credentials as Record<string, string>,
        })
      ).toEqual({
        valid: false,
        errors: ['Missing required credential: client_id'],
      });
    }
  );
});

describe('testConnection', () => {
  it('reports healthy with timing when authenticated', async () => {
    const result = await connector.testConnection('int-1');
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      healthy: true,
      message: 'Connection successful',
    });
    expect(typeof result.data?.responseTime).toBe('number');
    expect(result.data?.lastCheck).toBeInstanceOf(Date);
    expect(oauth.isAuthenticated).toHaveBeenCalledWith('int-1');
  });

  it('reports not authenticated (also when the check throws)', async () => {
    oauth.isAuthenticated.mockResolvedValueOnce(false);
    expect(await connector.testConnection('int-1')).toMatchObject({
      success: false,
      error: 'Not authenticated',
      data: { healthy: false, message: 'Authentication required' },
    });
    oauth.isAuthenticated.mockRejectedValueOnce(new Error('boom'));
    expect(await connector.testConnection('int-1')).toMatchObject({
      success: false,
      data: { healthy: false },
    });
  });
});

describe('authenticate', () => {
  it('starts the OAuth flow and reports not-yet-authenticated with the handoff data', async () => {
    const result = await connector.authenticate({});
    expect(oauth.startOAuthFlow).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      success: true,
      data: {
        authenticated: false,
        metadata: {
          auth_url: 'https://x',
          state: 's-1',
          integration_id: 'int-1',
        },
      },
    });
  });

  it('surfaces a failed start', async () => {
    oauth.startOAuthFlow.mockResolvedValueOnce({
      success: false,
      error: 'not configured',
    });
    expect(await connector.authenticate({})).toEqual({
      success: false,
      error: 'not configured',
    });
  });

  it('propagates a consent refusal code', async () => {
    oauth.startOAuthFlow.mockResolvedValueOnce({
      success: false,
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });
    expect(await connector.authenticate({})).toEqual({
      success: false,
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });
  });

  it('falls back to a generic error and wraps a throw', async () => {
    oauth.startOAuthFlow.mockResolvedValueOnce({ success: false });
    expect(await connector.authenticate({})).toMatchObject({
      success: false,
      error: 'Outlook OAuth flow failed',
    });
    oauth.startOAuthFlow.mockRejectedValueOnce(new Error('kaput'));
    expect(await connector.authenticate({})).toEqual({
      success: false,
      error: 'kaput',
    });
  });
});

describe('isAuthenticated', () => {
  it('delegates and swallows errors as false', async () => {
    expect(await connector.isAuthenticated('int-1')).toBe(true);
    oauth.isAuthenticated.mockRejectedValueOnce(new Error('boom'));
    expect(await connector.isAuthenticated('int-1')).toBe(false);
  });
});

describe('data path (Story 54.2: sync runs through outlook:sync)', () => {
  it('fetchData fails honestly, pointing at outlook:sync, instead of returning fake data', async () => {
    expect(await connector.fetchData({ integrationId: 'int-1' })).toEqual({
      success: false,
      error: OUTLOOK_SYNC_UNAVAILABLE_ERROR,
    });
    expect(OUTLOOK_SYNC_UNAVAILABLE_ERROR).toBe(
      'Outlook contacts sync through outlook:sync ("Sync now"), not the connector registry'
    );
  });

  it('extractors return nothing', async () => {
    expect(await connector.extractContacts([{ id: 'c' }])).toEqual([]);
    expect(await connector.extractInteractions([{ id: 'm' }])).toEqual([]);
  });
});

describe('disconnect', () => {
  it('delegates to the OAuth service', async () => {
    expect(await connector.disconnect('int-1')).toEqual({ success: true });
    expect(oauth.disconnect).toHaveBeenCalledWith('int-1');
  });

  it('wraps a thrown error', async () => {
    oauth.disconnect.mockRejectedValueOnce(new Error('keychain locked'));
    expect(await connector.disconnect('int-1')).toEqual({
      success: false,
      error: 'keychain locked',
    });
  });
});
