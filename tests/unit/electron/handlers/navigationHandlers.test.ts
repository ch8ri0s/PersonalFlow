/**
 * Unit tests for Navigation IPC Handlers
 * Story 3.8: Recent and Frequent Navigation
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerNavigationHandlers } from '../../../../src/electron/handlers/migrated/navigationHandlers';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../../src/types/serviceManager';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('navigationHandlers', () => {
  let mockFactory: IPCHandlerFactory;
  let mockServices: Services;
  let mockNavigationService: any;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();

    mockFactory = {
      register: vi.fn().mockImplementation((config) => {
        registeredHandlers.set(config.channel, {
          ...config,
          handler: bindServiceRequirement(config),
        });
      }),
    } as any;

    mockNavigationService = {
      trackVisit: vi.fn().mockResolvedValue({ success: true }),
      getRecent: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            entityId: 'contact-1',
            entityType: 'Contact',
            entityName: 'John',
            visitCount: 5,
            lastVisited: '2024-01-01',
          },
        ],
      }),
      getFrequent: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            entityId: 'company-1',
            entityType: 'Company',
            entityName: 'Acme',
            visitCount: 20,
            lastVisited: '2024-01-01',
          },
        ],
      }),
      clearHistory: vi.fn().mockResolvedValue({ success: true }),
      removeEntry: vi.fn().mockResolvedValue({ success: true }),
    };

    mockServices = {
      navigationTrackingService: mockNavigationService,
    } as any;

    registerNavigationHandlers(mockFactory, mockServices);
  });

  describe('handler registration', () => {
    it('should register all navigation handlers', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(5);
      expect(registeredHandlers.has('navigation:trackVisit')).toBe(true);
      expect(registeredHandlers.has('navigation:getRecent')).toBe(true);
      expect(registeredHandlers.has('navigation:getFrequent')).toBe(true);
      expect(registeredHandlers.has('navigation:clearHistory')).toBe(true);
      expect(registeredHandlers.has('navigation:removeEntry')).toBe(true);
    });
  });

  describe('trackVisit handler', () => {
    it('should call navigation service trackVisit', async () => {
      const handler = registeredHandlers.get('navigation:trackVisit');
      const params = {
        entity_id: 'contact-1',
        entity_type: 'Contact',
        entity_name: 'John Doe',
      };

      await handler.handler(params);

      expect(mockNavigationService.trackVisit).toHaveBeenCalledWith(
        'contact-1',
        'Contact',
        'John Doe'
      );
    });

    it('should return SERVICE_UNAVAILABLE if service not available', async () => {
      const servicesWithoutNav = {
        ...mockServices,
        navigationTrackingService: null,
      };

      // Re-register with null service
      registeredHandlers.clear();
      registerNavigationHandlers(mockFactory, servicesWithoutNav as any);
      const handlerWithoutService = registeredHandlers.get(
        'navigation:trackVisit'
      );

      const result = await handlerWithoutService.handler({
        entity_id: 'test',
        entity_type: 'Contact',
      });
      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  describe('getRecent handler', () => {
    it('should call navigation service getRecent with params', async () => {
      const handler = registeredHandlers.get('navigation:getRecent');
      const params = { limit: 10, entity_type: 'Contact' };

      const result = await handler.handler(params);

      expect(mockNavigationService.getRecent).toHaveBeenCalledWith(
        10,
        'Contact'
      );
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });

    it('should call navigation service getRecent without params', async () => {
      const handler = registeredHandlers.get('navigation:getRecent');

      await handler.handler(undefined);

      expect(mockNavigationService.getRecent).toHaveBeenCalledWith(
        undefined,
        undefined
      );
    });
  });

  describe('getFrequent handler', () => {
    it('should call navigation service getFrequent with params', async () => {
      const handler = registeredHandlers.get('navigation:getFrequent');
      const params = { limit: 5, entity_type: 'Company' };

      const result = await handler.handler(params);

      expect(mockNavigationService.getFrequent).toHaveBeenCalledWith(
        5,
        'Company'
      );
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('clearHistory handler', () => {
    it('should call navigation service clearHistory', async () => {
      const handler = registeredHandlers.get('navigation:clearHistory');

      const result = await handler.handler();

      expect(mockNavigationService.clearHistory).toHaveBeenCalled();
      expect(result.success).toBe(true);
    });
  });

  describe('removeEntry handler', () => {
    it('should call navigation service removeEntry', async () => {
      const handler = registeredHandlers.get('navigation:removeEntry');
      const params = { entity_id: 'contact-1' };

      const result = await handler.handler(params);

      expect(mockNavigationService.removeEntry).toHaveBeenCalledWith(
        'contact-1'
      );
      expect(result.success).toBe(true);
    });
  });
});
