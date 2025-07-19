import { jest } from '@jest/globals';
import { PublicLinkedInScraperService } from '../../../src/services/linkedin/PublicLinkedInScraperService';
import { logger } from '../../../src/utils/logger';

// Mock the logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

// Mock fetch
global.fetch = jest.fn();

describe('PublicLinkedInScraperService', () => {
  let service: PublicLinkedInScraperService;

  beforeEach(async () => {
    jest.clearAllMocks();
    service = new PublicLinkedInScraperService();
    await service.initialize();
  });

  afterEach(async () => {
    await service.shutdown();
  });

  describe('initialize', () => {
    it('should initialize successfully', async () => {
      const newService = new PublicLinkedInScraperService();
      await expect(newService.initialize()).resolves.not.toThrow();
      expect(logger.info).toHaveBeenCalledWith('Public LinkedIn Scraper Service ready');
    });
  });

  describe('searchLinkedInProfile', () => {
    it('should return mock LinkedIn profile data', async () => {
      const result = await service.searchLinkedInProfile('John Smith');
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.name).toBe('John Smith Example');
      expect(result.data?.profileUrl).toContain('linkedin.com/in/john-smith-example');
    });

    it('should handle search with no matches', async () => {
      const result = await service.searchLinkedInProfile('NonExistent Person XYZ');
      
      expect(result.success).toBe(true);
      // Should still return mock data when no matches found
      expect(result.data).toBeDefined();
      expect(result.data?.name).toBe('John Smith Example');
    });

    it('should handle empty query', async () => {
      const result = await service.searchLinkedInProfile('');
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('searchWikipedia', () => {
    beforeEach(() => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      mockFetch.mockReset();
    });

    it('should search Wikipedia successfully', async () => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      
      // Mock Wikipedia search response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          pages: [{
            title: 'John Doe',
            key: 'John_Doe'
          }]
        })
      } as Response);

      // Mock Wikipedia page response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          title: 'John Doe',
          extract: 'John Doe is a placeholder name.',
          description: 'Placeholder name',
          content_urls: {
            desktop: {
              page: 'https://en.wikipedia.org/wiki/John_Doe'
            }
          }
        })
      } as Response);

      const result = await service.searchWikipedia('John Doe');
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.name).toBe('John Doe');
      expect(result.data?.summary).toBe('John Doe is a placeholder name.');
    });

    it('should handle Wikipedia search with no results', async () => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pages: [] })
      } as Response);

      const result = await service.searchWikipedia('NonexistentPerson');
      
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
      expect(result.message).toBe('No Wikipedia page found');
    });

    it('should handle Wikipedia API errors', async () => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500
      } as Response);

      const result = await service.searchWikipedia('John Doe');
      
      expect(result.success).toBe(false);
      expect(result.message).toContain('Wikipedia search failed');
    });
  });

  describe('enhanceContact', () => {
    it('should enhance contact with both LinkedIn and Wikipedia data', async () => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      
      // Mock Wikipedia responses
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          pages: [{
            title: 'Roger Federer',
            key: 'Roger_Federer'
          }]
        })
      } as Response);

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          title: 'Roger Federer',
          extract: 'Swiss tennis player',
          description: 'Swiss tennis player',
          content_urls: {
            desktop: {
              page: 'https://en.wikipedia.org/wiki/Roger_Federer'
            }
          }
        })
      } as Response);

      const contactData = {
        id: '123',
        first_name: 'Roger',
        last_name: 'Federer',
        email: 'roger@example.com',
        company: 'ATP Tour'
      };

      const result = await service.enhanceContact(contactData);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.confidence).toBeGreaterThan(0);
      expect(result.data?.sources).toContain('LinkedIn');
      expect(result.data?.sources).toContain('Wikipedia');
      expect(result.data?.linkedin).toBeDefined();
      expect(result.data?.wikipedia).toBeDefined();
    });

    it('should handle contact with minimal data', async () => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      
      // Mock empty Wikipedia response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pages: [] })
      } as Response);

      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      const result = await service.enhanceContact(contactData);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.confidence).toBe(0.7); // Only LinkedIn mock data
      expect(result.data?.sources).toContain('LinkedIn');
    });

    it('should reject invalid contact data', async () => {
      const result = await service.enhanceContact(null);
      
      expect(result.success).toBe(false);
      expect(result.message).toContain('Failed to enhance contact');
    });

    it('should reject contact without name', async () => {
      const contactData = {
        email: 'test@example.com'
      };

      const result = await service.enhanceContact(contactData);
      
      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact must have at least a first name or last name');
    });

    it('should handle errors gracefully', async () => {
      const mockFetch = global.fetch as jest.MockedFunction<typeof fetch>;
      
      // Mock fetch to throw error
      mockFetch.mockRejectedValue(new Error('Network error'));

      const contactData = {
        first_name: 'Test',
        last_name: 'User'
      };

      const result = await service.enhanceContact(contactData);
      
      expect(result.success).toBe(true); // Should still succeed with LinkedIn mock data
      expect(result.data?.linkedin).toBeDefined();
      expect(result.data?.wikipedia).toBeUndefined();
    });

    it('should log appropriate messages during enhancement', async () => {
      const contactData = {
        id: '123',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@example.com',
        company: 'Test Company'
      };

      await service.enhanceContact(contactData);

      expect(logger.info).toHaveBeenCalledWith(
        'Enhancing contact with public data',
        expect.objectContaining({
          contactId: '123',
          firstName: 'Test',
          lastName: 'User',
          email: 'test@example.com',
          company: 'Test Company'
        })
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Contact enhancement completed successfully',
        expect.objectContaining({
          contactId: '123',
          fullName: 'Test User',
          confidence: expect.any(Number),
          sources: expect.any(Array)
        })
      );
    });
  });

  describe('mock data generation', () => {
    it('should generate realistic mock LinkedIn data', async () => {
      const result = await service.searchLinkedInProfile('Jane Doe');
      
      // Since we're using mock data, it will return John Smith Example
      expect(result.data).toMatchObject({
        name: 'John Smith Example',
        headline: expect.stringContaining('Professional'),
        company: expect.any(String),
        location: expect.any(String),
        profileUrl: 'https://www.linkedin.com/in/john-smith-example',
        summary: expect.any(String),
        experience: expect.arrayContaining([
          expect.objectContaining({
            title: expect.any(String),
            company: expect.any(String)
          })
        ]),
        education: expect.arrayContaining([
          expect.objectContaining({
            school: expect.any(String),
            degree: expect.any(String),
            field: expect.any(String)
          })
        ])
      });
    });
  });

  describe('shutdown', () => {
    it('should shutdown gracefully', async () => {
      await expect(service.shutdown()).resolves.not.toThrow();
      expect(logger.info).toHaveBeenCalledWith('Shutting down Public LinkedIn Scraper Service');
    });
  });
});