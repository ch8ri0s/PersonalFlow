// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookAppRegistrationStore — the Microsoft application (client) id the
 * user enters while approving the Outlook sync, kept in the keychain.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from '../../../../src/utils/logger';
import {
  OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE,
  OutlookAppRegistrationStore,
} from '../../../../src/plugins/outlook/services/oauth/OutlookAppRegistrationStore';

const CLIENT_ID = '11111111-2222-3333-4444-555555555555';

function makeStore(initial?: string, build: Record<string, string> = {}) {
  const keychain = new Map<string, string>();
  const key = `${OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE}:default`;
  if (initial !== undefined) keychain.set(key, initial);
  const secureStorage = {
    getPassword: vi.fn(
      async (s: string, a: string) => keychain.get(`${s}:${a}`) ?? null
    ),
    setPassword: vi.fn(async (s: string, a: string, p: string) => {
      keychain.set(`${s}:${a}`, p);
    }),
    deletePassword: vi.fn(),
  };
  const secureConfig = {
    getOAuthCredential: vi.fn(async (provider: string, name: string) =>
      provider === 'microsoft' ? build[name] : undefined
    ),
  };
  return {
    store: new OutlookAppRegistrationStore({
      secureStorage,
      secureConfig,
    } as never),
    keychain,
    key,
    secureStorage,
  };
}

describe('OutlookAppRegistrationStore', () => {
  it('uses its own keychain service, apart from the OAuth grant', () => {
    expect(OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE).toBe(
      'personalflow-outlook-app-registration'
    );
  });

  it('returns null when nothing is stored', async () => {
    expect(await makeStore().store.get()).toBeNull();
  });

  it('round-trips a registration with and without a tenant', async () => {
    const { store, keychain, key } = makeStore();

    await store.set({ client_id: CLIENT_ID });
    expect(JSON.parse(keychain.get(key)!)).toEqual({ client_id: CLIENT_ID });
    expect(await store.get()).toEqual({ client_id: CLIENT_ID });

    await store.set({ client_id: CLIENT_ID, tenant: 'organizations' });
    expect(await store.get()).toEqual({
      client_id: CLIENT_ID,
      tenant: 'organizations',
    });
  });

  it('trims stored values and drops a blank tenant', async () => {
    const { store } = makeStore(
      JSON.stringify({ client_id: ` ${CLIENT_ID} `, tenant: '   ' })
    );
    expect(await store.get()).toEqual({ client_id: CLIENT_ID });
  });

  it.each([
    ['invalid JSON', '{not json'],
    ['a non-object', '"text"'],
    ['null', 'null'],
    ['a missing client id', JSON.stringify({ tenant: 'common' })],
    ['a blank client id', JSON.stringify({ client_id: '  ' })],
    ['a non-string client id', JSON.stringify({ client_id: 42 })],
  ])('returns null and warns for %s', async (_label, raw) => {
    vi.mocked(logger.warn).mockClear();
    expect(await makeStore(raw).store.get()).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      'Outlook app registration in keychain is unreadable'
    );
  });
});

describe('which client id and tenant are in use', () => {
  const stored = (value: object) => JSON.stringify(value);

  it('uses the entered id and its tenant over the build-time values', async () => {
    const { store } = makeStore(
      stored({ client_id: CLIENT_ID, tenant: 'organizations' }),
      { client_id: 'build-client', tenant: 'consumers' }
    );
    expect(await store.clientId()).toBe(CLIENT_ID);
    expect(await store.tenant()).toBe('organizations');
  });

  it('pairs an entered id without a tenant with the default tenant', async () => {
    const { store } = makeStore(stored({ client_id: CLIENT_ID }), {
      client_id: 'build-client',
      tenant: 'consumers',
    });
    expect(await store.tenant()).toBe('common');
  });

  it('falls back to the trimmed build-time values when nothing was entered', async () => {
    const { store } = makeStore(undefined, {
      client_id: ' build-client ',
      tenant: 'consumers',
    });
    expect(await store.clientId()).toBe('build-client');
    expect(await store.tenant()).toBe('consumers');
  });

  it('has no client id when neither source has one', async () => {
    expect(await makeStore().store.clientId()).toBeUndefined();
    expect(
      await makeStore(undefined, { client_id: '  ' }).store.clientId()
    ).toBeUndefined();
    expect(await makeStore().store.tenant()).toBe('common');
  });
});

describe('save', () => {
  const notConnected = async () => false;

  it('refuses while connected, before writing', async () => {
    const { store, secureStorage } = makeStore();
    expect(
      await store.save({ client_id: CLIENT_ID }, async () => true)
    ).toEqual({
      success: false,
      error: 'Disconnect Outlook before changing the Microsoft application ID.',
    });
    expect(secureStorage.setPassword).not.toHaveBeenCalled();
  });

  it('reports a failed connection check instead of throwing', async () => {
    const { store, secureStorage } = makeStore();
    expect(
      await store.save({ client_id: CLIENT_ID }, async () => {
        throw new Error('kg down');
      })
    ).toEqual({ success: false, error: 'kg down' });
    expect(secureStorage.setPassword).not.toHaveBeenCalled();
  });

  it('uses a generic message when the failure has none', async () => {
    const { store, secureStorage } = makeStore();
    secureStorage.setPassword.mockRejectedValueOnce(new Error(''));
    expect(await store.save({ client_id: CLIENT_ID }, notConnected)).toEqual({
      success: false,
      error: 'Failed to save the Microsoft application ID',
    });
  });

  it('stores the normalized id with its trimmed tenant', async () => {
    const { store } = makeStore();
    expect(
      await store.save(
        { client_id: CLIENT_ID.toUpperCase(), tenant: ' organizations ' },
        notConnected
      )
    ).toEqual({ success: true, data: { client_id_source: 'user' } });
    expect(await store.get()).toEqual({
      client_id: CLIENT_ID,
      tenant: 'organizations',
    });
  });
});
