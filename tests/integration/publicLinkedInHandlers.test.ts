import { jest } from '@jest/globals';
import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { registerPublicLinkedInHandlers } from '../../src/electron/handlers/publicLinkedInHandlers';
import { getServices } from '../../src/electron/serviceManager';
import { PublicLinkedInScraperService } from '../../src/services/linkedin/PublicLinkedInScraperService';
import { logger } from '../../src/utils/logger';

// Mock dependencies
jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn()
  }
}));

jest.mock('../../src/electron/serviceManager', () => ({
  getServices: jest.fn()
}));

jest.mock('../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

describe('Public LinkedIn IPC Handlers', () => {
  let mockService: jest.Mocked<PublicLinkedInScraperService>;
  let handlers: Map<string, Function>;

  beforeEach(() => {
    jest.clearAllMocks();
    handlers = new Map();

    // Mock ipcMain.handle to capture handlers
    (ipcMain.handle as jest.Mock).mockImplementation((event: string, handler: Function) => {
      handlers.set(event, handler);
    });

    // Create mock service
    mockService = {
      initialize: jest.fn().mockResolvedValue(undefined),
      shutdown: jest.fn().mockResolvedValue(undefined),
      searchLinkedInProfile: jest.fn(),
      searchWikipedia: jest.fn(),
      enhanceContact: jest.fn(),
      isInitialized: jest.fn().mockReturnValue(true),
      getServiceName: jest.fn().mockReturnValue('PublicLinkedInScraperService')
    } as any;

    // Mock getServices to return our mock service
    (getServices as jest.Mock).mockReturnValue({
      publicLinkedInScraperService: mockService
    });
  });

  describe('registerPublicLinkedInHandlers', () => {
    it('should register all handlers when service is available', () => {
      const events = registerPublicLinkedInHandlers();

      expect(events).toHaveLength(3);
      expect(events).toContain('public-linkedin:search-profile');
      expect(events).toContain('public-linkedin:search-wikipedia');
      expect(events).toContain('public-linkedin:enhance-contact');
      expect(handlers.size).toBe(3);
    });

    it('should skip registration when service is not available', () => {
      (getServices as jest.Mock).mockReturnValue({
        publicLinkedInScraperService: null
      });

      const events = registerPublicLinkedInHandlers();

      expect(events).toHaveLength(0);
      expect(logger.warn).toHaveBeenCalledWith(
        'Public LinkedIn scraper service not initialized, skipping handler registration'
      );
    });
  });

  describe('Handler: public-linkedin:search-profile', () => {
    beforeEach(() => {
      registerPublicLinkedInHandlers();
    });

    it('should search LinkedIn profile successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          name: 'John Doe',
          profileUrl: 'https://linkedin.com/in/john-doe'
        }
      };
      mockService.searchLinkedInProfile.mockResolvedValue(mockResult);

      const handler = handlers.get('public-linkedin:search-profile');
      const result = await handler!({} as IpcMainInvokeEvent, 'John Doe');

      expect(mockService.searchLinkedInProfile).toHaveBeenCalledWith('John Doe');
      expect(result).toEqual(mockResult);
    });

    it('should validate query parameter', async () => {
      const handler = handlers.get('public-linkedin:search-profile');
      const result = await handler!({} as IpcMainInvokeEvent, '');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid parameters');
      expect(mockService.searchLinkedInProfile).not.toHaveBeenCalled();
    });

    it('should handle service errors', async () => {
      mockService.searchLinkedInProfile.mockRejectedValue(new Error('Search failed'));

      const handler = handlers.get('public-linkedin:search-profile');
      const result = await handler!({} as IpcMainInvokeEvent, 'John Doe');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Search failed');
    });
  });

  describe('Handler: public-linkedin:search-wikipedia', () => {
    beforeEach(() => {
      registerPublicLinkedInHandlers();
    });

    it('should search Wikipedia successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          name: 'John Doe',
          summary: 'Test summary'
        }
      };
      mockService.searchWikipedia.mockResolvedValue(mockResult);

      const handler = handlers.get('public-linkedin:search-wikipedia');
      const result = await handler!({} as IpcMainInvokeEvent, 'John Doe');

      expect(mockService.searchWikipedia).toHaveBeenCalledWith('John Doe');
      expect(result).toEqual(mockResult);
    });
  });

  describe('Handler: public-linkedin:enhance-contact', () => {
    beforeEach(() => {
      registerPublicLinkedInHandlers();
    });

    it('should enhance contact successfully', async () => {
      const contactData = {
        id: '123',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      const mockResult = {
        success: true,
        data: {
          linkedin: { name: 'John Doe' },
          wikipedia: { name: 'John Doe' },
          confidence: 1.0,
          sources: ['LinkedIn', 'Wikipedia']
        }
      };
      mockService.enhanceContact.mockResolvedValue(mockResult);

      const handler = handlers.get('public-linkedin:enhance-contact');
      const result = await handler!({} as IpcMainInvokeEvent, contactData);

      expect(mockService.enhanceContact).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(mockResult);
    });

    it('should validate contact data', async () => {
      const handler = handlers.get('public-linkedin:enhance-contact');
      
      // Test with null
      let result = await handler!({} as IpcMainInvokeEvent, null);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Missing required parameter');

      // Test with invalid data (no name)
      result = await handler!({} as IpcMainInvokeEvent, { email: 'test@example.com' });
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid parameters');
    });

    it('should handle enhancement errors', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      mockService.enhanceContact.mockRejectedValue(new Error('Enhancement failed'));

      const handler = handlers.get('public-linkedin:enhance-contact');
      const result = await handler!({} as IpcMainInvokeEvent, contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Enhancement failed');
    });
  });

  describe('Service initialization checks', () => {
    it('should log service availability', () => {
      registerPublicLinkedInHandlers();

      expect(logger.info).toHaveBeenCalledWith(
        'Starting registration of public LinkedIn IPC handlers'
      );
      expect(logger.info).toHaveBeenCalledWith(
        'Creating PublicLinkedInServiceWrapper...'
      );
      expect(logger.info).toHaveBeenCalledWith(
        'Public LinkedIn handlers registered successfully using HandlerFactory:',
        expect.objectContaining({
          events: expect.arrayContaining([
            'public-linkedin:search-profile',
            'public-linkedin:search-wikipedia',
            'public-linkedin:enhance-contact'
          ])
        })
      );
    });

    it('should handle service creation errors gracefully', () => {
      (getServices as jest.Mock).mockImplementation(() => {
        throw new Error('Service manager error');
      });

      const events = registerPublicLinkedInHandlers();

      expect(events).toHaveLength(0);
      expect(logger.warn).toHaveBeenCalledWith(
        'Public LinkedIn scraper service not available, skipping handlers registration:',
        expect.objectContaining({
          error: 'Service manager error'
        })
      );
    });
  });
});