/**
 * Test suite for public LinkedIn handlers integration with ContactEnhancementService
 * Tests the enhanced enrichment flow through the public LinkedIn API endpoints
 */

import { ipcMain } from 'electron';
import { registerPublicLinkedInHandlers } from '../../../src/electron/handlers/publicLinkedInHandlers';
import { getServices } from '../../../src/electron/serviceManager';
import { PublicLinkedInScraperService } from '../../../src/services/PublicLinkedInScraperService';
import { ContactEnhancementService } from '../../../src/services/ContactEnhancementService';

// Mock modules
jest.mock('../../../src/electron/serviceManager');
jest.mock('../../../src/services/PublicLinkedInScraperService');
jest.mock('../../../src/utils/rateLimiter', () => ({
  rateLimiterManager: {
    checkLimit: jest.fn().mockReturnValue({ allowed: true, remainingRequests: 10 }),
    recordResult: jest.fn(),
    initializePredefinedLimiters: jest.fn(),
    getAllStats: jest.fn().mockReturnValue({})
  },
  createRateLimitMiddleware: jest.fn().mockReturnValue(() => {})
}));

const mockGetServices = getServices as jest.MockedFunction<typeof getServices>;
const mockIpcMain = {
  handle: jest.fn(),
  removeHandler: jest.fn()
} as any;

describe('Public LinkedIn Handlers - ContactEnhancementService Integration', () => {
  let mockContactEnhancementService: jest.Mocked<ContactEnhancementService>;
  let mockPublicLinkedInService: jest.Mocked<PublicLinkedInScraperService>;
  let handleEnhanceContact: (event: any, contactData: any) => Promise<any>;

  beforeEach(() => {
    jest.clearAllMocks();

    mockContactEnhancementService = {
      enhanceContact: jest.fn(),
      getEnhancementHistory: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any;

    mockPublicLinkedInService = {
      enhanceContact: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any;

    mockGetServices.mockReturnValue({
      contactEnhancementService: mockContactEnhancementService,
      publicLinkedInScraperService: mockPublicLinkedInService
    } as any);

    // Register handlers and capture the enhance contact handler
    registerPublicLinkedInHandlers(mockIpcMain);
    const enhanceContactCall = mockIpcMain.handle.mock.calls.find(
      call => call[0] === 'public-linkedin:enhance-contact'
    );
    expect(enhanceContactCall).toBeDefined();
    handleEnhanceContact = enhanceContactCall![1];
  });

  describe('Enhanced enrichment flow integration', () => {
    it('should use ContactEnhancementService when available and contact has ID', async () => {
      // Arrange
      const contactData = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      const mockEnhancementResult = {
        success: true,
        data: {
          contact: { ...contactData, job_title: 'Software Engineer' },
          changes: [
            {
              field: 'job_title',
              oldValue: null,
              newValue: 'Software Engineer',
              confidence: 0.9
            }
          ],
          relationships: [],
          rawOutput: 'AI analysis completed'
        }
      };

      const mockPublicData = {
        linkedin: { name: 'John Doe', headline: 'Software Engineer' },
        wikipedia: null,
        confidence: 0.85
      };

      mockContactEnhancementService.enhanceContact.mockResolvedValue(mockEnhancementResult);
      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(mockContactEnhancementService.enhanceContact).toHaveBeenCalledWith('test-contact-id');
      expect(mockPublicLinkedInService.enhanceContact).toHaveBeenCalledWith(
        mockEnhancementResult.data.contact
      );
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        ...mockPublicData,
        enrichmentHistory: mockEnhancementResult.data.changes,
        relationships: mockEnhancementResult.data.relationships
      });
    });

    it('should fallback to direct enrichment when ContactEnhancementService fails', async () => {
      // Arrange
      const contactData = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockPublicData = {
        linkedin: { name: 'John Doe', headline: 'Software Engineer' },
        wikipedia: null,
        confidence: 0.75
      };

      mockContactEnhancementService.enhanceContact.mockResolvedValue({
        success: false,
        message: 'Enhancement service failed'
      });
      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(mockContactEnhancementService.enhanceContact).toHaveBeenCalledWith('test-contact-id');
      expect(mockPublicLinkedInService.enhanceContact).toHaveBeenCalledWith(contactData);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockPublicData);
    });

    it('should fallback to direct enrichment when ContactEnhancementService throws error', async () => {
      // Arrange
      const contactData = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockPublicData = {
        linkedin: { name: 'John Doe' },
        confidence: 0.7
      };

      mockContactEnhancementService.enhanceContact.mockRejectedValue(
        new Error('Service unavailable')
      );
      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(mockContactEnhancementService.enhanceContact).toHaveBeenCalledWith('test-contact-id');
      expect(mockPublicLinkedInService.enhanceContact).toHaveBeenCalledWith(contactData);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockPublicData);
    });

    it('should use direct enrichment when ContactEnhancementService is not available', async () => {
      // Arrange
      const contactData = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe'
      };

      mockGetServices.mockReturnValue({
        contactEnhancementService: null,
        publicLinkedInScraperService: mockPublicLinkedInService
      } as any);

      const mockPublicData = {
        linkedin: { name: 'John Doe' },
        confidence: 0.8
      };

      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(mockContactEnhancementService.enhanceContact).not.toHaveBeenCalled();
      expect(mockPublicLinkedInService.enhanceContact).toHaveBeenCalledWith(contactData);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockPublicData);
    });

    it('should use direct enrichment when contact has no ID', async () => {
      // Arrange
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockPublicData = {
        linkedin: { name: 'John Doe' },
        confidence: 0.6
      };

      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(mockContactEnhancementService.enhanceContact).not.toHaveBeenCalled();
      expect(mockPublicLinkedInService.enhanceContact).toHaveBeenCalledWith(contactData);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockPublicData);
    });
  });

  describe('Enhanced enrichment validation', () => {
    it('should reject contact without ID when trying to use full enrichment service', async () => {
      // Arrange
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(mockContactEnhancementService.enhanceContact).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.message).toContain('Contact must have an ID for enrichment');
    });

    it('should reject contact without name', async () => {
      // Arrange
      const contactData = {
        id: 'test-contact-id',
        email: 'john@example.com'
      };

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toContain('Contact must have at least first name or last name');
    });

    it('should handle rate limiting properly', async () => {
      // Arrange
      const { rateLimiterManager } = require('../../../src/utils/rateLimiter');
      rateLimiterManager.checkLimit.mockReturnValue({
        allowed: false,
        retryAfter: 1800,
        remainingRequests: 0
      });

      const contactData = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe'
      };

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toContain('LinkedIn enrichment rate limit exceeded');
      expect(result.message).toContain('30 minutes');
    });
  });

  describe('Enhanced enrichment response format', () => {
    it('should return enrichment history and relationships when using full service', async () => {
      // Arrange
      const contactData = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockEnhancementResult = {
        success: true,
        data: {
          contact: { ...contactData, job_title: 'Software Engineer' },
          changes: [
            {
              field: 'job_title',
              oldValue: null,
              newValue: 'Software Engineer',
              confidence: 0.9
            }
          ],
          relationships: [
            {
              id: 'rel-1',
              type: 'colleague',
              person: { name: 'Jane Smith', company: 'Tech Corp' },
              confidence: 0.8
            }
          ],
          rawOutput: 'AI analysis completed'
        }
      };

      const mockPublicData = {
        linkedin: { name: 'John Doe', headline: 'Software Engineer' },
        confidence: 0.85
      };

      mockContactEnhancementService.enhanceContact.mockResolvedValue(mockEnhancementResult);
      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data.enrichmentHistory).toEqual(mockEnhancementResult.data.changes);
      expect(result.data.relationships).toEqual(mockEnhancementResult.data.relationships);
      expect(result.data.linkedin).toEqual(mockPublicData.linkedin);
      expect(result.data.confidence).toBe(mockPublicData.confidence);
    });

    it('should not include enrichment history when using direct enrichment', async () => {
      // Arrange
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockPublicData = {
        linkedin: { name: 'John Doe' },
        confidence: 0.7
      };

      mockPublicLinkedInService.enhanceContact.mockResolvedValue(mockPublicData);

      // Act
      const result = await handleEnhanceContact({}, contactData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockPublicData);
      expect(result.data.enrichmentHistory).toBeUndefined();
      expect(result.data.relationships).toBeUndefined();
    });
  });
});