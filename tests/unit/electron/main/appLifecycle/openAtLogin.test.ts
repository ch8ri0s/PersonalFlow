// SPDX-License-Identifier: EUPL-1.2
/**
 * Open at login: what each platform asks the OS, what it answers, and the
 * macOS login-start check, with a fake Electron `app`.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  isOpenAtLoginSupported,
  readOpenAtLogin,
  wasOpenedAtLogin,
  writeOpenAtLogin,
  type LoginItemSettingsView,
  type OpenAtLoginDeps,
} from '../../../../../src/electron/main/appLifecycle/openAtLogin';

const EXEC_PATH = 'C:\\Program Files\\PersonalFLOW\\PersonalFLOW.exe';
const WINDOWS_QUERY = { path: EXEC_PATH, args: ['--background'] };

function deps(
  platform: OpenAtLoginDeps['platform'],
  answer: Partial<LoginItemSettingsView> = {},
  isPackaged = true
) {
  const app = {
    isPackaged,
    getLoginItemSettings: vi.fn((): LoginItemSettingsView => ({
      openAtLogin: false,
      ...answer,
    })),
    setLoginItemSettings: vi.fn(),
  };
  const result: OpenAtLoginDeps = { app, platform, execPath: EXEC_PATH };
  return { app, deps: result };
}

describe('isOpenAtLoginSupported', () => {
  it('supports packaged macOS and Windows builds only', () => {
    expect(isOpenAtLoginSupported(deps('darwin').deps)).toBe(true);
    expect(isOpenAtLoginSupported(deps('win32').deps)).toBe(true);
    expect(isOpenAtLoginSupported(deps('linux').deps)).toBe(false);
    expect(isOpenAtLoginSupported(deps('darwin', {}, false).deps)).toBe(false);
    expect(isOpenAtLoginSupported(deps('win32', {}, false).deps)).toBe(false);
  });
});

describe('readOpenAtLogin', () => {
  it('Linux and unpackaged builds: unsupported, without asking the OS', () => {
    for (const { app, deps: d } of [
      deps('linux', { openAtLogin: true }),
      deps('darwin', { openAtLogin: true }, false),
    ]) {
      expect(readOpenAtLogin(d)).toEqual({
        supported: false,
        enabled: false,
        requires_approval: false,
      });
      expect(app.getLoginItemSettings).not.toHaveBeenCalled();
    }
  });

  it('macOS: reads the app login item with no Windows arguments', () => {
    const { app, deps: d } = deps('darwin', {
      openAtLogin: true,
      status: 'enabled',
    });
    expect(readOpenAtLogin(d)).toEqual({
      supported: true,
      enabled: true,
      requires_approval: false,
    });
    expect(app.getLoginItemSettings).toHaveBeenCalledWith();
  });

  it('macOS: not registered reads off', () => {
    const { deps: d } = deps('darwin', {
      openAtLogin: false,
      status: 'not-registered',
    });
    expect(readOpenAtLogin(d)).toEqual({
      supported: true,
      enabled: false,
      requires_approval: false,
    });
  });

  it('macOS: an item waiting for approval reads on, with the approval flag', () => {
    const { deps: d } = deps('darwin', {
      openAtLogin: false,
      status: 'requires-approval',
    });
    expect(readOpenAtLogin(d)).toEqual({
      supported: true,
      enabled: true,
      requires_approval: true,
    });
  });

  it('Windows: reads the Run entry for this binary with --background', () => {
    const { app, deps: d } = deps('win32', {
      openAtLogin: true,
      status: 'requires-approval',
    });
    expect(readOpenAtLogin(d)).toEqual({
      supported: true,
      enabled: true,
      requires_approval: false,
    });
    expect(app.getLoginItemSettings).toHaveBeenCalledWith(WINDOWS_QUERY);
  });

  it('Windows: an entry turned off in Task Manager reads off', () => {
    const { deps: d } = deps('win32', {
      openAtLogin: true,
      executableWillLaunchAtLogin: false,
    });
    expect(readOpenAtLogin(d)).toEqual({
      supported: true,
      enabled: false,
      requires_approval: false,
    });
  });

  it('Windows: an entry Windows will start reads on', () => {
    const { deps: d } = deps('win32', {
      openAtLogin: true,
      executableWillLaunchAtLogin: true,
    });
    expect(readOpenAtLogin(d).enabled).toBe(true);
  });
});

describe('writeOpenAtLogin', () => {
  it('unsupported: changes nothing', () => {
    const { app, deps: d } = deps('linux');
    expect(writeOpenAtLogin(true, d).supported).toBe(false);
    expect(app.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it('macOS: sets the app login item, then answers with what the OS holds', () => {
    const { app, deps: d } = deps('darwin', {
      openAtLogin: true,
      status: 'enabled',
    });
    expect(writeOpenAtLogin(true, d)).toEqual({
      supported: true,
      enabled: true,
      requires_approval: false,
    });
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({
      openAtLogin: true,
    });
    expect(app.setLoginItemSettings.mock.invocationCallOrder[0]).toBeLessThan(
      app.getLoginItemSettings.mock.invocationCallOrder[0]
    );
  });

  it('Windows: sets and reads with the same path and --background', () => {
    const { app, deps: d } = deps('win32', { openAtLogin: false });
    writeOpenAtLogin(false, d);
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({
      ...WINDOWS_QUERY,
      openAtLogin: false,
    });
    expect(app.getLoginItemSettings).toHaveBeenCalledWith(WINDOWS_QUERY);
  });

  it('an OS that refused: the answer stays off', () => {
    const { deps: d } = deps('darwin', {
      openAtLogin: false,
      status: 'not-found',
    });
    expect(writeOpenAtLogin(true, d).enabled).toBe(false);
  });
});

describe('wasOpenedAtLogin', () => {
  it('macOS: true only when the OS says this start was a login item', () => {
    expect(
      wasOpenedAtLogin(deps('darwin', { wasOpenedAtLogin: true }).deps)
    ).toBe(true);
    expect(
      wasOpenedAtLogin(deps('darwin', { wasOpenedAtLogin: false }).deps)
    ).toBe(false);
    expect(wasOpenedAtLogin(deps('darwin').deps)).toBe(false);
  });

  it('other platforms: false, without asking the OS', () => {
    const { app, deps: d } = deps('win32', { wasOpenedAtLogin: true });
    expect(wasOpenedAtLogin(d)).toBe(false);
    expect(app.getLoginItemSettings).not.toHaveBeenCalled();
  });

  it('an unreadable login item never hides the window', () => {
    const { app, deps: d } = deps('darwin');
    app.getLoginItemSettings.mockImplementation(() => {
      throw new Error('login items unavailable');
    });
    expect(wasOpenedAtLogin(d)).toBe(false);
  });
});
