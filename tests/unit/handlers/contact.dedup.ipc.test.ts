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

describe('IPC | contact:checkDuplicates handler', () => {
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

  it('should register contact:checkDuplicates handler', () => {
    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    expect(handlerConfig).toBeDefined();
    expect(handlerConfig.channel).toBe('contact:checkDuplicates');
  });

  it('should detect duplicates and return transformed results', async () => {
    const mockSearchResult = {
      success: true,
      data: [
        {
          entity: {
            id: 'dup-1',
            name: 'Ada Lovelace',
            properties: {
              first_name: 'Ada',
              last_name: 'Lovelace',
              email: 'ada@test.com',
            },
          },
          similarity: 0.95,
          highlights: ['first_name', 'last_name'],
        },
      ],
    };

    mockServices.kgSearchService!.findDuplicates = vi
      .fn()
      .mockResolvedValue(mockSearchResult);

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: ['ada@test.com'],
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBe(95);
    expect(result.data.possibleDuplicates).toHaveLength(1);
    expect(result.data.possibleDuplicates[0]).toMatchObject({
      id: 'dup-1',
      name: 'Ada Lovelace',
      confidence: 95,
    });
  });

  it('should handle no duplicates found', async () => {
    mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue({
      success: true,
      data: [],
    });

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
    const result = await handlerConfig.handler({
      firstName: 'Unique',
      lastName: 'Person',
    });

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(false);
    expect(result.data.confidence).toBe(0);
    expect(result.data.possibleDuplicates).toHaveLength(0);
  });

  it('should return SERVICE_UNAVAILABLE when search service not available', async () => {
    mockServices.kgSearchService = undefined;

    const handlerConfig = registeredHandlers.get('contact:checkDuplicates');

    const result = await handlerConfig.handler({
      firstName: 'Test',
      lastName: 'User',
    });
    expect(result).toMatchObject({
      success: false,
      error: 'Search service not available',
      code: 'SERVICE_UNAVAILABLE',
    });
  });
});
