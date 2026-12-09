/**
 * Preload API Integration Tests
 * Tests the Knowledge Graph window.kg interface and IPC communication
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock ipcRenderer for testing
const mockIpcRenderer = {
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
  removeAllListeners: vi.fn(),
};

// Mock contextBridge
const mockContextBridge = {
  exposeInMainWorld: vi.fn(),
};

// Setup mocks
vi.mock('electron', () => ({
  contextBridge: mockContextBridge,
  ipcRenderer: mockIpcRenderer,
  // Under the node-db lane's shared module registry (isolate: false), this
  // per-file mock is what ANY later-loaded module sees. electronLogger.ts
  // dereferences app.isReady() at import — a partial mock without `app`
  // poisons every subsequent suite that imports the logger. isReady: false
  // keeps the logger on its safe no-file-transport branch.
  app: {
    isPackaged: false,
    isReady: vi.fn(() => false),
    getPath: vi.fn(() => '/mock-path'),
  },
}));

describe('Preload API Integration Tests', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // Import preload script to register API
    await import('../../src/main/preload.ts');
  });

  afterEach(() => {
    vi.resetModules();
  });

  /** Helper to get the 'kg' API object from contextBridge mock */
  function getKgApi(): any {
    const kgCall = mockContextBridge.exposeInMainWorld.mock.calls.find(
      (call: any[]) => call[0] === 'kg'
    );
    expect(kgCall).toBeDefined();
    return kgCall![1];
  }

  describe('API Registration', () => {
    it('should expose KG API in main world', () => {
      expect(mockContextBridge.exposeInMainWorld).toHaveBeenCalledWith(
        'kg',
        expect.objectContaining({
          entity: expect.any(Object),
          relation: expect.any(Object),
          search: expect.any(Object),
          workflow: expect.any(Object),
          intelligence: expect.any(Object),
          settings: expect.any(Object),
          user: expect.any(Object),
          on: expect.any(Function),
          off: expect.any(Function),
        })
      );
    });

    it('should expose electron platform info', () => {
      expect(mockContextBridge.exposeInMainWorld).toHaveBeenCalledWith(
        'electron',
        expect.objectContaining({
          platform: expect.any(String),
        })
      );
    });

    it('should provide all required sub-APIs', () => {
      const kg = getKgApi();

      // Core sub-APIs
      expect(kg.entity).toBeDefined();
      expect(kg.relation).toBeDefined();
      expect(kg.search).toBeDefined();
      expect(kg.workflow).toBeDefined();
      expect(kg.intelligence).toBeDefined();
      expect(kg.settings).toBeDefined();
      expect(kg.user).toBeDefined();

      // Feature sub-APIs
      expect(kg.duplicate).toBeDefined();
      expect(kg.merge).toBeDefined();
      expect(kg.contact).toBeDefined();
      expect(kg.navigation).toBeDefined();
      expect(kg.bookmark).toBeDefined();
      expect(kg.version).toBeDefined();

      // System and invoke
      expect(kg.isServicesReady).toBeDefined();
      expect(kg.invoke).toBeDefined();
      expect(kg.query).toBeDefined();

      // Event handling
      expect(kg.on).toBeDefined();
      expect(kg.off).toBeDefined();
      expect(kg.removeAllListeners).toBeDefined();
    });
  });

  describe('Entity API', () => {
    it('should invoke entity operations with correct IPC channels', () => {
      const kg = getKgApi();

      // entity.create
      kg.entity.create({ type: 'Contact', data: { first_name: 'John' } });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:entity:create', {
        type: 'Contact',
        data: { first_name: 'John' },
      });

      mockIpcRenderer.invoke.mockClear();

      // entity.get
      kg.entity.get({ id: '123' });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:entity:get', {
        id: '123',
      });

      mockIpcRenderer.invoke.mockClear();

      // entity.update
      kg.entity.update({ id: '123', updates: { first_name: 'Jane' } });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:entity:update', {
        id: '123',
        data: { first_name: 'Jane' },
      });

      mockIpcRenderer.invoke.mockClear();

      // entity.delete
      kg.entity.delete({ id: '123' });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:entity:delete', {
        id: '123',
      });
    });

    it('should invoke entity query and search operations', () => {
      const kg = getKgApi();

      // entity.getByType
      kg.entity.getByType({ type: 'Contact', limit: 10 });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:entity:getByType',
        { type: 'Contact', limit: 10 }
      );

      mockIpcRenderer.invoke.mockClear();

      // entity.query
      kg.entity.query({ type: 'Contact', limit: 50 });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:entity:query', {
        type: 'Contact',
        limit: 50,
      });
    });
  });

  describe('Relation API', () => {
    it('should invoke relation operations with correct IPC channels', () => {
      const kg = getKgApi();

      // relation.create
      kg.relation.create({
        from: 'entity-1',
        to: 'entity-2',
        type: 'has_email',
        properties: { is_primary: true },
      });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:relation:create',
        {
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          relation_type: 'has_email',
          properties: { is_primary: true },
        }
      );

      mockIpcRenderer.invoke.mockClear();

      // relation.get
      kg.relation.get('rel-123');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:relation:get', {
        id: 'rel-123',
      });

      mockIpcRenderer.invoke.mockClear();

      // relation.delete
      kg.relation.delete('rel-123');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:relation:delete',
        { id: 'rel-123' }
      );
    });

    it('should invoke relation traversal operations', () => {
      const kg = getKgApi();

      // relation.traverse
      kg.relation.traverse('entity-1', { depth: 2 });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:relation:traverse',
        { entity_id: 'entity-1', depth: 2 }
      );

      mockIpcRenderer.invoke.mockClear();

      // relation.network
      kg.relation.network('entity-1', 3);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:relation:network',
        { entity_id: 'entity-1', depth: 3 }
      );
    });
  });

  describe('Search API', () => {
    it('should invoke search operations with correct IPC channels', () => {
      const kg = getKgApi();

      // search.semantic
      kg.search.semantic('John Doe', { limit: 10 });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:search:semantic',
        { query: 'John Doe', limit: 10 }
      );

      mockIpcRenderer.invoke.mockClear();

      // search.byEmail
      kg.search.byEmail('john@example.com');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:search:byEmail', {
        email: 'john@example.com',
      });

      mockIpcRenderer.invoke.mockClear();

      // search.byPhone
      kg.search.byPhone('+1234567890');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:search:byPhone', {
        phone: '+1234567890',
      });
    });
  });

  describe('Workflow API', () => {
    it('should invoke workflow operations', () => {
      const kg = getKgApi();

      // workflow.createContact
      const contactData = { first_name: 'John', last_name: 'Doe' };
      kg.workflow.createContact({ data: contactData });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:workflow:createContact',
        { contact_data: contactData }
      );

      mockIpcRenderer.invoke.mockClear();

      // workflow.mergeEntities
      kg.workflow.mergeEntities({
        primaryEntityId: 'id-1',
        duplicateEntityIds: ['id-2', 'id-3'],
      });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:workflow:mergeEntities',
        { primary_entity_id: 'id-1', duplicate_entity_ids: ['id-2', 'id-3'] }
      );
    });
  });

  describe('Settings API', () => {
    it('should invoke settings operations', () => {
      const kg = getKgApi();

      // settings.get
      kg.settings.get('theme');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:settings:get', {
        key: 'theme',
      });

      mockIpcRenderer.invoke.mockClear();

      // settings.set
      kg.settings.set('theme', 'dark');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:settings:set', {
        key: 'theme',
        value: 'dark',
      });

      mockIpcRenderer.invoke.mockClear();

      // settings.getAll
      kg.settings.getAll();
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:settings:getAll');

      mockIpcRenderer.invoke.mockClear();

      // settings.update
      const settings = { theme: 'dark' };
      kg.settings.update(settings);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:settings:update',
        settings
      );
    });
  });

  describe('Intelligence API', () => {
    it('should invoke AI operations', () => {
      const kg = getKgApi();

      // intelligence.generateText
      const prompt = 'Test prompt';
      const options = { temperature: 0.7 };
      kg.intelligence.generateText(prompt, options);
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:intelligence:generateText',
        { prompt, options }
      );

      mockIpcRenderer.invoke.mockClear();

      // intelligence.generateEmbedding
      kg.intelligence.generateEmbedding('some text');
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith(
        'kg:intelligence:generateEmbedding',
        { text: 'some text' }
      );
    });
  });

  describe('Invoke Security', () => {
    it('should allow whitelisted channels', () => {
      const kg = getKgApi();

      kg.invoke('kg:entity:create', { type: 'Contact' });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('kg:entity:create', {
        type: 'Contact',
      });
    });

    it('should block non-whitelisted channels', async () => {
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

  describe('Event Handling', () => {
    it('should register valid event listeners', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      const validEvents = [
        'sync-progress',
        'import-progress',
        'services-ready',
        'update-available',
        'data-changed',
      ];

      validEvents.forEach((event) => {
        mockIpcRenderer.on.mockClear();
        const unsubscribe = kg.on(event, callback);

        expect(mockIpcRenderer.on).toHaveBeenCalledWith(
          event,
          expect.any(Function)
        );
        expect(typeof unsubscribe).toBe('function');
      });
    });

    it('should reject invalid event channels', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const unsubscribe = kg.on('invalid-channel', callback);

      expect(consoleSpy).toHaveBeenCalledWith(
        '[PRELOAD-WARN] Invalid event channel: invalid-channel'
      );
      expect(mockIpcRenderer.on).not.toHaveBeenCalled();
      expect(typeof unsubscribe).toBe('function'); // Should return noop function

      consoleSpy.mockRestore();
    });

    it('should provide unsubscribe functionality', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      const unsubscribe = kg.on('services-ready', callback);

      // Call unsubscribe
      unsubscribe();

      expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith(
        'services-ready',
        expect.any(Function)
      );
    });

    it('should handle event callbacks correctly', () => {
      const kg = getKgApi();

      const callback = vi.fn();
      kg.on('services-ready', callback);

      // Get the registered listener function
      const listenerCall = mockIpcRenderer.on.mock.calls.find(
        (call: any[]) => call[0] === 'services-ready'
      );
      const listener = listenerCall[1];

      // Simulate event with data
      const mockEvent = { sender: {} };
      const eventData = { status: 'ready' };
      listener(mockEvent, eventData);

      expect(callback).toHaveBeenCalledWith(eventData);
    });
  });

  describe('Logging Integration', () => {
    it('should log successful preload initialization', async () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      // Re-import to trigger logging
      vi.resetModules();
      await import('../../src/main/preload.ts');

      expect(consoleSpy).toHaveBeenCalledWith(
        '[PRELOAD-INFO] Knowledge Graph preload API loaded'
      );

      consoleSpy.mockRestore();
    });
  });
});
