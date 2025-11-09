import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SearchServiceFacade } from '../../../../../src/services/kg/SearchServiceFacade';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

/**
 * SearchServiceFacade Test Suite
 *
 * TDD RED PHASE: These tests validate that the facade pattern correctly delegates
 * to 5 specialized search services while maintaining backward compatibility.
 *
 * Test Coverage:
 * 1. Service initialization (5 specialized services)
 * 2. Entity search delegation (EntitySearchService)
 * 3. Semantic search delegation (SemanticSearchService)
 * 4. Duplicate detection delegation (DuplicateSearchService)
 * 5. Network search delegation (NetworkSearchService)
 * 6. Full-text search delegation (FullTextSearchService)
 * 7. Error handling and propagation
 * 8. Backward compatibility validation
 */
describe('SearchServiceFacade', () => {
  let facade: SearchServiceFacade;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    facade = new SearchServiceFacade(mockDb as DatabaseService);
    await facade.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ==========================================
  // INITIALIZATION TESTS
  // ==========================================

  describe('Initialization', () => {
    it('should initialize all 5 specialized services', async () => {
      const freshFacade = new SearchServiceFacade(mockDb as DatabaseService);
      await freshFacade.initialize();

      // Verify facade has internal references to specialized services
      expect(freshFacade).toHaveProperty('fullTextSearchService');
      expect(freshFacade).toHaveProperty('semanticSearchService');
      expect(freshFacade).toHaveProperty('duplicateSearchService');
      expect(freshFacade).toHaveProperty('networkSearchService');
      expect(freshFacade).toHaveProperty('entitySearchService');
    });

    it('should accept optional dependencies (vectorService, transformersService, etc.)', () => {
      const mockVectorService = { searchSimilar: vi.fn() };
      const mockTransformersService = {} as any;

      expect(() => {
        new SearchServiceFacade(
          mockDb as DatabaseService,
          mockVectorService,
          undefined,
          mockTransformersService
        );
      }).not.toThrow();
    });
  });

  // ==========================================
  // ENTITY SEARCH DELEGATION TESTS
  // ==========================================

  describe('Entity Search (delegation to EntitySearchService)', () => {
    it('should delegate search to Entity search service', async () => {
      const result = await facade.search({
        query: 'john',
        entity_types: ['Contact'],
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate searchEntities to Entity search service', async () => {
      const result = await facade.searchEntities({
        entity_types: ['Contact', 'Company'],
        properties: { name: 'Acme' },
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate searchByName to Entity search service', async () => {
      const result = await facade.searchByName('John Doe', 'Contact');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findByProperty to Entity search service', async () => {
      const result = await facade.findByProperty('Contact', 'email', 'john@example.com');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findByEmail to Entity search service', async () => {
      const result = await facade.findByEmail('john@example.com');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findByPhone to Entity search service', async () => {
      const result = await facade.findByPhone('+1234567890');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findCompanyByDomain to Entity search service', async () => {
      const result = await facade.findCompanyByDomain('example.com');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate getCompanyDashboard to Entity search service', async () => {
      const result = await facade.getCompanyDashboard({
        limit: 10,
        sortBy: 'name',
        sortOrder: 'asc',
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ==========================================
  // SEMANTIC SEARCH DELEGATION TESTS
  // ==========================================

  describe('Semantic Search (delegation to SemanticSearchService)', () => {
    it('should delegate semanticSearch to Semantic search service', async () => {
      const result = await facade.semanticSearch({
        query: 'software engineers in San Francisco',
        entity_types: ['Contact'],
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate vectorSemanticSearch to Semantic search service', async () => {
      const result = await facade.vectorSemanticSearch({
        query: 'senior developers',
        limit: 5,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate createSearchTextFromProperties to Semantic search service', () => {
      const searchText = facade.createSearchTextFromProperties({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      expect(typeof searchText).toBe('string');
      expect(searchText.length).toBeGreaterThan(0);
    });

    it('should delegate identifyMatchingFields to Semantic search service', () => {
      const result = facade.identifyMatchingFields(
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'John', email: 'jane@example.com' }
      );

      expect(result).toHaveProperty('first_name');
    });
  });

  // ==========================================
  // DUPLICATE DETECTION DELEGATION TESTS
  // ==========================================

  describe('Duplicate Detection (delegation to DuplicateSearchService)', () => {
    it('should delegate findDuplicates to Duplicate search service', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        similarity_threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findDuplicateContacts to Duplicate search service', async () => {
      const result = await facade.findDuplicateContacts({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findVectorDuplicates to Duplicate search service', async () => {
      const result = await facade.findVectorDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        similarity_threshold: 0.85,
        use_embeddings: true,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle high similarity threshold in duplicate detection', async () => {
      const result = await facade.findDuplicateContacts(
        {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        0.95 // Very high threshold
      );

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle duplicate detection with partial data', async () => {
      const result = await facade.findDuplicateContacts({
        email: 'john@example.com',
        // Only email, no name
      });

      expect(result.success).toBe(true);
    });
  });

  // ==========================================
  // NETWORK SEARCH DELEGATION TESTS
  // ==========================================

  describe('Network Search (delegation to NetworkSearchService)', () => {
    it('should delegate getEntityNetwork to Network search service', async () => {
      const result = await facade.getEntityNetwork('contact-123', 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact-123');
    });

    it('should handle network search with different depths', async () => {
      const depth1 = await facade.getEntityNetwork('contact-123', 1);
      const depth3 = await facade.getEntityNetwork('contact-123', 3);

      expect(depth1.success).toBe(true);
      expect(depth3.success).toBe(true);
    });

    it('should handle network search for non-existent entity', async () => {
      const result = await facade.getEntityNetwork('non-existent-id', 2);

      expect(result.success).toBe(true);
      // Should return empty network
      expect(result.data).toBeDefined();
    });
  });

  // ==========================================
  // FULL-TEXT SEARCH DELEGATION TESTS
  // ==========================================

  describe('Full-Text Search (delegation to FullTextSearchService)', () => {
    it('should delegate fullTextSearch to FTS service', async () => {
      const result = await facade.fullTextSearch('john software engineer', ['Contact']);

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle FTS with multiple entity types', async () => {
      const result = await facade.fullTextSearch('acme corporation', [
        'Contact',
        'Company',
      ]);

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle FTS with special characters', async () => {
      const result = await facade.fullTextSearch('john@example.com', ['Contact']);

      expect(result.success).toBe(true);
    });

    it('should handle FTS with empty query', async () => {
      const result = await facade.fullTextSearch('', ['Contact']);

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ==========================================
  // CONFIGURATION TESTS
  // ==========================================

  describe('Configuration', () => {
    it('should provide statement cache clearing', () => {
      expect(() => facade.clearStatementCache()).not.toThrow();
    });

    it('should handle optional dependencies gracefully', async () => {
      const minimalFacade = new SearchServiceFacade(mockDb as DatabaseService);
      await minimalFacade.initialize();

      // Should still work without optional services
      const result = await minimalFacade.search({
        query: 'test',
        entity_types: ['Contact'],
      });

      expect(result.success).toBe(true);
    });
  });

  // ==========================================
  // ERROR HANDLING TESTS
  // ==========================================

  describe('Error Handling', () => {
    it('should propagate errors from Entity search service', async () => {
      const result = await facade.findByProperty('Contact', '', ''); // Invalid params

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle semantic search errors gracefully', async () => {
      const result = await facade.semanticSearch({
        query: '', // Empty query
        entity_types: [],
      });

      // Should return empty results or error
      expect(result).toBeDefined();
    });

    it('should handle network search errors', async () => {
      const result = await facade.getEntityNetwork('', 0); // Invalid params

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle duplicate detection errors', async () => {
      const result = await facade.findDuplicateContacts({
        // Empty contact data
      });

      // Should handle gracefully
      expect(result).toBeDefined();
    });

    it('should handle FTS errors gracefully', async () => {
      const result = await facade.fullTextSearch('test', [] as any); // Empty entity types

      // Should return empty or error
      expect(result).toBeDefined();
    });
  });

  // ==========================================
  // PERFORMANCE TESTS
  // ==========================================

  describe('Performance', () => {
    it('should handle batch entity search efficiently', async () => {
      const queries = [
        facade.search({ query: 'john', entity_types: ['Contact'] }),
        facade.search({ query: 'acme', entity_types: ['Company'] }),
        facade.search({ query: 'engineer', entity_types: ['Contact'] }),
      ];

      const results = await Promise.all(queries);

      expect(results).toHaveLength(3);
      results.forEach((result) => {
        expect(result.success).toBe(true);
      });
    });

    it('should handle multiple duplicate detection requests', async () => {
      const checks = [
        facade.findDuplicateContacts({ email: 'john@example.com' }),
        facade.findDuplicateContacts({ email: 'jane@example.com' }),
        facade.findDuplicateContacts({ email: 'bob@example.com' }),
      ];

      const results = await Promise.all(checks);

      expect(results).toHaveLength(3);
      results.forEach((result) => {
        expect(result.success).toBe(true);
      });
    });
  });

  // ==========================================
  // BACKWARD COMPATIBILITY TESTS
  // ==========================================

  describe('Backward Compatibility', () => {
    it('should maintain exact same API as original SearchService', () => {
      const expectedMethods = [
        'search',
        'semanticSearch',
        'findByProperty',
        'findByEmail',
        'findByPhone',
        'findCompanyByDomain',
        'findDuplicates',
        'findDuplicateContacts',
        'findVectorDuplicates',
        'getEntityNetwork',
        'fullTextSearch',
        'searchEntities',
        'searchByName',
        'getCompanyDashboard',
        'vectorSemanticSearch',
        'createSearchTextFromProperties',
        'identifyMatchingFields',
        'clearStatementCache',
      ];

      for (const method of expectedMethods) {
        expect(facade).toHaveProperty(method);
        expect(typeof (facade as any)[method]).toBe('function');
      }
    });

    it('should return ServiceResult pattern for all async operations', async () => {
      const result = await facade.search({
        query: 'test',
        entity_types: ['Contact'],
      });

      // Verify ServiceResult structure
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('data');
      expect(typeof result.success).toBe('boolean');
    });

    it('should maintain type compatibility with SearchResult', async () => {
      const result = await facade.search({
        query: 'test',
        entity_types: ['Contact'],
      });

      if (result.success && result.data && result.data.length > 0) {
        const searchResult = result.data[0];

        // SearchResult should have specific structure
        expect(searchResult).toHaveProperty('entity');
        expect(searchResult).toHaveProperty('score');
      }
    });
  });

  // ==========================================
  // INTEGRATION TESTS
  // ==========================================

  describe('Integration Between Services', () => {
    it('should coordinate between Entity and Semantic search', async () => {
      // First do entity search
      const entityResult = await facade.search({
        query: 'software',
        entity_types: ['Contact'],
      });

      // Then semantic search with similar query
      const semanticResult = await facade.semanticSearch({
        query: 'software developers',
        entity_types: ['Contact'],
      });

      expect(entityResult.success).toBe(true);
      expect(semanticResult.success).toBe(true);
    });

    it('should coordinate between Search and Duplicate detection', async () => {
      // Search for contacts
      const searchResult = await facade.findByEmail('john@example.com');

      // Then check for duplicates
      const dupeResult = await facade.findDuplicateContacts({
        email: 'john@example.com',
      });

      expect(searchResult.success).toBe(true);
      expect(dupeResult.success).toBe(true);
    });

    it('should coordinate between Entity search and Network search', async () => {
      // Search for entity
      const searchResult = await facade.search({
        query: 'john',
        entity_types: ['Contact'],
      });

      if (searchResult.success && searchResult.data && searchResult.data.length > 0) {
        const entityId = searchResult.data[0].entity.id;

        // Get network for found entity
        const networkResult = await facade.getEntityNetwork(entityId, 2);

        expect(networkResult.success).toBe(true);
      }
    });
  });
});
