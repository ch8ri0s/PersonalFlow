// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1282 contract: the main window's `setWindowOpenHandler` (reached by
 * `window.open` and `target="_blank"` links: company websites, meeting links)
 * hands a link to the user's browser only when the shared externalUrlPolicy
 * allows it, and never opens a new Electron window.
 *
 * Drives the real `createWindow` with Electron mocked, captures the handler
 * it installs, and calls it the way Chromium does.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

type OpenHandler = (details: { url: string }) => { action: string };

const captured = vi.hoisted(() => ({
  openHandler: undefined as OpenHandler | undefined,
  openExternal: vi.fn(async () => undefined),
}));

vi.mock('electron', () => {
  class BrowserWindow {
    webContents = {
      on: vi.fn(),
      openDevTools: vi.fn(),
      setWindowOpenHandler: (handler: OpenHandler) => {
        captured.openHandler = handler;
      },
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
    shell: { openExternal: captured.openExternal },
  };
});

vi.mock('node:fs', () => {
  const fsMock = { existsSync: () => true };
  return { default: fsMock, ...fsMock };
});

vi.mock('../../../src/electron/security/networkGuard', () => ({
  installSessionGuard: vi.fn(),
}));

describe('main window open handler (DW-1282 contract)', () => {
  beforeAll(async () => {
    const { createWindow } =
      await import('../../../src/electron/windowManager');
    createWindow({ show: false });
    expect(captured.openHandler).toBeTypeOf('function');
  });

  beforeEach(() => {
    captured.openExternal.mockClear();
  });

  const open = (url: string) => captured.openHandler!({ url });

  it.each([
    ['https://www.acme.ch/', 'https://www.acme.ch/'],
    ['http://acme.example/about', 'http://acme.example/about'],
    ['HTTPS://Zoom.US/j/123?pwd=x', 'https://zoom.us/j/123?pwd=x'],
  ])('opens %s in the browser and denies the window', (url, href) => {
    expect(open(url)).toEqual({ action: 'deny' });
    expect(captured.openExternal).toHaveBeenCalledTimes(1);
    expect(captured.openExternal).toHaveBeenCalledWith(href);
  });

  it('denies the window and does not throw when the browser call fails', async () => {
    captured.openExternal.mockRejectedValueOnce(new Error('no handler'));
    expect(open('https://www.acme.ch/')).toEqual({ action: 'deny' });
    // Let the rejected promise settle: it is caught and logged, not unhandled.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(captured.openExternal).toHaveBeenCalledTimes(1);
  });

  it.each([
    'https://www.linkedin.com@evil.com/',
    'https://user:secret@acme.ch/',
    'http://127.0.0.1:3000/',
    'http://0x7f000001/',
    'http://[::1]/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'mailto:someone@example.com',
    'not a url',
  ])('refuses %s: nothing opens and the window is denied', (url) => {
    expect(open(url)).toEqual({ action: 'deny' });
    expect(captured.openExternal).not.toHaveBeenCalled();
  });
});
