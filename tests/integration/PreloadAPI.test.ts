/**
 * Preload API Integration Tests
 * Tests the simplified window.api interface and IPC communication
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock ipcRenderer for testing
const mockIpcRenderer = {
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
};

// Mock contextBridge
const mockContextBridge = {
  exposeInMainWorld: vi.fn(),
};

// Setup mocks
vi.mock('electron', () => ({
  contextBridge: mockContextBridge,
  ipcRenderer: mockIpcRenderer,
}));

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Preload API Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Import preload script to register API
    require('../../src/main/preload.ts');
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('API Registration', () => {
    it('should expose API in main world', () => {
      expect(mockContextBridge.exposeInMainWorld).toHaveBeenCalledWith(
        'api',
        expect.objectContaining({
          query: expect.any(Function),
          getContacts: expect.any(Function),
          getContactById: expect.any(Function),
          createContact: expect.any(Function),
          updateContact: expect.any(Function),
          deleteContact: expect.any(Function),
          getSettings: expect.any(Function),
          updateSettings: expect.any(Function),
          generateText: expect.any(Function),
          getAppInfo: expect.any(Function),
          openExternal: expect.any(Function),
          on: expect.any(Function),
        })
      );
    });

    it('should provide all required methods', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      // Core methods
      expect(api.query).toBeDefined();
      expect(api.getContacts).toBeDefined();
      expect(api.getContactById).toBeDefined();
      expect(api.createContact).toBeDefined();
      expect(api.updateContact).toBeDefined();
      expect(api.deleteContact).toBeDefined();

      // Settings methods
      expect(api.getSettings).toBeDefined();
      expect(api.updateSettings).toBeDefined();

      // AI methods
      expect(api.generateText).toBeDefined();

      // System methods
      expect(api.getAppInfo).toBeDefined();
      expect(api.openExternal).toBeDefined();

      // Event handling
      expect(api.on).toBeDefined();
    });
  });

  describe('Universal Query Method', () => {
    it('should invoke query with correct parameters', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      const params = { entity: 'contact', operation: 'getAll' };
      api.query(params);

      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('query', params);
    });
  });

  describe('Contact Convenience Methods', () => {
    it('should call query with correct contact parameters', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      // Test getContacts
      api.getContacts();
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('query', {
        entity: 'contact',
        operation: 'getAll',
      });

      // Test getContactById
      api.getContactById('123');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('query', {
        entity: 'contact',
        operation: 'getById',
        id: '123',
      });

      // Test createContact
      const contactData = { firstName: 'John', lastName: 'Doe' };
      api.createContact(contactData);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('query', {
        entity: 'contact',
        operation: 'create',
        data: contactData,
      });

      // Test updateContact
      const updateData = { firstName: 'Jane' };
      api.updateContact('123', updateData);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('query', {
        entity: 'contact',
        operation: 'update',
        id: '123',
        data: updateData,
      });

      // Test deleteContact
      api.deleteContact('123');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('query', {
        entity: 'contact',
        operation: 'delete',
        id: '123',
      });
    });
  });

  describe('Settings Methods', () => {
    it('should call settings handlers', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      // Test getSettings
      api.getSettings();
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('settings:get');

      // Test updateSettings
      const settings = { theme: 'dark' };
      api.updateSettings(settings);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'settings:update',
        settings
      );
    });
  });

  describe('AI Methods', () => {
    it('should call AI handlers', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      // Test generateText with options
      const prompt = 'Test prompt';
      const options = { temperature: 0.7 };
      api.generateText(prompt, options);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'ai:generate',
        prompt,
        options
      );

      // Test generateText without options
      api.generateText(prompt);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'ai:generate',
        prompt,
        undefined
      );
    });
  });

  describe('System Methods', () => {
    it('should call system handlers', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      // Test getAppInfo
      api.getAppInfo();
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('system:info');

      // Test openExternal
      const url = 'https://example.com';
      api.openExternal(url);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'system:openExternal',
        url
      );
    });
  });

  describe('Event Handling', () => {
    it('should register valid event listeners', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      const callback = vi.fn();
      const validEvents = [
        'sync-progress',
        'import-progress',
        'services-ready',
        'update-available',
        'data-changed',
      ];

      validEvents.forEach((event) => {
        const unsubscribe = api.on(event, callback);

        expect(mockIpcRenderer.on).toHaveBeenCalledWith(
          event,
          expect.any(Function)
        );
        expect(typeof unsubscribe).toBe('function');
      });
    });

    it('should reject invalid event channels', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      const callback = vi.fn();
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const unsubscribe = api.on('invalid-channel', callback);

      expect(consoleSpy).toHaveBeenCalledWith(
        '[PRELOAD-WARN] Invalid event channel: invalid-channel'
      );
      expect(mockIpcRenderer.on).not.toHaveBeenCalled();
      expect(typeof unsubscribe).toBe('function'); // Should return noop function

      consoleSpy.mockRestore();
    });

    it('should provide unsubscribe functionality', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      const callback = vi.fn();
      const unsubscribe = api.on('services-ready', callback);

      // Call unsubscribe
      unsubscribe();

      expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith(
        'services-ready',
        expect.any(Function)
      );
    });

    it('should handle event callbacks correctly', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      const callback = vi.fn();
      api.on('services-ready', callback);

      // Get the registered listener function
      const listenerCall = mockIpcRenderer.on.mock.calls.find(
        (call) => call[0] === 'services-ready'
      );
      const listener = listenerCall[1];

      // Simulate event with data
      const mockEvent = { sender: {} };
      const eventData = { status: 'ready' };
      listener(mockEvent, eventData);

      expect(callback).toHaveBeenCalledWith(eventData);
    });
  });

  describe('API Type Safety', () => {
    it('should handle undefined/null parameters gracefully', () => {
      const apiCall = mockContextBridge.exposeInMainWorld.mock.calls[0];
      const api = apiCall[1];

      expect(() => {
        api.query(null);
        api.getContactById(null);
        api.createContact(null);
        api.updateContact(null, null);
        api.deleteContact(null);
        api.updateSettings(null);
        api.generateText(null);
        api.openExternal(null);
      }).not.toThrow();
    });
  });

  describe('Logging Integration', () => {
    it('should log successful preload initialization', () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      // Re-import to trigger logging
      vi.resetModules();
      require('../../src/main/preload.ts');

      expect(consoleSpy).toHaveBeenCalledWith(
        '[PRELOAD-INFO] Simplified preload API loaded'
      );

      consoleSpy.mockRestore();
    });
  });
});
