/**
 * DW-1326: `macContacts:openPrivacySettings` opens the fixed macOS
 * Privacy & Security › Contacts pane. The renderer sends no URL; the
 * address lives in main only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CONTACTS_PRIVACY_PANE_URL,
  openContactsPrivacySettings,
} from '../../../../../src/plugins/apple-contacts/handlers/openContactsPrivacySettings';
import { registerMacContactHandlers } from '../../../../../src/plugins/apple-contacts/handlers/macContactHandlers';
import { macContactsSchemas } from '../../../../../src/electron/validation/integrationSchemas';
import { makeMockFactory } from '../../../handlers/helpers/handlerTestKit';

describe('openContactsPrivacySettings (DW-1326)', () => {
  it('pins the legacy pane address that macOS 13+ still maps', () => {
    expect(CONTACTS_PRIVACY_PANE_URL).toBe(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts'
    );
  });

  it('opens the fixed pane on macOS', async () => {
    const openExternal = vi.fn().mockResolvedValue(undefined);
    const result = await openContactsPrivacySettings({
      platform: 'darwin',
      openExternal,
    });
    expect(result).toEqual({ success: true });
    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledWith(CONTACTS_PRIVACY_PANE_URL);
  });

  it.each(['win32', 'linux'] as const)(
    'refuses on %s without opening anything',
    async (platform) => {
      const openExternal = vi.fn();
      const result = await openContactsPrivacySettings({
        platform,
        openExternal,
      });
      expect(result).toEqual({
        success: false,
        error: 'System Settings is only available on macOS',
        code: 'UNSUPPORTED_PLATFORM',
      });
      expect(openExternal).not.toHaveBeenCalled();
    }
  );

  it('reports OPEN_FAILED when no opener is wired', async () => {
    const result = await openContactsPrivacySettings({ platform: 'darwin' });
    expect(result).toEqual({
      success: false,
      error: 'Could not open System Settings',
      code: 'OPEN_FAILED',
    });
  });

  it('reports OPEN_FAILED when macOS refuses the address', async () => {
    const openExternal = vi
      .fn()
      .mockRejectedValue(new Error('no application to open the URL'));
    const result = await openContactsPrivacySettings({
      platform: 'darwin',
      openExternal,
    });
    expect(result).toEqual({
      success: false,
      error: 'Could not open System Settings',
      code: 'OPEN_FAILED',
    });
  });
});

describe('macContacts:openPrivacySettings channel', () => {
  let registeredHandlers: Map<string, any>;
  const openSystemUrl = vi.fn();

  beforeEach(() => {
    openSystemUrl.mockReset().mockResolvedValue(undefined);
    let factory;
    ({ factory, registeredHandlers } = makeMockFactory());
    registerMacContactHandlers(
      factory,
      {
        appleSyncService: null,
        writeBackQueueService: null,
        autoSyncScheduler: null,
        kgSettingsService: null,
      },
      { openSystemUrl }
    );
  });

  it('takes no parameters: a renderer-supplied url is rejected', () => {
    const schema = macContactsSchemas.openPrivacySettings;
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ url: 'https://evil.example' }).success).toBe(
      false
    );
  });

  const withPlatform = async (
    platform: NodeJS.Platform,
    run: () => Promise<void>
  ) => {
    const original = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: platform });
    try {
      await run();
    } finally {
      Object.defineProperty(process, 'platform', original);
    }
  };

  it('is rate limited and opens the pane through the plugin opener on macOS', async () => {
    const config = registeredHandlers.get('macContacts:openPrivacySettings')!;
    expect(config.rateLimit).toEqual({ maxRequests: 10, windowMs: 60000 });
    expect(config.schema).toBe(macContactsSchemas.openPrivacySettings);

    await withPlatform('darwin', async () => {
      expect(await config.handler({}, {}, {})).toEqual({ success: true });
    });
    expect(openSystemUrl).toHaveBeenCalledWith(CONTACTS_PRIVACY_PANE_URL);
  });

  it('answers UNSUPPORTED_PLATFORM off macOS', async () => {
    const config = registeredHandlers.get('macContacts:openPrivacySettings')!;
    await withPlatform('linux', async () => {
      const result = await config.handler({}, {}, {});
      expect(result.code).toBe('UNSUPPORTED_PLATFORM');
    });
    expect(openSystemUrl).not.toHaveBeenCalled();
  });

  it('needs no Apple Contacts service to open the pane', async () => {
    // Services are all null above: the pane must still open, because the
    // user reaches this button precisely when Contacts access is refused.
    const config = registeredHandlers.get('macContacts:openPrivacySettings')!;
    await withPlatform('darwin', async () => {
      expect(await config.handler({}, {}, {})).toEqual({ success: true });
    });
  });
});
