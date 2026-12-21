// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:getOpenAtLogin` / `kg:settings:setOpenAtLogin`: the OS login
 * item through an injected Electron `app`, snake_case, no service.
 */
import { describe, it, expect, vi } from 'vitest';
import { registerOpenAtLoginHandlers } from '../../../src/electron/handlers/migrated/openAtLoginHandlers';
import type {
  LoginItemSettingsView,
  OpenAtLoginDeps,
} from '../../../src/electron/main/appLifecycle/openAtLogin';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const GET = 'kg:settings:getOpenAtLogin';
const SET = 'kg:settings:setOpenAtLogin';

function setup(platform: OpenAtLoginDeps['platform'], isPackaged = true) {
  let registered = false;
  const app = {
    isPackaged,
    getLoginItemSettings: vi.fn((): LoginItemSettingsView => ({
      openAtLogin: registered,
    })),
    setLoginItemSettings: vi.fn((settings: { openAtLogin: boolean }) => {
      registered = settings.openAtLogin;
    }),
  };
  const { factory, registeredHandlers } = makeMockFactory();
  registerOpenAtLoginHandlers(factory, () => ({
    app,
    platform,
    execPath: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
  }));
  const call = (channel: string, params: unknown = {}) =>
    registeredHandlers
      .get(channel)!
      .handler(params as never, {} as never, {} as never);
  return { app, factory, registeredHandlers, call };
}

describe('registerOpenAtLoginHandlers', () => {
  it('registers the get and set channels', () => {
    const { factory } = setup('darwin');
    expectRegisteredChannels(factory, [GET, SET]);
  });

  it('get answers with the login item the OS holds', async () => {
    const { call } = setup('darwin');
    await expect(call(GET)).resolves.toEqual({
      success: true,
      data: { supported: true, enabled: false, requires_approval: false },
    });
  });

  it('set adds the login item and answers with the OS state', async () => {
    const { app, call } = setup('darwin');
    await expect(call(SET, { enabled: true })).resolves.toEqual({
      success: true,
      data: { supported: true, enabled: true, requires_approval: false },
    });
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({
      openAtLogin: true,
    });
  });

  it('Linux: get says unsupported, set is refused and touches nothing', async () => {
    const { app, call } = setup('linux');
    await expect(call(GET)).resolves.toEqual({
      success: true,
      data: { supported: false, enabled: false, requires_approval: false },
    });
    await expect(call(SET, { enabled: true })).resolves.toMatchObject({
      success: false,
      code: 'NOT_SUPPORTED',
    });
    expect(app.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it('an unpackaged build refuses set', async () => {
    const { app, call } = setup('darwin', false);
    await expect(call(SET, { enabled: true })).resolves.toMatchObject({
      code: 'NOT_SUPPORTED',
    });
    expect(app.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it('validates: get takes nothing, set takes one boolean', () => {
    const { registeredHandlers } = setup('darwin');
    const get = registeredHandlers.get(GET)!.schema!;
    const set = registeredHandlers.get(SET)!.schema!;

    expect(get.safeParse({}).success).toBe(true);
    expect(get.safeParse({ enabled: true }).success).toBe(false);
    expect(set.safeParse({ enabled: false }).success).toBe(true);
    expect(set.safeParse({}).success).toBe(false);
    expect(set.safeParse({ enabled: 'yes' }).success).toBe(false);
    expect(set.safeParse({ enabled: true, path: '/tmp/x' }).success).toBe(
      false
    );
  });
});
