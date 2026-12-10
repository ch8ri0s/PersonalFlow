// SPDX-License-Identifier: EUPL-1.2
/**
 * One in-process `electron` for the IPC contract sweep: the main side
 * (`ipcMain.handle`) and the renderer side (`contextBridge` +
 * `ipcRenderer.invoke`) share it, so a renderer invoke reaches the very
 * wrapper the real `IPCHandlerFactory` registered.
 *
 * Wire it from the test file (vi.mock is hoisted per file):
 *
 *   vi.mock('electron', async () => import('./electronMock'));
 */
import { vi } from 'vitest';

export type MainHandler = (event: unknown, ...args: unknown[]) => unknown;

/** Every `ipcMain.handle` registration, last one wins (like Electron). */
export const mainHandlers = new Map<string, MainHandler>();

/** What the preload passed to `ipcRenderer.invoke`, in call order. */
export const invokeLog: Array<{
  channel: string;
  args: unknown[];
  /** The main wrapper's answer, or the rejection Electron would raise. */
  response?: Promise<unknown>;
}> = [];

/** `contextBridge.exposeInMainWorld` captures (`kg`, `electron`). */
export const exposed: Record<string, unknown> = {};

const fakeEvent = {
  sender: { id: 1, send: () => undefined, isDestroyed: () => false },
  frameId: 1,
  processId: 1,
};

export const ipcMain = {
  handle: vi.fn((channel: string, handler: MainHandler) => {
    mainHandlers.set(channel, handler);
  }),
  removeHandler: vi.fn((channel: string) => {
    mainHandlers.delete(channel);
  }),
  removeAllListeners: vi.fn(),
  on: vi.fn(),
};

export const ipcRenderer = {
  invoke: vi.fn((channel: string, ...args: unknown[]) => {
    const handler = mainHandlers.get(channel);
    const response = handler
      ? Promise.resolve().then(() => handler(fakeEvent, ...args))
      : Promise.reject(
          // Electron's own wording, which createIPCClient keys off.
          new Error(
            `Error invoking remote method '${channel}': Error: No handler registered for '${channel}'`
          )
        );
    invokeLog.push({ channel, args, response });
    return response;
  }),
  on: vi.fn(),
  removeListener: vi.fn(),
  removeAllListeners: vi.fn(),
  send: vi.fn(),
};

export const contextBridge = {
  exposeInMainWorld: (key: string, api: unknown) => {
    exposed[key] = api;
  },
};

export const BrowserWindow = Object.assign(vi.fn(), {
  getAllWindows: () => [],
});
export const WebContentsView = vi.fn();
export const app = {
  isPackaged: false,
  getVersion: vi.fn(() => '1.0.0'),
  getPath: vi.fn(() => '/tmp'),
  getAppPath: vi.fn(() => '/tmp'),
  getName: vi.fn(() => 'PersonalFlow'),
  isReady: vi.fn(() => false),
  whenReady: vi.fn().mockResolvedValue(undefined),
  quit: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
  removeListener: vi.fn(),
  // Plugin onLoad paths (OAuth redirect handler) register the app scheme.
  setAsDefaultProtocolClient: vi.fn(() => true),
  isDefaultProtocolClient: vi.fn(() => false),
  removeAsDefaultProtocolClient: vi.fn(() => true),
  requestSingleInstanceLock: vi.fn(() => true),
};
export const safeStorage = {
  isEncryptionAvailable: vi.fn().mockReturnValue(false),
  encryptString: vi.fn(),
  decryptString: vi.fn(),
  getSelectedStorageBackend: vi.fn().mockReturnValue('unknown'),
};
export const shell = { openExternal: vi.fn(), openPath: vi.fn() };
export const dialog = {
  showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
  showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
  showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
  showErrorBox: vi.fn(),
};
export const session = { fromPartition: vi.fn(() => ({})) };
export const nativeTheme = { shouldUseDarkColors: false, on: vi.fn() };
export const clipboard = { writeText: vi.fn(), readText: vi.fn(() => '') };

export default {
  ipcMain,
  ipcRenderer,
  contextBridge,
  BrowserWindow,
  WebContentsView,
  app,
  safeStorage,
  shell,
  dialog,
  session,
  nativeTheme,
  clipboard,
};
