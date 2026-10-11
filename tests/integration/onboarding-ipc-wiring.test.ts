/**
 * Onboarding IPC Wiring Integration Tests
 *
 * Validates that the Gmail onboarding and manual contact creation paths
 * are correctly wired through the preload API to the right IPC channels.
 *
 * Tests the full chain: Component API call → preload API → ipcRenderer.invoke(channel)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock ipcRenderer
const mockIpcRenderer = {
  invoke: vi.fn().mockResolvedValue({ success: true }),
  on: vi.fn(),
  removeListener: vi.fn(),
  removeAllListeners: vi.fn(),
};

// Mock contextBridge
const mockContextBridge = {
  exposeInMainWorld: vi.fn(),
};

vi.mock('electron', () => ({
  contextBridge: mockContextBridge,
  ipcRenderer: mockIpcRenderer,
  // Complete-enough app export: under isolate:false this per-file mock is
  // shared registry-wide, and electronLogger.ts calls app.isReady() at
  // import (see PreloadAPI.test.ts for the full story).
  app: {
    isPackaged: false,
    isReady: vi.fn(() => false),
    getPath: vi.fn(() => '/mock-path'),
  },
}));

/** Helper to get the 'kg' API object from contextBridge mock */
function getKgApi(): any {
  const kgCall = mockContextBridge.exposeInMainWorld.mock.calls.find(
    (call: any[]) => call[0] === 'kg'
  );
  expect(kgCall).toBeDefined();
  return kgCall![1];
}

describe('Onboarding IPC Wiring', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await import('../../src/main/preload.ts');
  });

  afterEach(() => {
    vi.resetModules();
  });

  // ── Gmail Onboarding Path ────────────────────────────────────────────────

  describe('Gmail onboarding path', () => {
    it('gmail:startOAuth is routed through invoke to the correct IPC channel', async () => {
      const kg = getKgApi();

      await kg.invoke('gmail:startOAuth', {});

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:startOAuth',
        {}
      );
    });

    it('gmail:getStatus is routed through invoke to the correct IPC channel', async () => {
      const kg = getKgApi();

      await kg.invoke('gmail:getStatus', {});

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:getStatus',
        {}
      );
    });

    it('gmailScan.start invokes gmail:scan:start IPC channel', async () => {
      const kg = getKgApi();

      await kg.gmailScan.start();

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:scan:start',
        {}
      );
    });

    it('gmailScan.start passes incremental and max_emails params', async () => {
      const kg = getKgApi();

      await kg.gmailScan.start({ incremental: true, max_emails: 500 });

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('gmail:scan:start', {
        incremental: true,
        max_emails: 500,
      });
    });

    it('gmailScan.createSuggestions invokes gmail:scan:createSuggestions', async () => {
      const kg = getKgApi();

      await kg.gmailScan.createSuggestions();

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:scan:createSuggestions',
        {}
      );
    });

    it('gmailScan.onProgress subscribes to gmail:scan:progress events', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      const unsubscribe = kg.gmailScan.onProgress(callback);

      expect(mockIpcRenderer.on).toHaveBeenCalledWith(
        'gmail:scan:progress',
        expect.any(Function)
      );
      expect(typeof unsubscribe).toBe('function');
    });

    it('gmailScan.onProgress forwards event data to callback', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      kg.gmailScan.onProgress(callback);

      // Get the registered listener
      const listenerCall = mockIpcRenderer.on.mock.calls.find(
        (call: any[]) => call[0] === 'gmail:scan:progress'
      );
      const listener = listenerCall[1];

      // Simulate progress event with snake_case backend data (will be transformed to camelCase)
      const backendProgressData = {
        status: 'scanning',
        discovered_contacts: 10,
        scanned_emails: 200,
      };
      listener({}, backendProgressData);

      // Callback receives transformed camelCase data with all fields
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'scanning',
          discoveredContacts: 10,
          scannedEmails: 200,
        })
      );
    });

    it('gmailScan.onProgress unsubscribe removes listener', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      const unsubscribe = kg.gmailScan.onProgress(callback);

      unsubscribe();

      expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith(
        'gmail:scan:progress',
        expect.any(Function)
      );
    });

    it('gmailScan.cancel invokes gmail:scan:cancel', async () => {
      const kg = getKgApi();

      await kg.gmailScan.cancel();

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:scan:cancel',
        {}
      );
    });

    it('gmailScan.getProgress invokes gmail:scan:progress', async () => {
      const kg = getKgApi();

      await kg.gmailScan.getProgress();

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:scan:progress',
        {}
      );
    });

    it('full Gmail onboarding flow uses correct channel sequence', async () => {
      const kg = getKgApi();

      // Step 1: Start OAuth
      await kg.invoke('gmail:startOAuth', {});
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:startOAuth',
        {}
      );

      mockIpcRenderer.invoke.mockClear();

      // Step 2: Poll status
      await kg.invoke('gmail:getStatus', {});
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:getStatus',
        {}
      );

      mockIpcRenderer.invoke.mockClear();

      // Step 3: Start scan
      await kg.gmailScan.start();
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:scan:start',
        {}
      );

      mockIpcRenderer.invoke.mockClear();

      // Step 4: Create suggestions after scan completes
      await kg.gmailScan.createSuggestions();
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'gmail:scan:createSuggestions',
        {}
      );
    });
  });

  // ── Manual Contact Creation Path ─────────────────────────────────────────

  describe('Manual contact creation path', () => {
    it('workflow.createContact invokes kg:workflow:createContact with contact_data wrapper', async () => {
      const kg = getKgApi();

      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Acme Corp',
        job_title: 'Engineer',
      };

      await kg.workflow.createContact({ data: contactData });

      // Preload wraps params.data into { contact_data: ... } for the handler schema
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:workflow:createContact',
        { contact_data: contactData }
      );
    });

    it('workflow.createContact wraps minimal contact in contact_data', async () => {
      const kg = getKgApi();

      await kg.workflow.createContact({
        data: { first_name: 'Jane' },
      });

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:workflow:createContact',
        { contact_data: { first_name: 'Jane' } }
      );
    });

    it('workflow.createContact sends contact_data wrapper, not flat data or raw envelope', async () => {
      const kg = getKgApi();

      const payload = {
        data: {
          first_name: 'Alice',
          last_name: 'Smith',
          email: 'alice@corp.com',
        },
      };

      await kg.workflow.createContact(payload);

      // Preload wraps params.data into { contact_data: ... }
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:workflow:createContact',
        { contact_data: payload.data }
      );

      // Verify it does NOT send the raw {data: ...} envelope
      expect(mockIpcRenderer.invoke).not.toHaveBeenCalledWith(
        'kg:workflow:createContact',
        payload
      );

      // Verify it does NOT send flat data without contact_data wrapper
      expect(mockIpcRenderer.invoke).not.toHaveBeenCalledWith(
        'kg:workflow:createContact',
        payload.data
      );
    });
  });

  // ── User onboarding state API ────────────────────────────────────────────

  describe('User onboarding state API', () => {
    it('user.getOnboarding invokes kg:user:getOnboarding', async () => {
      const kg = getKgApi();

      await kg.user.getOnboarding();

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:user:getOnboarding'
      );
    });

    it('user.updateOnboarding invokes kg:user:updateOnboarding with step and completed', async () => {
      const kg = getKgApi();

      await kg.user.updateOnboarding(2, true);

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:user:updateOnboarding',
        { step: 2, completed: true }
      );
    });
  });

  // ── Security: Channel whitelisting ───────────────────────────────────────

  describe('Channel whitelisting for onboarding channels', () => {
    it('allows gmail:startOAuth through invoke', async () => {
      const kg = getKgApi();

      await expect(kg.invoke('gmail:startOAuth', {})).resolves.not.toThrow();
    });

    it('allows gmail:getStatus through invoke', async () => {
      const kg = getKgApi();

      await expect(kg.invoke('gmail:getStatus', {})).resolves.not.toThrow();
    });

    it('blocks non-whitelisted channels through invoke', async () => {
      const kg = getKgApi();
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      await expect(kg.invoke('malicious:channel')).rejects.toThrow(
        /not allowed/
      );

      consoleSpy.mockRestore();
    });
  });
});
