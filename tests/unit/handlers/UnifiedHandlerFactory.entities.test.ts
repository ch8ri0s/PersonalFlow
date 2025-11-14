import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import {
  createTagHandlers,
  createSearchHandler,
  createContactSpecificHandlers,
} from '../../../src/electron/handlers/UnifiedHandlerFactory.entities';
import { logger } from '../../../src/utils/logger';

// Mock dependencies
vi.mock('../../../src/utils/logger');
vi.mock('../../../src/utils/ipcErrorHandler', () => ({
  createSuccessResult: vi.fn((data) => ({ success: true, data })),
  createErrorResult: vi.fn((error, code, context) => ({
    success: false,
    error,
    code,
    context,
  })),
  IpcErrorCode: {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
  },
}));

describe('UnifiedHandlerFactory.entities', () => {
  let mockIpcMain: any;
  let mockService: any;
  let handlers: Map<string, Function>;

  beforeEach(() => {
    vi.clearAllMocks();
    handlers = new Map();

    // Create mock IpcMain that stores handlers
    mockIpcMain = {
      handle: vi.fn((eventName: string, handler: Function) => {
        handlers.set(eventName, handler);
      }),
      removeHandler: vi.fn(),
    };

    // Create mock service with all possible methods
    mockService = {
      addTags: vi.fn().mockResolvedValue({ success: true, data: ['tag1', 'tag2'] }),
      removeTags: vi.fn().mockResolvedValue({ success: true, data: [] }),
      getTags: vi.fn().mockResolvedValue({ success: true, data: ['tag1'] }),
      searchByTags: vi.fn().mockResolvedValue({ success: true, data: [{ id: '1' }] }),
      search: vi.fn().mockResolvedValue({ success: true, data: [{ id: '1' }] }),
      getRecent: vi.fn().mockResolvedValue({ success: true, data: [{ id: '1' }] }),
      updateLastContacted: vi.fn().mockResolvedValue({ success: true, data: { id: '1' } }),
      getByEmail: vi.fn().mockResolvedValue({ success: true, data: { id: '1' } }),
      getByPhone: vi.fn().mockResolvedValue({ success: true, data: { id: '1' } }),
      getByCompany: vi.fn().mockResolvedValue({ success: true, data: [{ id: '1' }] }),
    };
  });

  describe('createTagHandlers', () => {
    it('should register all tag-related handlers', () => {
      const events = createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');

      expect(events).toHaveLength(4);
      expect(events).toContain('test:addTags');
      expect(events).toContain('test:removeTags');
      expect(events).toContain('test:getTags');
      expect(events).toContain('test:searchByTags');
      expect(mockIpcMain.handle).toHaveBeenCalledTimes(4);
    });

    describe('addTags handler', () => {
      it('should add tags successfully', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:addTags');

        const result = await handler({} as IpcMainInvokeEvent, 'id123', ['tag1', 'tag2']);

        expect(mockService.addTags).toHaveBeenCalledWith('id123', ['tag1', 'tag2']);
        expect(result.success).toBe(true);
        expect(result.data).toEqual(['tag1', 'tag2']);
      });

      it('should return error when ID is missing', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:addTags');

        const result = await handler({} as IpcMainInvokeEvent, null, ['tag1']);

        expect(result.success).toBe(false);
        expect(result.error).toBe('ID and tags array are required');
        expect(result.code).toBe('VALIDATION_ERROR');
        expect(mockService.addTags).not.toHaveBeenCalled();
      });

      it('should return error when tags are not an array', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:addTags');

        const result = await handler({} as IpcMainInvokeEvent, 'id123', 'not-array');

        expect(result.success).toBe(false);
        expect(result.error).toBe('ID and tags array are required');
        expect(mockService.addTags).not.toHaveBeenCalled();
      });

      it('should handle service errors', async () => {
        mockService.addTags.mockRejectedValue(new Error('Service error'));
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:addTags');

        const result = await handler({} as IpcMainInvokeEvent, 'id123', ['tag1']);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Service error');
        expect(result.code).toBe('INTERNAL_ERROR');
        expect(logger.error).toHaveBeenCalled();
      });
    });

    describe('removeTags handler', () => {
      it('should remove tags successfully', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:removeTags');

        const result = await handler({} as IpcMainInvokeEvent, 'id123', ['tag1']);

        expect(mockService.removeTags).toHaveBeenCalledWith('id123', ['tag1']);
        expect(result.success).toBe(true);
      });

      it('should validate parameters', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:removeTags');

        const result = await handler({} as IpcMainInvokeEvent, '', ['tag1']);

        expect(result.success).toBe(false);
        expect(result.error).toBe('ID and tags array are required');
        expect(mockService.removeTags).not.toHaveBeenCalled();
      });
    });

    describe('getTags handler', () => {
      it('should get tags successfully', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:getTags');

        const result = await handler({} as IpcMainInvokeEvent, 'id123');

        expect(mockService.getTags).toHaveBeenCalledWith('id123');
        expect(result.success).toBe(true);
        expect(result.data).toEqual(['tag1']);
      });

      it('should validate ID parameter', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:getTags');

        const result = await handler({} as IpcMainInvokeEvent, null);

        expect(result.success).toBe(false);
        expect(result.error).toBe('ID is required');
        expect(mockService.getTags).not.toHaveBeenCalled();
      });
    });

    describe('searchByTags handler', () => {
      it('should search by tags successfully', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:searchByTags');

        const result = await handler({} as IpcMainInvokeEvent, ['tag1', 'tag2']);

        expect(mockService.searchByTags).toHaveBeenCalledWith(['tag1', 'tag2']);
        expect(result.success).toBe(true);
        expect(result.data).toEqual([{ id: '1' }]);
      });

      it('should validate tags array', async () => {
        createTagHandlers(mockIpcMain, mockService, 'TestEntity', 'test');
        const handler = handlers.get('test:searchByTags');

        const result = await handler({} as IpcMainInvokeEvent, null);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Tags array is required');
        expect(mockService.searchByTags).not.toHaveBeenCalled();
      });
    });
  });

  describe('createSearchHandler', () => {
    it('should register search handler', () => {
      const eventName = createSearchHandler(mockIpcMain, mockService, 'TestEntity', 'test');

      expect(eventName).toBe('test:search');
      expect(mockIpcMain.handle).toHaveBeenCalledTimes(1);
    });

    it('should search successfully', async () => {
      createSearchHandler(mockIpcMain, mockService, 'TestEntity', 'test');
      const handler = handlers.get('test:search');

      const result = await handler({} as IpcMainInvokeEvent, 'search query');

      expect(mockService.search).toHaveBeenCalledWith('search query');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([{ id: '1' }]);
    });

    it('should validate query parameter', async () => {
      createSearchHandler(mockIpcMain, mockService, 'TestEntity', 'test');
      const handler = handlers.get('test:search');

      const result = await handler({} as IpcMainInvokeEvent, null);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search query is required');
      expect(result.code).toBe('VALIDATION_ERROR');
      expect(mockService.search).not.toHaveBeenCalled();
    });

    it('should reject non-string queries', async () => {
      createSearchHandler(mockIpcMain, mockService, 'TestEntity', 'test');
      const handler = handlers.get('test:search');

      const result = await handler({} as IpcMainInvokeEvent, 123);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search query is required');
      expect(mockService.search).not.toHaveBeenCalled();
    });

    it('should handle search errors', async () => {
      mockService.search.mockRejectedValue(new Error('Search failed'));
      createSearchHandler(mockIpcMain, mockService, 'TestEntity', 'test');
      const handler = handlers.get('test:search');

      const result = await handler({} as IpcMainInvokeEvent, 'query');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search failed');
      expect(result.code).toBe('INTERNAL_ERROR');
      expect(logger.error).toHaveBeenCalledWith(
        'Failed to search TestEntity:',
        expect.any(Object)
      );
    });
  });

  describe('createContactSpecificHandlers', () => {
    it('should register all contact-specific handlers', () => {
      const events = createContactSpecificHandlers(mockIpcMain, mockService);

      expect(events).toHaveLength(5);
      expect(events).toContain('contact:getRecent');
      expect(events).toContain('contact:updateLastContacted');
      expect(events).toContain('contact:getByEmail');
      expect(events).toContain('contact:getByPhone');
      expect(events).toContain('contact:getByCompany');
      expect(mockIpcMain.handle).toHaveBeenCalledTimes(5);
    });

    describe('getRecent handler', () => {
      it('should get recent contacts with default limit', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getRecent');

        const result = await handler({} as IpcMainInvokeEvent);

        expect(mockService.getRecent).toHaveBeenCalledWith(10);
        expect(result.success).toBe(true);
      });

      it('should get recent contacts with custom limit', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getRecent');

        const result = await handler({} as IpcMainInvokeEvent, 25);

        expect(mockService.getRecent).toHaveBeenCalledWith(25);
        expect(result.success).toBe(true);
      });

      it('should enforce maximum limit of 100', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getRecent');

        const result = await handler({} as IpcMainInvokeEvent, 200);

        expect(mockService.getRecent).toHaveBeenCalledWith(100);
        expect(result.success).toBe(true);
      });

      it('should enforce minimum limit of 1', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getRecent');

        const result = await handler({} as IpcMainInvokeEvent, -5);

        expect(mockService.getRecent).toHaveBeenCalledWith(1);
        expect(result.success).toBe(true);
      });

      it('should handle service errors', async () => {
        mockService.getRecent.mockRejectedValue(new Error('Database error'));
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getRecent');

        const result = await handler({} as IpcMainInvokeEvent, 10);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Database error');
        expect(logger.error).toHaveBeenCalled();
      });
    });

    describe('updateLastContacted handler', () => {
      it('should update last contacted with date', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:updateLastContacted');

        const result = await handler({} as IpcMainInvokeEvent, 'id123', '2024-01-01');

        expect(mockService.updateLastContacted).toHaveBeenCalledWith('id123', '2024-01-01');
        expect(result.success).toBe(true);
      });

      it('should update last contacted without date', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:updateLastContacted');

        const result = await handler({} as IpcMainInvokeEvent, 'id123');

        expect(mockService.updateLastContacted).toHaveBeenCalledWith('id123', undefined);
        expect(result.success).toBe(true);
      });

      it('should validate contact ID', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:updateLastContacted');

        const result = await handler({} as IpcMainInvokeEvent, '');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Contact ID is required');
        expect(mockService.updateLastContacted).not.toHaveBeenCalled();
      });
    });

    describe('getByEmail handler', () => {
      it('should get contact by email', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getByEmail');

        const result = await handler({} as IpcMainInvokeEvent, 'test@example.com');

        expect(mockService.getByEmail).toHaveBeenCalledWith('test@example.com');
        expect(result.success).toBe(true);
        expect(result.data).toEqual({ id: '1' });
      });

      it('should validate email parameter', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getByEmail');

        const result = await handler({} as IpcMainInvokeEvent, '');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Email is required');
        expect(mockService.getByEmail).not.toHaveBeenCalled();
      });
    });

    describe('getByPhone handler', () => {
      it('should get contact by phone', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getByPhone');

        const result = await handler({} as IpcMainInvokeEvent, '+1234567890');

        expect(mockService.getByPhone).toHaveBeenCalledWith('+1234567890');
        expect(result.success).toBe(true);
        expect(result.data).toEqual({ id: '1' });
      });

      it('should validate phone parameter', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getByPhone');

        const result = await handler({} as IpcMainInvokeEvent, null);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Phone number is required');
        expect(mockService.getByPhone).not.toHaveBeenCalled();
      });
    });

    describe('getByCompany handler', () => {
      it('should get contacts by company', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getByCompany');

        const result = await handler({} as IpcMainInvokeEvent, 'company123');

        expect(mockService.getByCompany).toHaveBeenCalledWith('company123');
        expect(result.success).toBe(true);
        expect(result.data).toEqual([{ id: '1' }]);
      });

      it('should validate company ID', async () => {
        createContactSpecificHandlers(mockIpcMain, mockService);
        const handler = handlers.get('contact:getByCompany');

        const result = await handler({} as IpcMainInvokeEvent, '');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Company ID is required');
        expect(mockService.getByCompany).not.toHaveBeenCalled();
      });
    });
  });
});