// SPDX-License-Identifier: EUPL-1.2
/**
 * v2.1.1 opened on a white window because the renderer crashed at start, and
 * main.log showed a healthy launch. The main window must log that crash.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type GoneHandler = (
  event: unknown,
  details: { reason: string; exitCode: number }
) => void;

const captured = vi.hoisted(() => ({
  handlers: new Map<string, unknown>(),
  error: vi.fn(),
}));

vi.mock('electron', () => {
  class BrowserWindow {
    webContents = {
      on: (event: string, handler: unknown) => {
        captured.handlers.set(event, handler);
      },
      openDevTools: vi.fn(),
      setWindowOpenHandler: vi.fn(),
    };
    loadURL = vi.fn();
    loadFile = vi.fn();
    on = vi.fn();
  }
  return {
    app: { isPackaged: true, getAppPath: () => process.cwd() },
    BrowserWindow,
    dialog: { showErrorBox: vi.fn() },
    session: {
      defaultSession: { webRequest: { onHeadersReceived: vi.fn() } },
    },
    shell: { openExternal: vi.fn() },
  };
});

vi.mock('node:fs', () => {
  const fsMock = { existsSync: () => true };
  return { default: fsMock, ...fsMock };
});

vi.mock('../../../src/electron/security/networkGuard', () => ({
  installSessionGuard: vi.fn(),
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    error: captured.error,
  },
}));

describe('main window process crash', () => {
  beforeAll(async () => {
    const { createWindow } =
      await import('../../../src/electron/windowManager');
    createWindow({ show: false });
  });

  beforeEach(() => {
    captured.error.mockClear();
  });

  const gone = (reason: string, exitCode: number) =>
    (captured.handlers.get('render-process-gone') as GoneHandler)(
      {},
      { reason, exitCode }
    );

  it('logs the reason and exit code', () => {
    gone('crashed', 5);

    expect(captured.error).toHaveBeenCalledWith(
      'Main window process stopped unexpectedly',
      { reason: 'crashed', exitCode: 5 }
    );
  });

  it('stays quiet on a clean exit', () => {
    gone('clean-exit', 0);

    expect(captured.error).not.toHaveBeenCalled();
  });
});
