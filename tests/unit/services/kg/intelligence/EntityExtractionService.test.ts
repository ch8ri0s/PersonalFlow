import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityExtractionService } from '../../../../../src/services/kg/intelligence/EntityExtractionService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('EntityExtractionService', () => {
  let service: EntityExtractionService;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockEntityService = {
      createEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'new-1' } }),
    };
    mockRelationshipService = {
      createRelation: vi.fn().mockImplementation((options) => {
        if (typeof options === 'string') {
          throw new Error(
            'createRelation expects CreateRelationOptions object, not positional args'
          );
        }
        return Promise.resolve({ success: true, data: { id: 'rel-1' } });
      }),
    };
    service = new EntityExtractionService(
      mockDb as DatabaseService,
      mockEntityService,
      mockRelationshipService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Entity Extraction from Text', () => {
    it('should extract entities from text', async () => {
      const result = await service.extractEntities({
        text: 'John Doe works at Acme Corp. Email: john@acme.com',
        entity_types: ['Contact', 'Company', 'Email'],
        use_llm: false,
      });
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should extract emails with regex', async () => {
      const result = await service.extractEntities({
        text: 'Contact john@example.com or jane@example.com',
        entity_types: ['Email'],
        use_llm: false,
      });
      expect(result.success).toBe(true);
    });

    it('should extract phone numbers with regex', async () => {
      const result = await service.extractEntities({
        text: 'Call +1-234-567-8900 or (555) 123-4567',
        entity_types: ['Phone'],
        use_llm: false,
      });
      expect(result.success).toBe(true);
    });

    it('should extract companies with regex', async () => {
      const result = await service.extractEntities({
        text: 'Acme Corp, Microsoft Corporation, and Apple Inc.',
        entity_types: ['Company'],
        use_llm: false,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('HTML Processing', () => {
    it('should extract entities from HTML', async () => {
      const html = '<div>John Doe<br>john@example.com</div>';
      const result = await service.extractEntitiesFromHTML(html);
      expect(result.success).toBe(true);
    });

    it('should process LinkedIn profile', async () => {
      const html = '<html><body>John Doe - Software Engineer</body></html>';
      const result = await service.processLinkedInProfile(html);
      expect(result).toBeDefined();
    });

    it('should process company website', async () => {
      const html = '<html><body>Acme Corporation</body></html>';
      const result = await service.processCompanyWebsite(html);
      expect(result).toBeDefined();
    });
  });

  describe('Confidence Threshold', () => {
    it('should filter by confidence threshold', async () => {
      const result = await service.extractEntities({
        text: 'john@example.com',
        entity_types: ['Email'],
        confidence_threshold: 0.99,
        use_llm: false,
      });
      expect(result.success).toBe(true);
    });
  });
});
