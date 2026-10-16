/**
 * DW-160 — the upload-side write gate for the Apple engine pass.
 *
 * `isAppleRemoteWriteAllowed` must re-read `macContacts.writeBackEnabled`
 * (strict `true`) and then the `mac_contacts` consent gate (exactly `'allow'`)
 * on every call, failing closed on anything else. `gateAppleWritePort` must
 * refuse a write without touching the raw port and delegate unchanged when
 * allowed.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  APPLE_WRITE_BACK_ENABLED_SETTING_KEY,
  AppleRemoteWriteRefusedError,
  gateAppleWritePort,
  isAppleRemoteWriteAllowed,
} from '../../../../../src/plugins/apple-contacts/sync/AppleRemoteWriteGate';
import type { AppleContactWritePort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import { logger } from '../../../../../src/utils/logger';

type SettingResult = { success: boolean; data?: unknown };

function settingsReturning(result: SettingResult) {
  return { getSetting: vi.fn().mockResolvedValue(result) };
}

function makeRawPort() {
  return {
    create: vi.fn().mockResolvedValue({ id: 'apple-new' }),
    update: vi.fn().mockResolvedValue({ id: 'apple-1' }),
    delete: vi.fn().mockResolvedValue(true),
  } satisfies AppleContactWritePort;
}

const AUTHOR = { transactionAuthor: 'PersonalFLOW' };

describe('isAppleRemoteWriteAllowed (DW-160)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows only when write-back is strictly true AND consent is allow', async () => {
    const settings = settingsReturning({ success: true, data: true });
    const checkMacContactsConsent = vi.fn().mockResolvedValue('allow');

    await expect(
      isAppleRemoteWriteAllowed({ settings, checkMacContactsConsent })
    ).resolves.toBe(true);
    expect(settings.getSetting).toHaveBeenCalledWith(
      APPLE_WRITE_BACK_ENABLED_SETTING_KEY
    );
    expect(APPLE_WRITE_BACK_ENABLED_SETTING_KEY).toBe(
      'macContacts.writeBackEnabled'
    );
    expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['unset', undefined],
    ['null', null],
    ['false', false],
    ["the string 'true'", 'true'],
    ['the number 1', 1],
  ])(
    'refuses when write-back is %s, without reading consent',
    async (_label, data) => {
      const checkMacContactsConsent = vi.fn().mockResolvedValue('allow');

      await expect(
        isAppleRemoteWriteAllowed({
          settings: settingsReturning({ success: true, data }),
          checkMacContactsConsent,
        })
      ).resolves.toBe(false);
      expect(checkMacContactsConsent).not.toHaveBeenCalled();
    }
  );

  it('refuses (and warns) when the write-back read fails, without reading consent', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const checkMacContactsConsent = vi.fn().mockResolvedValue('allow');

    await expect(
      isAppleRemoteWriteAllowed({
        settings: settingsReturning({ success: false, data: true }),
        checkMacContactsConsent,
      })
    ).resolves.toBe(false);
    expect(checkMacContactsConsent).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE', undefined, 'ALLOW'])(
    'refuses when the consent decision is %s',
    async (decision) => {
      await expect(
        isAppleRemoteWriteAllowed({
          settings: settingsReturning({ success: true, data: true }),
          checkMacContactsConsent: vi.fn().mockResolvedValue(decision),
        })
      ).resolves.toBe(false);
    }
  );

  it('refuses and warns, never throws, when the write-back read throws', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const checkMacContactsConsent = vi.fn().mockResolvedValue('allow');

    await expect(
      isAppleRemoteWriteAllowed({
        settings: {
          getSetting: vi.fn().mockRejectedValue(new Error('settings down')),
        },
        checkMacContactsConsent,
      })
    ).resolves.toBe(false);
    expect(checkMacContactsConsent).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'Apple remote write refused: write gate read failed',
      { error: 'settings down' }
    );
  });

  it('refuses and warns, never throws, when the consent check throws', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    await expect(
      isAppleRemoteWriteAllowed({
        settings: settingsReturning({ success: true, data: true }),
        checkMacContactsConsent: vi
          .fn()
          .mockRejectedValue('consent store gone'),
      })
    ).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'Apple remote write refused: write gate read failed',
      { error: 'consent store gone' }
    );
  });

  it.each([
    ['settings', { settings: null, checkMacContactsConsent: vi.fn() }],
    [
      'consent check',
      {
        settings: settingsReturning({ success: true, data: true }),
        checkMacContactsConsent: undefined,
      },
    ],
  ])('refuses when the %s port is not wired', async (_label, deps) => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    await expect(isAppleRemoteWriteAllowed(deps)).resolves.toBe(false);
  });

  it('re-reads both inputs on every call (never cached)', async () => {
    const settings = {
      getSetting: vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: true })
        .mockResolvedValueOnce({ success: true, data: true })
        .mockResolvedValueOnce({ success: true, data: false }),
    };
    const checkMacContactsConsent = vi
      .fn()
      .mockResolvedValueOnce('allow')
      .mockResolvedValueOnce('CONSENT_REQUIRED');
    const deps = { settings, checkMacContactsConsent };

    await expect(isAppleRemoteWriteAllowed(deps)).resolves.toBe(true);
    await expect(isAppleRemoteWriteAllowed(deps)).resolves.toBe(false);
    await expect(isAppleRemoteWriteAllowed(deps)).resolves.toBe(false);
    expect(settings.getSetting).toHaveBeenCalledTimes(3);
    expect(checkMacContactsConsent).toHaveBeenCalledTimes(2);
  });
});

describe('gateAppleWritePort (DW-160)', () => {
  it('refuses create/update/delete with AppleRemoteWriteRefusedError and never touches the raw port', async () => {
    const raw = makeRawPort();
    const gated = gateAppleWritePort(raw, () => Promise.resolve(false));

    const createError = await gated
      .create({ first_name: 'Ann' }, AUTHOR)
      .catch((error: unknown) => error);
    expect(createError).toBeInstanceOf(AppleRemoteWriteRefusedError);
    expect(createError).toMatchObject({
      name: 'AppleRemoteWriteRefusedError',
      operation: 'create',
    });
    await expect(gated.update('apple-1', {}, AUTHOR)).rejects.toMatchObject({
      operation: 'update',
    });
    await expect(gated.delete('apple-1', AUTHOR)).rejects.toMatchObject({
      operation: 'delete',
    });

    expect(raw.create).not.toHaveBeenCalled();
    expect(raw.update).not.toHaveBeenCalled();
    expect(raw.delete).not.toHaveBeenCalled();
  });

  it('does not word the refusal as a permission revocation (write-back queue classifier)', () => {
    const { message } = new AppleRemoteWriteRefusedError('update');

    expect(message).toContain('refused');
    expect(message).not.toMatch(/not authorized|-1743|errAEEventNotPermitted/);
  });

  it('delegates arguments and results unchanged when allowed', async () => {
    const raw = makeRawPort();
    const gated = gateAppleWritePort(raw, () => Promise.resolve(true));

    await expect(gated.create({ first_name: 'Ann' }, AUTHOR)).resolves.toEqual({
      id: 'apple-new',
    });
    await expect(
      gated.update('apple-1', { last_name: 'Lee' }, AUTHOR)
    ).resolves.toEqual({ id: 'apple-1' });
    await expect(gated.delete('apple-1', AUTHOR)).resolves.toBe(true);

    expect(raw.create).toHaveBeenCalledWith({ first_name: 'Ann' }, AUTHOR);
    expect(raw.update).toHaveBeenCalledWith(
      'apple-1',
      { last_name: 'Lee' },
      AUTHOR
    );
    expect(raw.delete).toHaveBeenCalledWith('apple-1', AUTHOR);
  });

  it('passes a falsy raw result through so the connector still fails the item', async () => {
    const raw = makeRawPort();
    raw.update.mockResolvedValueOnce(null);
    raw.delete.mockResolvedValueOnce(false);
    const gated = gateAppleWritePort(raw, () => Promise.resolve(true));

    await expect(gated.update('apple-1', {})).resolves.toBeNull();
    await expect(gated.delete('apple-1')).resolves.toBe(false);
  });

  it('consults the live check per call and exposes it as isWriteAllowed()', async () => {
    const raw = makeRawPort();
    const isAllowed = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    const gated = gateAppleWritePort(raw, isAllowed);

    await expect(gated.delete('apple-1')).resolves.toBe(true);
    await expect(gated.delete('apple-2')).rejects.toBeInstanceOf(
      AppleRemoteWriteRefusedError
    );
    await expect(gated.isWriteAllowed()).resolves.toBe(false);

    expect(isAllowed).toHaveBeenCalledTimes(3);
    expect(raw.delete).toHaveBeenCalledTimes(1);
  });
});
