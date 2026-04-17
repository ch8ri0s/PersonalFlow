/**
 * Navigation IPC Handlers Unit Tests
 * Tests for navigation tracking IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerNavigationHandlers } from '../../../src/electron/handlers/migrated/navigationHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Navigation IPC Handlers', () => {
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
      navigationTrackingService: {
        trackVisit: vi.fn(),
        getRecent: vi.fn(),
        getFrequent: vi.fn(),
        clearHistory: vi.fn(),
        removeEntry: vi.fn(),
      },
    } as any;

    registerNavigationHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 5 navigation handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(5);
    });

    it('should register navigation:trackVisit handler', () => {
      expect(registeredHandlers.has('navigation:trackVisit')).toBe(true);
      expect(registeredHandlers.get('navigation:trackVisit').rateLimit).toEqual(
        { maxRequests: 500, windowMs: 60000 }
      );
    });

    it('should register navigation:getRecent handler', () => {
      expect(registeredHandlers.has('navigation:getRecent')).toBe(true);
      expect(registeredHandlers.get('navigation:getRecent').rateLimit).toEqual({
        maxRequests: 500,
        windowMs: 60000,
      });
    });

    it('should register navigation:getFrequent handler', () => {
      expect(registeredHandlers.has('navigation:getFrequent')).toBe(true);
      expect(
        registeredHandlers.get('navigation:getFrequent').rateLimit
      ).toEqual({ maxRequests: 500, windowMs: 60000 });
    });

    it('should register navigation:clearHistory handler', () => {
      expect(registeredHandlers.has('navigation:clearHistory')).toBe(true);
      expect(
        registeredHandlers.get('navigation:clearHistory').rateLimit
      ).toEqual({ maxRequests: 10, windowMs: 60000 });
    });

    it('should register navigation:removeEntry handler', () => {
      expect(registeredHandlers.has('navigation:removeEntry')).toBe(true);
      expect(
        registeredHandlers.get('navigation:removeEntry').rateLimit
      ).toEqual({ maxRequests: 100, windowMs: 60000 });
    });
  });

  describe('navigation:trackVisit Handler', () => {
    it('should track a visit', async () => {
      const mockResult = { success: true };
      (mockServices.navigationTrackingService as any).trackVisit = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('navigation:trackVisit');
      const result = await handler.handler({
        entity_id: 'entity-123',
        entity_type: 'Contact',
        entity_name: 'John Doe',
      });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.navigationTrackingService as any).trackVisit
      ).toHaveBeenCalledWith('entity-123', 'Contact', 'John Doe');
    });

    it('should throw when navigation service unavailable', async () => {
      const noService = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerNavigationHandlers(localFactory, noService);

      const handler = localHandlers.get('navigation:trackVisit');
      const result = await handler.handler({
        entity_id: 'e-1',
        entity_type: 'Contact',
        entity_name: 'John',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Navigation tracking service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('navigation:getRecent Handler', () => {
    it('should get recent entries with default params', async () => {
      const mockResult = {
        success: true,
        data: [
          { entityId: 'e-1', entityName: 'John Doe', visitedAt: '2026-01-01' },
        ],
      };
      (mockServices.navigationTrackingService as any).getRecent = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('navigation:getRecent');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.navigationTrackingService as any).getRecent
      ).toHaveBeenCalledWith(undefined, undefined);
    });

    it('should get recent entries with limit and type filter', async () => {
      (mockServices.navigationTrackingService as any).getRecent = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('navigation:getRecent');
      await handler.handler({ limit: 5, entity_type: 'Contact' });

      expect(
        (mockServices.navigationTrackingService as any).getRecent
      ).toHaveBeenCalledWith(5, 'Contact');
    });
  });

  describe('navigation:getFrequent Handler', () => {
    it('should get frequent entries', async () => {
      const mockResult = {
        success: true,
        data: [{ entityId: 'e-1', visitCount: 42 }],
      };
      (mockServices.navigationTrackingService as any).getFrequent = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('navigation:getFrequent');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
    });

    it('should get frequent entries with limit and type', async () => {
      (mockServices.navigationTrackingService as any).getFrequent = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('navigation:getFrequent');
      await handler.handler({ limit: 10, entity_type: 'Company' });

      expect(
        (mockServices.navigationTrackingService as any).getFrequent
      ).toHaveBeenCalledWith(10, 'Company');
    });
  });

  describe('navigation:clearHistory Handler', () => {
    it('should clear navigation history', async () => {
      const mockResult = { success: true };
      (mockServices.navigationTrackingService as any).clearHistory = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('navigation:clearHistory');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.navigationTrackingService as any).clearHistory
      ).toHaveBeenCalled();
    });

    it('should throw when navigation service unavailable', async () => {
      const noService = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerNavigationHandlers(localFactory, noService);

      const handler = localHandlers.get('navigation:clearHistory');
      const result = await handler.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'Navigation tracking service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('navigation:removeEntry Handler', () => {
    it('should remove a specific entry', async () => {
      const mockResult = { success: true };
      (mockServices.navigationTrackingService as any).removeEntry = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('navigation:removeEntry');
      const result = await handler.handler({ entity_id: 'entity-123' });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.navigationTrackingService as any).removeEntry
      ).toHaveBeenCalledWith('entity-123');
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have very high limits for tracking and reading', () => {
      expect(
        registeredHandlers.get('navigation:trackVisit').rateLimit.maxRequests
      ).toBe(500);
      expect(
        registeredHandlers.get('navigation:getRecent').rateLimit.maxRequests
      ).toBe(500);
      expect(
        registeredHandlers.get('navigation:getFrequent').rateLimit.maxRequests
      ).toBe(500);
    });

    it('should have strict limits for destructive operations', () => {
      expect(
        registeredHandlers.get('navigation:clearHistory').rateLimit.maxRequests
      ).toBe(10);
    });

    it('should have moderate limits for single entry removal', () => {
      expect(
        registeredHandlers.get('navigation:removeEntry').rateLimit.maxRequests
      ).toBe(100);
    });
  });
});
