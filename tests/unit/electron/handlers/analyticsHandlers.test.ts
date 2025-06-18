import { ipcMain } from 'electron';
import { registerAnalyticsHandlers } from '../../../../src/electron/handlers/analyticsHandlers';
import { AnalyticsService } from '../../../../src/services/AnalyticsService';
import { getServices } from '../../../../src/electron/serviceManager';
import { logger } from '../../../../src/utils/logger';

// Mock dependencies
jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn()
  }
}));

jest.mock('../../../../src/electron/serviceManager', () => ({
  getServices: jest.fn()
}));

jest.mock('../../../../src/utils/logger');

const mockIpcMain = ipcMain as jest.Mocked<typeof ipcMain>;
const mockGetServices = getServices as jest.MockedFunction<typeof getServices>;

// Mock AnalyticsService
const mockAnalyticsService = {
  enableAnalytics: jest.fn(),
  disableAnalytics: jest.fn(),
  track: jest.fn(),
  identify: jest.fn(),
  page: jest.fn(),
  trackError: jest.fn(),
  getStatus: jest.fn(),
  flush: jest.fn()
} as jest.Mocked<AnalyticsService>;

describe('analyticsHandlers', () => {
  let handlers: { [key: string]: (event: any, ...args: any[]) => Promise<any> };

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Capture the handlers registered with ipcMain.handle
    handlers = {};
    mockIpcMain.handle.mockImplementation((channel: string, handler: any) => {
      handlers[channel] = handler;
      return undefined as any;
    });

    mockGetServices.mockReturnValue({
      analyticsService: mockAnalyticsService
    } as any);

    registerAnalyticsHandlers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('analytics:enable', () => {
    it('should enable analytics with API key and host', async () => {
      mockAnalyticsService.enableAnalytics.mockResolvedValue({
        success: true,
        data: true
      });

      const result = await handlers['analytics:enable'](
        {} as any, 
        'test-api-key', 
        'https://app.posthog.com'
      );

      expect(mockAnalyticsService.enableAnalytics).toHaveBeenCalledWith(
        'test-api-key',
        'https://app.posthog.com'
      );
      expect(result).toEqual({ success: true });
      expect(logger.info).toHaveBeenCalledWith('Analytics enable result:', { success: true });
    });

    it('should enable analytics with just API key', async () => {
      mockAnalyticsService.enableAnalytics.mockResolvedValue({
        success: true,
        data: true
      });

      const result = await handlers['analytics:enable'](
        {} as any, 
        'test-api-key'
      );

      expect(mockAnalyticsService.enableAnalytics).toHaveBeenCalledWith(
        'test-api-key',
        undefined
      );
      expect(result).toEqual({ success: true });
    });

    it('should handle analytics service not available', async () => {
      mockGetServices.mockReturnValue({
        analyticsService: null
      } as any);

      const result = await handlers['analytics:enable'](
        {} as any, 
        'test-api-key'
      );

      expect(result).toEqual({
        success: false,
        error: 'Analytics service not available'
      });
      expect(logger.warn).toHaveBeenCalledWith('Analytics service not available');
    });

    it('should handle enableAnalytics errors', async () => {
      const error = new Error('Enable failed');
      mockAnalyticsService.enableAnalytics.mockRejectedValue(error);

      const result = await handlers['analytics:enable'](
        {} as any, 
        'test-api-key'
      );

      expect(result).toEqual({
        success: false,
        error: 'Enable failed'
      });
      expect(logger.error).toHaveBeenCalledWith(
        'Error enabling analytics:',
        { error: 'Enable failed' }
      );
    });
  });

  describe('analytics:disable', () => {
    it('should disable analytics successfully', async () => {
      mockAnalyticsService.disableAnalytics.mockResolvedValue({
        success: true,
        data: true
      });

      const result = await handlers['analytics:disable']({} as any);

      expect(mockAnalyticsService.disableAnalytics).toHaveBeenCalled();
      expect(result).toEqual({ success: true });
      expect(logger.info).toHaveBeenCalledWith('Analytics disable result:', { success: true });
    });

    it('should handle analytics service not available', async () => {
      mockGetServices.mockReturnValue({
        analyticsService: null
      } as any);

      const result = await handlers['analytics:disable']({} as any);

      expect(result).toEqual({
        success: false,
        error: 'Analytics service not available'
      });
    });

    it('should handle disable errors', async () => {
      const error = new Error('Disable failed');
      mockAnalyticsService.disableAnalytics.mockRejectedValue(error);

      const result = await handlers['analytics:disable']({} as any);

      expect(result).toEqual({
        success: false,
        error: 'Disable failed'
      });
    });
  });

  describe('analytics:track', () => {
    it('should track events with properties', async () => {
      mockAnalyticsService.track.mockResolvedValue();

      await handlers['analytics:track'](
        {} as any, 
        'button_click', 
        { button: 'save' }
      );

      expect(mockAnalyticsService.track).toHaveBeenCalledWith(
        'button_click',
        { button: 'save' }
      );
      expect(logger.debug).toHaveBeenCalledWith(
        'Analytics event tracked:',
        { event: 'button_click' }
      );
    });

    it('should track events without properties', async () => {
      mockAnalyticsService.track.mockResolvedValue();

      await handlers['analytics:track'](
        {} as any, 
        'page_load'
      );

      expect(mockAnalyticsService.track).toHaveBeenCalledWith(
        'page_load',
        undefined
      );
    });

    it('should silently fail when analytics service not available', async () => {
      mockGetServices.mockReturnValue({
        analyticsService: null
      } as any);

      await handlers['analytics:track'](
        {} as any, 
        'test_event'
      );

      // Should not throw and should not call any methods
      expect(mockAnalyticsService.track).not.toHaveBeenCalled();
    });

    it('should handle tracking errors gracefully', async () => {
      const error = new Error('Track failed');
      mockAnalyticsService.track.mockRejectedValue(error);

      // Should not throw
      await expect(
        handlers['analytics:track']({} as any, 'test_event')
      ).resolves.not.toThrow();

      expect(logger.warn).toHaveBeenCalledWith(
        'Error tracking analytics event:',
        {
          event: 'test_event',
          error: 'Track failed'
        }
      );
    });
  });

  describe('analytics:identify', () => {
    it('should identify user with properties', async () => {
      mockAnalyticsService.identify.mockResolvedValue();

      await handlers['analytics:identify'](
        {} as any, 
        'user-123', 
        { role: 'admin' }
      );

      expect(mockAnalyticsService.identify).toHaveBeenCalledWith(
        'user-123',
        { role: 'admin' }
      );
      expect(logger.debug).toHaveBeenCalledWith(
        'User identified:',
        { userId: 'user-123' }
      );
    });

    it('should identify without user ID', async () => {
      mockAnalyticsService.identify.mockResolvedValue();

      await handlers['analytics:identify'](
        {} as any, 
        undefined, 
        { role: 'user' }
      );

      expect(mockAnalyticsService.identify).toHaveBeenCalledWith(
        undefined,
        { role: 'user' }
      );
    });

    it('should handle identify errors gracefully', async () => {
      const error = new Error('Identify failed');
      mockAnalyticsService.identify.mockRejectedValue(error);

      await expect(
        handlers['analytics:identify']({} as any, 'user-123')
      ).resolves.not.toThrow();

      expect(logger.warn).toHaveBeenCalledWith(
        'Error identifying user:',
        {
          userId: 'user-123',
          error: 'Identify failed'
        }
      );
    });
  });

  describe('analytics:page', () => {
    it('should track page views with properties', async () => {
      mockAnalyticsService.page.mockResolvedValue();

      await handlers['analytics:page'](
        {} as any, 
        'dashboard', 
        { section: 'overview' }
      );

      expect(mockAnalyticsService.page).toHaveBeenCalledWith(
        'dashboard',
        { section: 'overview' }
      );
      expect(logger.debug).toHaveBeenCalledWith(
        'Page view tracked:',
        { page: 'dashboard' }
      );
    });

    it('should track page views without properties', async () => {
      mockAnalyticsService.page.mockResolvedValue();

      await handlers['analytics:page'](
        {} as any, 
        'contacts'
      );

      expect(mockAnalyticsService.page).toHaveBeenCalledWith(
        'contacts',
        undefined
      );
    });

    it('should handle page tracking errors gracefully', async () => {
      const error = new Error('Page tracking failed');
      mockAnalyticsService.page.mockRejectedValue(error);

      await expect(
        handlers['analytics:page']({} as any, 'dashboard')
      ).resolves.not.toThrow();

      expect(logger.warn).toHaveBeenCalledWith(
        'Error tracking page view:',
        {
          page: 'dashboard',
          error: 'Page tracking failed'
        }
      );
    });
  });

  describe('analytics:trackError', () => {
    it('should track errors with full data', async () => {
      mockAnalyticsService.trackError.mockResolvedValue();

      const errorData = {
        error: {
          name: 'TypeError',
          message: 'Cannot read property',
          stack: 'TypeError: Cannot read property\n    at Object.method'
        },
        context: { component: 'ContactList' },
        userId: 'user-123',
        service: 'ContactService',
        action: 'loadContacts'
      };

      await handlers['analytics:trackError']({} as any, errorData);

      expect(mockAnalyticsService.trackError).toHaveBeenCalledWith({
        error: expect.objectContaining({
          name: 'TypeError',
          message: 'Cannot read property',
          stack: 'TypeError: Cannot read property\n    at Object.method'
        }),
        context: { component: 'ContactList' },
        userId: 'user-123',
        service: 'ContactService',
        action: 'loadContacts'
      });
    });

    it('should reconstruct Error object from plain object', async () => {
      mockAnalyticsService.trackError.mockResolvedValue();

      const errorData = {
        error: {
          name: 'Error',
          message: 'Test error'
        }
      };

      await handlers['analytics:trackError']({} as any, errorData);

      const trackedError = mockAnalyticsService.trackError.mock.calls[0][0];
      expect(trackedError.error).toBeInstanceOf(Error);
      expect(trackedError.error.name).toBe('Error');
      expect(trackedError.error.message).toBe('Test error');
    });

    it('should handle error tracking failures gracefully', async () => {
      const trackingError = new Error('Tracking failed');
      mockAnalyticsService.trackError.mockRejectedValue(trackingError);

      const errorData = {
        error: { name: 'Error', message: 'Original error' }
      };

      await expect(
        handlers['analytics:trackError']({} as any, errorData)
      ).resolves.not.toThrow();

      expect(logger.warn).toHaveBeenCalledWith(
        'Error tracking error in analytics:',
        {
          originalError: 'Original error',
          trackingError: 'Tracking failed'
        }
      );
    });
  });

  describe('analytics:getStatus', () => {
    it('should return analytics status', async () => {
      const status = {
        enabled: true,
        userId: 'user-123',
        sessionId: 'session-456'
      };
      mockAnalyticsService.getStatus.mockReturnValue(status);

      const result = await handlers['analytics:getStatus']({} as any);

      expect(mockAnalyticsService.getStatus).toHaveBeenCalled();
      expect(result).toEqual(status);
      expect(logger.debug).toHaveBeenCalledWith(
        'Analytics status requested:',
        status
      );
    });

    it('should return default status when service not available', async () => {
      mockGetServices.mockReturnValue({
        analyticsService: null
      } as any);

      const result = await handlers['analytics:getStatus']({} as any);

      expect(result).toEqual({
        enabled: false,
        userId: null,
        sessionId: null
      });
    });

    it('should handle getStatus errors', async () => {
      const error = new Error('Status error');
      mockAnalyticsService.getStatus.mockImplementation(() => {
        throw error;
      });

      const result = await handlers['analytics:getStatus']({} as any);

      expect(result).toEqual({
        enabled: false,
        userId: null,
        sessionId: null
      });
      expect(logger.warn).toHaveBeenCalledWith(
        'Error getting analytics status:',
        { error: 'Status error' }
      );
    });
  });

  describe('analytics:flush', () => {
    it('should flush analytics events', async () => {
      mockAnalyticsService.flush.mockResolvedValue();

      await handlers['analytics:flush']({} as any);

      expect(mockAnalyticsService.flush).toHaveBeenCalled();
      expect(logger.debug).toHaveBeenCalledWith('Analytics events flushed');
    });

    it('should handle flush when service not available', async () => {
      mockGetServices.mockReturnValue({
        analyticsService: null
      } as any);

      await expect(
        handlers['analytics:flush']({} as any)
      ).resolves.not.toThrow();
    });

    it('should handle flush errors gracefully', async () => {
      const error = new Error('Flush failed');
      mockAnalyticsService.flush.mockRejectedValue(error);

      await expect(
        handlers['analytics:flush']({} as any)
      ).resolves.not.toThrow();

      expect(logger.warn).toHaveBeenCalledWith(
        'Error flushing analytics events:',
        { error: 'Flush failed' }
      );
    });
  });

  describe('handler registration', () => {
    it('should register all required analytics handlers', () => {
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:enable', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:disable', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:track', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:identify', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:page', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:trackError', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:getStatus', expect.any(Function));
      expect(mockIpcMain.handle).toHaveBeenCalledWith('analytics:flush', expect.any(Function));

      expect(mockIpcMain.handle).toHaveBeenCalledTimes(8);
    });

    it('should log successful registration', () => {
      expect(logger.info).toHaveBeenCalledWith('Registering analytics handlers');
      expect(logger.info).toHaveBeenCalledWith('Analytics handlers registered successfully');
    });
  });
});