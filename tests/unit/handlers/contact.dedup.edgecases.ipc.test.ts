import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMergeWorkflowHandlers } from '../../../src/electron/handlers/migrated/mergeWorkflowHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock electron minimal API
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp'),
    isReady: vi.fn().mockReturnValue(true),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

describe('IPC | contact:checkDuplicates edge cases', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    mockServices = {
      kgSearchService: {
        findDuplicates: vi.fn(),
      },
    } as any;

    registerMergeWorkflowHandlers(factory, mockServices);
  });

  it('should throw error when service returns error', async () => {
    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue({
      success: false,
      error: 'Database error',
    });

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');

    await expect(
      handlerConfig.handler({
        firstName: 'Test',
        lastName: 'User',
      })
    ).rejects.toThrow('Database error');
  });

  it('should handle high similarity matches', async () => {
    const mockSearchResult = {
      success: true,
      data: [
        {
          entity: {
            id: 'dup-1',
            name: 'John Smith',
            properties: { first_name: 'John', last_name: 'Smith' },
          },
          similarity: 0.99,
          highlights: ['first_name', 'last_name'],
        },
      ],
    };

    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue(mockSearchResult);

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: 'John',
      lastName: 'Smith',
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBe(99);
  });

  it('should handle low similarity matches', async () => {
    const mockSearchResult = {
      success: true,
      data: [
        {
          entity: {
            id: 'dup-1',
            name: 'Jane Doe',
            properties: { first_name: 'Jane', last_name: 'Doe' },
          },
          similarity: 0.50,
          highlights: [],
        },
      ],
    };

    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue(mockSearchResult);

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: 'Jane',
      lastName: 'Doe',
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBe(50);
  });

  it('should handle multiple duplicate matches', async () => {
    const mockSearchResult = {
      success: true,
      data: [
        {
          entity: {
            id: 'dup-1',
            name: 'Alice Johnson',
            properties: { first_name: 'Alice', last_name: 'Johnson' },
          },
          similarity: 0.92,
          highlights: ['first_name', 'last_name'],
        },
        {
          entity: {
            id: 'dup-2',
            name: 'Alice Johnston',
            properties: { first_name: 'Alice', last_name: 'Johnston' },
          },
          similarity: 0.88,
          highlights: ['first_name'],
        },
      ],
    };

    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue(mockSearchResult);

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: 'Alice',
      lastName: 'Johnson',
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.possibleDuplicates).toHaveLength(2);
    expect(result.data.confidence).toBe(92); // Should use highest
  });

  it('should handle empty contact data', async () => {
    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue({
      success: true,
      data: [],
    });

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: '',
      lastName: '',
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(false);
  });

  it('should handle missing email data', async () => {
    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue({
      success: true,
      data: [],
    });

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: 'Test',
      lastName: 'User',
      emails: undefined,
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(false);
  });
});
