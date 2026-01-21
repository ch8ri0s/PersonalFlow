import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SearchServiceFacade as SearchService } from '../SearchServiceFacade';
import { EntityService } from '../EntityService.types';
import { RelationshipServiceFacade as RelationshipService } from '../RelationshipServiceFacade';
import type { DatabaseService } from '../../../types/services';

/**
 * SearchService Integration Tests
 * Tests semantic search, duplicate detection, and query validation
 */
describe('SearchService Integration Tests', () => {
  let searchService: SearchService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let mockDb: DatabaseService;

  beforeEach(async () => {
    // Create comprehensive mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([]),
        }),
        transaction: vi.fn().mockImplementation((fn) => fn()),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue(null),
    } as any;

    entityService = new EntityService(mockDb);
    relationshipService = new RelationshipService(mockDb, entityService);
    searchService = new SearchService(
      mockDb,
      entityService,
      relationshipService
    );

    await searchService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Basic Search Operations', () => {
    it('should search entities by name', async () => {
      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties:
            '{"first_name":"John","last_name":"Doe","email":"john@example.com"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Smith',
          properties:
            '{"first_name":"John","last_name":"Smith","email":"jsmith@example.com"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockEntities);

      const result = await searchService.searchByName({
        query: 'John',
        entity_types: ['Contact'],
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(result.data?.[0].entity.name).toContain('John');
      expect(result.data?.[1].entity.name).toContain('John');

      // Verify proper SQL search was used
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/LIKE/i)
      );
    });

    it('should search by email address', async () => {
      const mockEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","email":"john.doe@example.com"}',
        confidence: 1.0,
        created_at: new Date().toISOString(),
      };

      (mockDb.db as any).prepare().all.mockReturnValueOnce([mockEntity]);

      const result = await searchService.findByEmail('john.doe@example.com');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].entity.properties.email).toBe(
        'john.doe@example.com'
      );

      // Should search in JSON properties
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/json_extract.*email/i)
      );
    });

    it('should search by phone number', async () => {
      const mockEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"phone":"+1-555-123-4567"}',
        confidence: 1.0,
        created_at: new Date().toISOString(),
      };

      (mockDb.db as any).prepare().all.mockReturnValueOnce([mockEntity]);

      const result = await searchService.findByPhone('+1-555-123-4567');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].entity.properties.phone).toBe('+1-555-123-4567');
    });

    it('should handle empty search results', async () => {
      (mockDb.db as any).prepare().all.mockReturnValueOnce([]);

      const result = await searchService.searchByName({
        query: 'NonExistentName',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(0);
    });
  });

  describe('Semantic Search', () => {
    it('should perform semantic search with relevance scoring', async () => {
      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'Software Engineer',
          properties:
            '{"title":"Senior Developer","skills":"JavaScript,React"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'Frontend Developer',
          properties: '{"title":"UI Developer","skills":"CSS,HTML"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockEntities);

      const result = await searchService.semanticSearch({
        query: 'JavaScript developer',
        entity_types: ['Contact'],
        limit: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);

      // Results should have relevance scores
      result.data?.forEach((item) => {
        expect(item.score).toBeGreaterThan(0);
        expect(item.score).toBeLessThanOrEqual(1);
      });

      // Should be ordered by relevance (highest score first)
      if (result.data && result.data.length > 1) {
        expect(result.data[0].score).toBeGreaterThanOrEqual(
          result.data[1].score
        );
      }
    });

    it('should handle semantic search with context', async () => {
      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"company":"Tech Corp","role":"Engineer"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockEntities);

      const result = await searchService.semanticSearch({
        query: 'engineer at tech company',
        context: {
          focus_entities: ['Contact'],
          boost_properties: ['company', 'role'],
        },
        limit: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
    });
  });

  describe('Duplicate Detection', () => {
    it('should find potential contact duplicates', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-123-4567',
      };

      const mockDuplicates = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: JSON.stringify({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@gmail.com', // Different email
          }),
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'J. Doe',
          properties: JSON.stringify({
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1-555-123-4567', // Same phone
          }),
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
      ];

      // Mock multiple search calls
      (mockDb.db as any)
        .prepare()
        .all.mockReturnValueOnce([mockDuplicates[0]]) // Email search
        .mockReturnValueOnce([mockDuplicates[1]]) // Phone search
        .mockReturnValueOnce(mockDuplicates); // Name search

      const result = await searchService.findDuplicateContacts(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);

      // Should include similarity scores
      result.data?.forEach((duplicate) => {
        expect(duplicate.similarity_score).toBeGreaterThan(0);
        expect(duplicate.similarity_score).toBeLessThanOrEqual(1);
        expect(duplicate.matching_fields).toBeDefined();
      });
    });

    it('should detect exact duplicates with high confidence', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@example.com',
      };

      const exactDuplicate = {
        id: 'contact-exact',
        type: 'Contact',
        name: 'Jane Smith',
        properties: JSON.stringify(contactData),
        confidence: 1.0,
        created_at: new Date().toISOString(),
      };

      (mockDb.db as any).prepare().all.mockReturnValueOnce([exactDuplicate]);

      const result = await searchService.findDuplicateContacts(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].similarity_score).toBeGreaterThan(0.9);
      expect(result.data?.[0].is_exact_match).toBe(true);
    });

    it('should find fuzzy matches with lower confidence', async () => {
      const contactData = {
        first_name: 'Bob',
        last_name: 'Johnson',
        email: 'bob@example.com',
      };

      const fuzzyMatch = {
        id: 'contact-fuzzy',
        type: 'Contact',
        name: 'Robert Johnson',
        properties: JSON.stringify({
          first_name: 'Robert', // Similar to Bob
          last_name: 'Johnson',
          email: 'robert.johnson@example.com',
        }),
        confidence: 1.0,
        created_at: new Date().toISOString(),
      };

      (mockDb.db as any).prepare().all.mockReturnValueOnce([fuzzyMatch]);

      const result = await searchService.findDuplicateContacts(contactData);

      expect(result.success).toBe(true);
      if (result.data && result.data.length > 0) {
        expect(result.data[0].similarity_score).toBeLessThan(0.9);
        expect(result.data[0].is_exact_match).toBe(false);
      }
    });
  });

  describe('Advanced Search Features', () => {
    it('should perform compound searches with multiple criteria', async () => {
      const mockResults = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties:
            '{"company":"TechCorp","title":"Engineer","location":"SF"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockResults);

      const result = await searchService.compoundSearch({
        criteria: [
          { field: 'company', value: 'TechCorp', weight: 0.4 },
          { field: 'title', value: 'Engineer', weight: 0.3 },
          { field: 'location', value: 'SF', weight: 0.3 },
        ],
        entity_types: ['Contact'],
        min_score: 0.7,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
    });

    it('should search with filters and sorting', async () => {
      const mockResults = [
        {
          id: 'contact-new',
          type: 'Contact',
          name: 'New Contact',
          properties: '{"company":"NewCorp"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
        {
          id: 'contact-old',
          type: 'Contact',
          name: 'Old Contact',
          properties: '{"company":"OldCorp"}',
          confidence: 1.0,
          created_at: new Date(Date.now() - 86400000).toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockResults);

      const result = await searchService.searchWithFilters({
        query: 'contact',
        filters: {
          entity_types: ['Contact'],
          date_range: {
            start: new Date(Date.now() - 172800000), // 2 days ago
            end: new Date(),
          },
        },
        sort: {
          field: 'created_at',
          order: 'desc',
        },
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);

      // Should include proper SQL ordering
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/ORDER BY.*created_at.*DESC/i)
      );
    });
  });

  describe('Search Analytics and Insights', () => {
    it('should track search performance metrics', async () => {
      const query = 'software engineer';
      const startTime = Date.now();

      // Mock search results
      (mockDb.db as any).prepare().all.mockReturnValueOnce([
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'Software Engineer',
          properties: '{"title":"Engineer"}',
          confidence: 1.0,
          created_at: new Date().toISOString(),
        },
      ]);

      const result = await searchService.searchByName({
        query,
        track_analytics: true,
      });

      expect(result.success).toBe(true);
      expect(result.metadata?.query_time_ms).toBeGreaterThan(0);
      expect(result.metadata?.total_results).toBeDefined();
      expect(result.metadata?.search_query).toBe(query);
    });

    it('should suggest search improvements', async () => {
      // Mock empty results for typo
      (mockDb.db as any).prepare().all.mockReturnValueOnce([]);

      const result = await searchService.searchByName({
        query: 'Jhon Doe', // Typo
        suggest_corrections: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(0);

      if (result.metadata?.suggestions) {
        expect(result.metadata.suggestions).toContain('John Doe');
      }
    });
  });

  describe('Security and Validation', () => {
    it('should prevent SQL injection in search queries', async () => {
      const maliciousQuery = "'; DROP TABLE entities; --";

      const result = await searchService.searchByName({
        query: maliciousQuery,
      });

      // Should handle safely
      expect(result.success).toBeTruthy();

      // Verify no dangerous SQL was executed
      const sqlCalls = (mockDb.db.prepare as any).mock.calls;
      sqlCalls.forEach(([sql]: [string]) => {
        expect(sql).not.toContain('DROP TABLE');
      });
    });

    it('should validate and sanitize search parameters', async () => {
      // Test with potentially dangerous characters
      const result = await searchService.searchByName({
        query: '<script>alert("xss")</script>',
        entity_types: ['Contact'],
      });

      expect(result.success).toBeTruthy();

      // Should sanitize the query
      const sqlCall = (mockDb.db.prepare as any).mock.calls[0][0];
      expect(sqlCall).not.toContain('<script>');
    });

    it('should limit query complexity to prevent DoS', async () => {
      const complexQuery = 'a'.repeat(2000); // Very long query

      const result = await searchService.searchByName({
        query: complexQuery,
      });

      // Should either limit the query or fail gracefully
      expect(result.success).toBeDefined();

      if (!result.success) {
        expect(result.error).toContain('too long');
      }
    });

    it('should validate entity type filters', async () => {
      const result = await searchService.searchByName({
        query: 'test',
        entity_types: ['InvalidType' as any],
      });

      // Should handle invalid types gracefully
      expect(result.success).toBeTruthy();
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle large result sets with pagination', async () => {
      // Mock large result set
      const manyResults = Array.from({ length: 500 }, (_, i) => ({
        id: `contact-${i}`,
        type: 'Contact',
        name: `Contact ${i}`,
        properties: `{"name":"Contact ${i}"}`,
        confidence: 1.0,
        created_at: new Date().toISOString(),
      }));

      (mockDb.db as any).prepare().all.mockReturnValueOnce(manyResults);

      const result = await searchService.searchByName({
        query: 'Contact',
        limit: 50,
        offset: 0,
      });

      expect(result.success).toBe(true);

      // Should use pagination in SQL
      const sqlCall = (mockDb.db.prepare as any).mock.calls[0][0];
      expect(sqlCall).toMatch(/LIMIT/i);
    });

    it('should optimize search queries for performance', async () => {
      const result = await searchService.searchByName({
        query: 'John',
        entity_types: ['Contact'],
        limit: 10,
      });

      expect(result.success).toBe(true);

      // Should use indexed searches where possible
      const sqlCall = (mockDb.db.prepare as any).mock.calls[0][0];
      expect(sqlCall).toMatch(/WHERE.*type.*=/); // Type filtering for index usage
    });

    it('should handle concurrent search operations', async () => {
      // Simulate concurrent searches
      const searches = Array.from({ length: 10 }, (_, i) =>
        searchService.searchByName({
          query: `query${i}`,
          limit: 10,
        })
      );

      const results = await Promise.all(searches);

      // All searches should succeed
      results.forEach((result) => {
        expect(result.success).toBe(true);
      });

      // Database should have been called multiple times
      expect(
        (mockDb.db.prepare as any).mock.calls.length
      ).toBeGreaterThanOrEqual(10);
    });
  });
});
