/**
 * Simplified Architecture Integration Tests
 * Tests the new unified IPC handler system and simplified service architecture
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { ipcMain, BrowserWindow } from 'electron';
import { registerAllHandlers, cleanupHandlers } from '../../src/electron/handlers/unifiedHandlers';
import { initializeServices, getServices, shutdownServices } from '../../src/electron/serviceManager';
import { Services } from '../../src/types/serviceManager';

// Mock Electron components
const mockWindow = {
  webContents: {
    send: vi.fn(),
  },
  isDestroyed: () => false,
} as unknown as BrowserWindow;

const mockServices = {
  contactService: {
    getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getById: vi.fn().mockResolvedValue({ success: true, data: null }),
    create: vi.fn().mockResolvedValue({ success: true, data: { id: '123' } }),
    update: vi.fn().mockResolvedValue({ success: true, data: { id: '123' } }),
    delete: vi.fn().mockResolvedValue({ success: true }),
    search: vi.fn().mockResolvedValue({ success: true, data: [] }),
  },
  companyService: {
    getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getById: vi.fn().mockResolvedValue({ success: true, data: null }),
    create: vi.fn().mockResolvedValue({ success: true, data: { id: '456' } }),
    update: vi.fn().mockResolvedValue({ success: true, data: { id: '456' } }),
    delete: vi.fn().mockResolvedValue({ success: true }),
    search: vi.fn().mockResolvedValue({ success: true, data: [] }),
  },
  settingsService: {
    getSettings: vi.fn().mockResolvedValue({ theme: 'dark' }),
    saveSettings: vi.fn().mockResolvedValue(true),
  },
  userService: {
    getCurrentUser: vi.fn().mockResolvedValue({ success: true, data: { id: '1', name: 'Test User' } }),
    updateProfile: vi.fn().mockResolvedValue({ success: true }),
    getOnboardingStatus: vi.fn().mockResolvedValue({ completed: false }),
    updateOnboardingStatus: vi.fn().mockResolvedValue({ success: true }),
  },
  aiService: {
    generateText: vi.fn().mockResolvedValue({ success: true, text: 'Generated text' }),
  },
} as unknown as Services;

describe('Simplified Architecture Integration Tests', () => {
  let handlerRegistered = false;

  beforeAll(() => {
    // Mock ipcMain.handle for testing
    vi.mock('electron', () => ({
      ipcMain: {
        handle: vi.fn(),
        removeHandler: vi.fn(),
      },
      shell: {
        openExternal: vi.fn().mockResolvedValue(true),
      },
    }));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    if (!handlerRegistered) {
      registerAllHandlers(mockServices, mockWindow);
      handlerRegistered = true;
    }
  });

  afterAll(() => {
    cleanupHandlers();
  });

  describe('Unified IPC Handler Registration', () => {
    it('should register all core handlers without errors', () => {
      expect(() => {
        registerAllHandlers(mockServices, mockWindow);
      }).not.toThrow();

      expect(ipcMain.handle).toHaveBeenCalledWith('query', expect.any(Function));
      expect(ipcMain.handle).toHaveBeenCalledWith('settings:get', expect.any(Function));
      expect(ipcMain.handle).toHaveBeenCalledWith('settings:update', expect.any(Function));
      expect(ipcMain.handle).toHaveBeenCalledWith('ai:generate', expect.any(Function));
      expect(ipcMain.handle).toHaveBeenCalledWith('system:info', expect.any(Function));
      expect(ipcMain.handle).toHaveBeenCalledWith('system:openExternal', expect.any(Function));
    });

    it('should handle missing services gracefully', () => {
      const partialServices = {} as Services;
      expect(() => {
        registerAllHandlers(partialServices, mockWindow);
      }).not.toThrow();
    });
  });

  describe('Universal Query Handler', () => {
    it('should handle contact operations', async () => {
      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      // Test contact getAll
      const result = await queryHandler(null, {
        entity: 'contact',
        operation: 'getAll'
      });
      expect(result).toEqual({ success: true, data: [] });
      expect(mockServices.contactService?.getAll).toHaveBeenCalled();

      // Test contact create
      const createResult = await queryHandler(null, {
        entity: 'contact',
        operation: 'create',
        data: { firstName: 'John', lastName: 'Doe' }
      });
      expect(createResult).toEqual({ success: true, data: { id: '123' } });
    });

    it('should handle company operations', async () => {
      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      const result = await queryHandler(null, {
        entity: 'company',
        operation: 'getAll'
      });
      expect(result).toEqual({ success: true, data: [] });
      expect(mockServices.companyService?.getAll).toHaveBeenCalled();
    });

    it('should handle user operations', async () => {
      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      const result = await queryHandler(null, {
        entity: 'user',
        operation: 'getCurrent'
      });
      expect(result).toEqual({ success: true, data: { id: '1', name: 'Test User' } });
    });

    it('should handle invalid entity types', async () => {
      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      const result = await queryHandler(null, {
        entity: 'invalid',
        operation: 'getAll'
      });
      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown entity type');
    });

    it('should validate required parameters', async () => {
      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      // Test missing ID for getById
      const result = await queryHandler(null, {
        entity: 'contact',
        operation: 'getById'
        // Missing id parameter
      });
      expect(result.success).toBe(false);
      expect(result.error).toContain('ID required');
    });
  });

  describe('Settings Handlers', () => {
    it('should get settings', async () => {
      const settingsHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'settings:get')?.[1];

      if (!settingsHandler) throw new Error('Settings get handler not found');

      const result = await settingsHandler(null);
      expect(result).toEqual({ theme: 'dark' });
    });

    it('should update settings', async () => {
      const updateHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'settings:update')?.[1];

      if (!updateHandler) throw new Error('Settings update handler not found');

      const result = await updateHandler(null, { theme: 'light' });
      expect(result).toBe(true);
      expect(mockServices.settingsService?.saveSettings).toHaveBeenCalledWith({ theme: 'light' });
    });
  });

  describe('AI Handlers', () => {
    it('should generate text', async () => {
      const aiHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'ai:generate')?.[1];

      if (!aiHandler) throw new Error('AI generate handler not found');

      const result = await aiHandler(null, 'Test prompt', { temperature: 0.7 });
      expect(result).toEqual({ success: true, text: 'Generated text' });
      expect(mockServices.aiService?.generateText).toHaveBeenCalledWith('Test prompt', { temperature: 0.7 });
    });

    it('should handle AI service errors', async () => {
      // Mock AI service to throw error
      mockServices.aiService!.generateText = vi.fn().mockRejectedValue(new Error('AI error'));

      const aiHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'ai:generate')?.[1];

      if (!aiHandler) throw new Error('AI generate handler not found');

      const result = await aiHandler(null, 'Test prompt');
      expect(result.success).toBe(false);
      expect(result.error).toContain('AI error');
    });
  });

  describe('System Handlers', () => {
    it('should get system info', async () => {
      const systemHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'system:info')?.[1];

      if (!systemHandler) throw new Error('System info handler not found');

      const result = await systemHandler(null);
      expect(result).toHaveProperty('platform');
      expect(result).toHaveProperty('isDev');
    });

    it('should open external URLs', async () => {
      const externalHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'system:openExternal')?.[1];

      if (!externalHandler) throw new Error('External handler not found');

      const result = await externalHandler(null, 'https://example.com');
      expect(result).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle service method errors gracefully', async () => {
      // Mock contactService to throw an error
      mockServices.contactService!.getAll = vi.fn().mockRejectedValue(new Error('Database error'));

      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      const result = await queryHandler(null, {
        entity: 'contact',
        operation: 'getAll'
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });

    it('should handle missing service gracefully', async () => {
      const servicesWithoutContact = { ...mockServices, contactService: null } as unknown as Services;

      // Re-register handlers without contact service
      registerAllHandlers(servicesWithoutContact, mockWindow);

      const queryHandler = vi.mocked(ipcMain.handle).mock.calls
        .find(call => call[0] === 'query')?.[1];

      if (!queryHandler) throw new Error('Query handler not found');

      const result = await queryHandler(null, {
        entity: 'contact',
        operation: 'getAll'
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact service not available');
    });
  });

  describe('Handler Cleanup', () => {
    it('should cleanup handlers without errors', () => {
      expect(() => {
        cleanupHandlers();
      }).not.toThrow();

      const expectedChannels = ['query', 'settings:get', 'settings:update', 'ai:generate', 'system:info', 'system:openExternal'];
      expectedChannels.forEach(channel => {
        expect(ipcMain.removeHandler).toHaveBeenCalledWith(channel);
      });
    });
  });
});