// Stub for `electron` so the KG services can be imported from plain Node
// (Playwright runtime). The extension e2e only needs the Knowledge Graph
// side of things; Electron APIs are never actually called during a test.

// App — minimal surface used by utils/electronLogger.ts and similar.
export const app = {
  isReady: () => true,
  whenReady: () => Promise.resolve(),
  getPath: (name) => {
    // Minimal path resolution for userData / logs / etc. electron-log asks
    // for 'logs' and 'userData'.
    const tmp = process.env.TMPDIR || '/tmp';
    return `${tmp}/pf-ext-e2e-${name}`;
  },
  getName: () => 'personalflow',
  getVersion: () => '0.0.0-test',
  on: () => {},
  once: () => {},
  quit: () => {},
};

// safeStorage — used by utils/keychain.ts.
export const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: (s) => Buffer.from(s, 'utf-8'),
  decryptString: (b) => b.toString('utf-8'),
};

// Inert stubs for anything else pulled in transitively.
export const ipcMain = {
  on: () => {},
  handle: () => {},
  removeHandler: () => {},
};
export const ipcRenderer = {
  on: () => {},
  send: () => {},
  invoke: () => Promise.resolve(),
};
export const BrowserWindow = class {};
export const dialog = { showMessageBox: async () => ({ response: 0 }) };
export const shell = { openExternal: async () => {} };
export const session = { defaultSession: {} };
export const contextBridge = { exposeInMainWorld: () => {} };

export default {
  app,
  safeStorage,
  ipcMain,
  ipcRenderer,
  BrowserWindow,
  dialog,
  shell,
  session,
  contextBridge,
};
