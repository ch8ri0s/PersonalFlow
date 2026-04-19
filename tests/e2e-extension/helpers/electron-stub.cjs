// CJS twin of electron-stub.mjs, used when electron is require()'d.
const tmp = process.env.TMPDIR || '/tmp';

const app = {
  isReady: () => true,
  whenReady: () => Promise.resolve(),
  getPath: (name) => `${tmp}/pf-ext-e2e-${name}`,
  getName: () => 'personalflow',
  getVersion: () => '0.0.0-test',
  on: () => {},
  once: () => {},
  quit: () => {},
};

const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: (s) => Buffer.from(s, 'utf-8'),
  decryptString: (b) => b.toString('utf-8'),
};

module.exports = {
  app,
  safeStorage,
  ipcMain: { on: () => {}, handle: () => {}, removeHandler: () => {} },
  ipcRenderer: { on: () => {}, send: () => {}, invoke: () => Promise.resolve() },
  BrowserWindow: class {},
  dialog: { showMessageBox: async () => ({ response: 0 }) },
  shell: { openExternal: async () => {} },
  session: { defaultSession: {} },
  contextBridge: { exposeInMainWorld: () => {} },
};
