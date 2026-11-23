// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * connectSetup — what the approval dialog must collect before an integration
 * can connect. Outlook's Microsoft application (client) id is not fixed at
 * build time: it is asked for on every connect (pre-filled once entered) and
 * saved through `outlook:setAppRegistration`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const setAppRegistration = vi.fn();
const getAppRegistration = vi.fn();
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  outlookClient: {
    getAppRegistration: () => getAppRegistration(),
    setAppRegistration: (params: unknown) => setAppRegistration(params),
  },
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  EMPTY_CONNECT_SETUP_VALUES,
  isConnectSetupComplete,
  isValidOutlookClientId,
  readConnectSetup,
  saveConnectSetup,
} from '../../../../src/renderer/src/hooks/privacy/connectSetup';

const CLIENT_ID = '11111111-2222-3333-4444-555555555555';
beforeEach(() => {
  vi.clearAllMocks();
});

describe('isValidOutlookClientId', () => {
  it('accepts a GUID in any case, ignoring surrounding spaces', () => {
    expect(isValidOutlookClientId(CLIENT_ID)).toBe(true);
    expect(
      isValidOutlookClientId('  ABCDEF12-3456-7890-ABCD-EF1234567890 ')
    ).toBe(true);
  });

  it.each(['', '   ', 'client-123', `${CLIENT_ID}x`, `{${CLIENT_ID}}`])(
    'rejects %p',
    (value) => {
      expect(isValidOutlookClientId(value)).toBe(false);
    }
  );
});

describe('isConnectSetupComplete', () => {
  it.each([null, undefined])(
    'is complete when no setup is needed (%p)',
    (kind) => {
      expect(isConnectSetupComplete(kind, EMPTY_CONNECT_SETUP_VALUES)).toBe(
        true
      );
    }
  );

  it('needs a valid application ID for the Outlook registration; the tenant is optional', () => {
    expect(
      isConnectSetupComplete(
        'outlookAppRegistration',
        EMPTY_CONNECT_SETUP_VALUES
      )
    ).toBe(false);
    expect(
      isConnectSetupComplete('outlookAppRegistration', {
        clientId: CLIENT_ID,
        tenant: '',
      })
    ).toBe(true);
  });
});

describe('readConnectSetup', () => {
  const EMPTY = { clientId: '', tenant: '' };

  it.each(['gmail', 'macContacts', 'linkedin'])(
    'needs nothing for %s and reads nothing',
    async (serviceId) => {
      expect(await readConnectSetup(serviceId)).toBeNull();
      expect(getAppRegistration).not.toHaveBeenCalled();
    }
  );

  it('asks for the Outlook registration, empty, when no id is known', async () => {
    getAppRegistration.mockResolvedValue({
      success: true,
      data: { clientIdSource: null },
    });

    expect(await readConnectSetup('outlook')).toEqual({
      kind: 'outlookAppRegistration',
      initialValues: EMPTY,
    });
  });

  it('asks again with the entered id and tenant pre-filled, so a wrong id can be corrected', async () => {
    getAppRegistration.mockResolvedValue({
      success: true,
      data: {
        clientIdSource: 'user',
        clientId: CLIENT_ID,
        tenant: 'organizations',
      },
    });

    expect(await readConnectSetup('outlook')).toEqual({
      kind: 'outlookAppRegistration',
      initialValues: { clientId: CLIENT_ID, tenant: 'organizations' },
    });
  });

  it('pre-fills an empty tenant when the entered registration has none', async () => {
    getAppRegistration.mockResolvedValue({
      success: true,
      data: { clientIdSource: 'user', clientId: CLIENT_ID },
    });

    expect((await readConnectSetup('outlook'))?.initialValues).toEqual({
      clientId: CLIENT_ID,
      tenant: '',
    });
  });

  it('asks for nothing when the id comes from the build', async () => {
    getAppRegistration.mockResolvedValue({
      success: true,
      data: { clientIdSource: 'build' },
    });
    expect(await readConnectSetup('outlook')).toBeNull();
  });

  it.each([
    ['a failed read', { success: false, error: 'x' }],
    ['a reply without data', { success: true }],
    ['no reply', undefined],
  ])(
    'asks for nothing on %s (connect reports the real error)',
    async (_label, reply) => {
      getAppRegistration.mockResolvedValue(reply);
      expect(await readConnectSetup('outlook')).toBeNull();
    }
  );

  it('asks for nothing when the read throws', async () => {
    getAppRegistration.mockRejectedValue(new Error('bridge down'));
    expect(await readConnectSetup('outlook')).toBeNull();
  });
});

describe('saveConnectSetup', () => {
  it('saves the trimmed application ID and tenant', async () => {
    setAppRegistration.mockResolvedValue({
      success: true,
      data: { clientIdSource: 'user' },
    });

    expect(
      await saveConnectSetup(
        'outlookAppRegistration',
        { clientId: ` ${CLIENT_ID} `, tenant: ' organizations ' },
        'fallback'
      )
    ).toBeNull();
    expect(setAppRegistration).toHaveBeenCalledWith({
      clientId: CLIENT_ID,
      tenant: 'organizations',
    });
  });

  it('omits a blank tenant', async () => {
    setAppRegistration.mockResolvedValue({ success: true });

    await saveConnectSetup(
      'outlookAppRegistration',
      { clientId: CLIENT_ID, tenant: '   ' },
      'fallback'
    );

    expect(setAppRegistration).toHaveBeenCalledWith({ clientId: CLIENT_ID });
  });

  it("returns the backend's refusal message", async () => {
    setAppRegistration.mockResolvedValue({
      success: false,
      error: 'Disconnect Outlook before changing the Microsoft application ID.',
    });

    expect(
      await saveConnectSetup(
        'outlookAppRegistration',
        { clientId: CLIENT_ID, tenant: '' },
        'fallback'
      )
    ).toBe('Disconnect Outlook before changing the Microsoft application ID.');
  });

  it.each([
    ['a refusal without a message', async () => ({ success: false })],
    ['no reply', async () => undefined],
    [
      'a thrown error',
      async () => {
        throw new Error('bridge down');
      },
    ],
  ])('returns the fallback on %s', async (_label, reply) => {
    setAppRegistration.mockImplementation(reply);

    expect(
      await saveConnectSetup(
        'outlookAppRegistration',
        { clientId: CLIENT_ID, tenant: '' },
        'fallback'
      )
    ).toBe('fallback');
  });

  it('returns the fallback for an unknown setup kind without calling the backend', async () => {
    expect(
      await saveConnectSetup(
        'somethingElse' as never,
        { clientId: CLIENT_ID, tenant: '' },
        'fallback'
      )
    ).toBe('fallback');
    expect(setAppRegistration).not.toHaveBeenCalled();
  });
});
