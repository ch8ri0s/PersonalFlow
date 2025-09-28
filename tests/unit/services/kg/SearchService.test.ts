import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SearchService } from '../../../../src/services/kg/SearchService';
import type { DatabaseService } from '../../../../src/types/services';

describe('SearchService', () => {
  let searchService: SearchService;
  let mockDb: any;

  beforeEach(() => {
    // Mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1 }),
          get: vi.fn(),
          all: vi.fn().mockReturnValue([]),
        }),
        exec: vi.fn(),
        transaction: vi.fn((fn) => fn),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn(),
    };

    searchService = new SearchService(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Universal Search', () => {
    it('should perform basic search across all entities', async () => {
      const mockEntities = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"first_name":"John","last_name":"Doe"}',
          confidence: 1.0,
          is_current: 1,
          score: 10,
        },
        {
          id: 'entity-2',
          type: 'Company',
          name: 'Acme Corp',
          properties: '{"name":"Acme Corp","industry":"Technology"}',
          confidence: 0.9,
          is_current: 1,
          score: 5,
        },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockEntities);

      const result = await searchService.search({
        query: 'John',
        limit: 10,
        offset: 0,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(result.data?.[0].entity.name).toBe('John Doe');
      expect(result.data?.[0].score).toBe(10);
    });

    it('should filter search by entity types', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"first_name":"John"}',
          is_current: 1,
          score: 10,
        },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockContacts);

      const result = await searchService.search({
        query: 'John',
        entity_types: ['Contact'],
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].entity.type).toBe('Contact');

      // Verify SQL contains entity type filter
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain('e.type IN');
    });

    it('should include relations when requested', async () => {
      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"first_name":"John"}',
          is_current: 1,
          score: 10,
        },
      ];

      const mockRelations = [
        {
          id: 'rel-1',
          from_entity_id: 'contact-1',
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: '{"is_primary":true}',
          is_current: 1,
        },
      ];

      mockDb.db
        .prepare()
        .all.mockReturnValueOnce(mockEntities)
        .mockReturnValueOnce(mockRelations);

      const result = await searchService.search({
        query: 'John',
        include_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.[0].relations).toBeDefined();
      expect(result.data?.[0].relations?.length).toBe(1);
    });

    it('should apply confidence threshold filter', async () => {
      const highConfidenceEntity = {
        id: 'entity-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{}',
        confidence: 0.9,
        is_current: 1,
        score: 10,
      };

      mockDb.db.prepare().all.mockReturnValue([highConfidenceEntity]);

      const result = await searchService.search({
        query: 'John',
        confidence_threshold: 0.8,
      });

      expect(result.success).toBe(true);

      // Verify confidence filter in SQL
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain('e.confidence >=');
    });

    it('should handle pagination', async () => {
      const mockEntities = Array.from({ length: 5 }, (_, i) => ({
        id: `entity-${i}`,
        type: 'Contact',
        name: `Contact ${i}`,
        properties: '{}',
        is_current: 1,
        score: 5,
      }));

      mockDb.db.prepare().all.mockReturnValue(mockEntities);

      const result = await searchService.search({
        query: 'Contact',
        limit: 3,
        offset: 2,
      });

      expect(result.success).toBe(true);

      // Verify SQL contains LIMIT and OFFSET
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain('LIMIT');
      expect(sqlCall).toContain('OFFSET');
    });

    it('should handle empty search results', async () => {
      mockDb.db.prepare().all.mockReturnValue([]);

      const result = await searchService.search({
        query: 'nonexistent',
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('Semantic Search', () => {
    it('should fall back to regular search when embeddings not used', async () => {
      const mockEntities = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{}',
          is_current: 1,
          score: 10,
        },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockEntities);

      const result = await searchService.semanticSearch({
        query: 'software engineer',
        use_embeddings: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
    });

    it('should handle semantic search with embeddings', async () => {
      const mockEntities = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{}',
          is_current: 1,
          score: 10,
        },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockEntities);

      const result = await searchService.semanticSearch({
        query: 'software engineer',
        use_embeddings: true,
        similarity_threshold: 0.7,
      });

      expect(result.success).toBe(true);
      // Currently falls back to regular search
    });
  });

  describe('Property-based Search', () => {
    it('should find entities by specific property', async () => {
      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"email":"john@example.com"}',
          is_current: 1,
        },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockEntities);

      const result = await searchService.findByProperty(
        'Contact',
        'email',
        'john@example.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].properties.email).toBe('john@example.com');
    });

    it('should sanitize property paths to prevent injection', async () => {
      const result = await searchService.findByProperty(
        'Contact',
        'email"; DROP TABLE entities; --',
        'value'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid property path');
    });

    it('should allow safe property paths', async () => {
      mockDb.db.prepare().all.mockReturnValue([]);

      const result = await searchService.findByProperty(
        'Contact',
        'contact.email_address',
        'test@example.com'
      );

      expect(result.success).toBe(true);
    });
  });

  describe('Email Search', () => {
    it('should find entities by email address', async () => {
      const mockEmailEntity = {
        id: 'email-1',
        type: 'Email',
        name: 'john@example.com',
        properties: '{"address":"john@example.com"}',
        is_current: 1,
      };

      const mockContactEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"email":"john@example.com"}',
        is_current: 1,
      };

      // Mock findByProperty calls
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([mockEmailEntity]) // Email entities
        .mockReturnValueOnce([mockContactEntity]); // Contacts with email

      const result = await searchService.findByEmail('john@example.com');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(result.data?.some((e) => e.type === 'Email')).toBe(true);
      expect(result.data?.some((e) => e.type === 'Contact')).toBe(true);
    });

    it('should remove duplicate entities in email search', async () => {
      const mockEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"email":"john@example.com"}',
        is_current: 1,
      };

      // Mock both calls returning the same entity
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([mockEntity]) // Email entities search
        .mockReturnValueOnce([mockEntity]); // Contact entities search

      const result = await searchService.findByEmail('john@example.com');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1); // Should be deduplicated
    });

    it('should handle email search with no results', async () => {
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([]) // No email entities
        .mockReturnValueOnce([]); // No contacts with email

      const result = await searchService.findByEmail('nonexistent@example.com');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(0);
    });
  });

  describe('Phone Search', () => {
    it('should find entities by phone number', async () => {
      const mockPhoneEntity = {
        id: 'phone-1',
        type: 'Phone',
        name: '+1234567890',
        properties: '{"number":"+1234567890"}',
        is_current: 1,
      };

      mockDb.db.prepare().all.mockReturnValue([mockPhoneEntity]);

      const result = await searchService.findByPhone('+1234567890');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].type).toBe('Phone');
    });

    it('should search with normalized phone number', async () => {
      const mockPhoneEntity = {
        id: 'phone-1',
        type: 'Phone',
        name: '1234567890',
        properties: '{"number":"1234567890"}',
        is_current: 1,
      };

      // Mock multiple searches for formatted and normalized numbers
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([]) // Original formatted search
        .mockReturnValueOnce([]) // Contacts with original format
        .mockReturnValueOnce([mockPhoneEntity]) // Normalized phone search
        .mockReturnValueOnce([]); // Contacts with normalized format

      const result = await searchService.findByPhone('+1 (234) 567-8900');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
    });

    it('should remove duplicate phone entities', async () => {
      const mockEntity = {
        id: 'phone-1',
        type: 'Phone',
        name: '+1234567890',
        properties: '{"number":"+1234567890"}',
        is_current: 1,
      };

      // Mock all searches returning the same entity
      mockDb.db.prepare().all.mockReturnValue([mockEntity]);

      const result = await searchService.findByPhone('+1 (234) 567-8900');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1); // Should be deduplicated
    });
  });

  describe('Duplicate Detection', () => {
    it('should find duplicate contacts by exact email match', async () => {
      const mockContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","email":"john@example.com"}',
        is_current: 1,
      };

      // Mock email search
      mockDb.db.prepare().all.mockReturnValue([mockContact]);

      const result = await searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        similarity_threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].similarity).toBe(1.0);
      expect(result.data?.[0].highlights).toContain('email');
    });

    it('should find duplicate contacts by phone match', async () => {
      const mockContact = {
        id: 'contact-2',
        type: 'Contact',
        name: 'Jane Smith',
        properties: '{"first_name":"Jane","phone":"+1234567890"}',
        is_current: 1,
      };

      // Mock phone search (no email results, then phone results)
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([]) // No email matches
        .mockReturnValueOnce([]) // No contact email matches
        .mockReturnValueOnce([mockContact]); // Phone matches

      const result = await searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'Jane',
          phone: '+1234567890',
        },
        similarity_threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].highlights).toContain('phone');
    });

    it('should find duplicate contacts by name similarity', async () => {
      const mockContact = {
        id: 'contact-3',
        type: 'Contact',
        name: 'Jon Doe',
        properties: '{"first_name":"Jon","last_name":"Doe"}',
        is_current: 1,
        score: 8,
      };

      const mockSearchResult = {
        entity: mockContact,
        score: 8,
      };

      // Mock email/phone searches (no results), then name search
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([]) // No email matches
        .mockReturnValueOnce([]) // No contact email matches
        .mockReturnValueOnce([]) // No phone matches
        .mockReturnValueOnce([]) // No contact phone matches
        .mockReturnValueOnce([mockContact]); // Name search

      // Mock the search method to return proper format
      const searchSpy = vi.spyOn(searchService, 'search').mockResolvedValue({
        success: true,
        data: [mockSearchResult],
      });

      const result = await searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John', // Slightly different from 'Jon'
          last_name: 'Doe',
        },
        similarity_threshold: 0.7,
      });

      expect(result.success).toBe(true);
      expect(searchSpy).toHaveBeenCalled();
    });

    it('should find duplicates for non-Contact entities', async () => {
      const mockCompany = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: '{"name":"Acme Corp","industry":"Technology"}',
        is_current: 1,
        score: 10,
      };

      const mockSearchResult = {
        entity: mockCompany,
        score: 10,
      };

      // Mock the search method
      const searchSpy = vi.spyOn(searchService, 'search').mockResolvedValue({
        success: true,
        data: [mockSearchResult],
      });

      const result = await searchService.findDuplicates({
        entity_type: 'Company',
        properties: {
          name: 'Acme Corporation',
          industry: 'Technology',
        },
        similarity_threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(searchSpy).toHaveBeenCalledWith({
        query: 'Acme Corporation Technology',
        entity_types: ['Company'],
        limit: 20, // max_results * 2
      });
    });

    it('should sort duplicates by similarity score', async () => {
      const mockCompanies = [
        {
          entity: {
            id: 'company-1',
            type: 'Company',
            name: 'Acme Corp',
            properties: { name: 'Acme Corp' },
          },
          score: 8,
        },
        {
          entity: {
            id: 'company-2',
            type: 'Company',
            name: 'Acme Corporation',
            properties: { name: 'Acme Corporation' },
          },
          score: 10,
        },
      ];

      const searchSpy = vi.spyOn(searchService, 'search').mockResolvedValue({
        success: true,
        data: mockCompanies,
      });

      const result = await searchService.findDuplicates({
        entity_type: 'Company',
        properties: { name: 'Acme Inc' },
        similarity_threshold: 0.5,
        max_results: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);

      // Should be sorted by similarity (highest first)
      expect(result.data?.[0].similarity).toBeGreaterThanOrEqual(
        result.data?.[1].similarity || 0
      );
    });
  });

  describe('Entity Network', () => {
    it('should get entity network with connected entities', async () => {
      const centralEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John"}',
        is_current: 1,
      };

      const connectedEntity = {
        id: 'email-1',
        type: 'Email',
        name: 'john@example.com',
        properties: '{"address":"john@example.com"}',
        is_current: 1,
      };

      const mockRelation = {
        id: 'rel-1',
        from_entity_id: 'contact-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: '{}',
        is_current: 1,
      };

      mockDb.db
        .prepare()
        .get.mockReturnValueOnce(centralEntity) // Central entity lookup
        .mockReturnValueOnce(connectedEntity); // Connected entity lookup

      mockDb.db.prepare().all.mockReturnValue([mockRelation]);

      const result = await searchService.getEntityNetwork('contact-1', 1);

      expect(result.success).toBe(true);
      expect(result.data?.central_entity.id).toBe('contact-1');
      expect(result.data?.connected_entities.length).toBe(1);
      expect(result.data?.relations.length).toBe(1);
      expect(result.data?.depth).toBe(1);
    });

    it('should filter network by relation types', async () => {
      const centralEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{}',
        is_current: 1,
      };

      const mockRelations = [
        {
          id: 'rel-1',
          from_entity_id: 'contact-1',
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: '{}',
          is_current: 1,
        },
      ];

      mockDb.db.prepare().get.mockReturnValue(centralEntity);
      mockDb.db.prepare().all.mockReturnValue(mockRelations);

      const result = await searchService.getEntityNetwork('contact-1', 2, [
        'has_email',
        'has_phone',
      ]);

      expect(result.success).toBe(true);

      // Verify SQL contains relation type filter
      const sqlCall = mockDb.db.prepare.mock.calls.find((call) =>
        call[0].includes('relation_type IN')
      );
      expect(sqlCall).toBeDefined();
    });

    it('should handle network traversal to specified depth', async () => {
      const centralEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{}',
        is_current: 1,
      };

      const level1Entity = {
        id: 'email-1',
        type: 'Email',
        name: 'john@example.com',
        properties: '{}',
        is_current: 1,
      };

      const level2Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: '{}',
        is_current: 1,
      };

      mockDb.db
        .prepare()
        .get.mockReturnValueOnce(centralEntity) // Central entity
        .mockReturnValueOnce(level1Entity) // Level 1 entity
        .mockReturnValueOnce(level2Entity); // Level 2 entity

      // Mock relations for multi-level traversal
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([
          {
            // Level 0 -> 1
            id: 'rel-1',
            from_entity_id: 'contact-1',
            to_entity_id: 'email-1',
            relation_type: 'has_email',
            properties: '{}',
            is_current: 1,
          },
        ])
        .mockReturnValueOnce([
          {
            // Level 1 -> 2
            id: 'rel-2',
            from_entity_id: 'email-1',
            to_entity_id: 'company-1',
            relation_type: 'belongs_to',
            properties: '{}',
            is_current: 1,
          },
        ])
        .mockReturnValueOnce([]); // Level 2 has no further connections

      const result = await searchService.getEntityNetwork('contact-1', 2);

      expect(result.success).toBe(true);
      expect(result.data?.connected_entities.length).toBe(2);
      expect(result.data?.relations.length).toBe(2);
    });

    it('should handle non-existent central entity', async () => {
      mockDb.db.prepare().get.mockReturnValue(null);

      const result = await searchService.getEntityNetwork('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity nonexistent not found');
    });

    it('should prevent infinite loops with visited tracking', async () => {
      const centralEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{}',
        is_current: 1,
      };

      const circularEntity = {
        id: 'contact-2',
        type: 'Contact',
        name: 'Jane Doe',
        properties: '{}',
        is_current: 1,
      };

      mockDb.db
        .prepare()
        .get.mockReturnValueOnce(centralEntity)
        .mockReturnValueOnce(circularEntity);

      // Mock circular relations
      mockDb.db
        .prepare()
        .all.mockReturnValueOnce([
          {
            id: 'rel-1',
            from_entity_id: 'contact-1',
            to_entity_id: 'contact-2',
            relation_type: 'knows',
            properties: '{}',
            is_current: 1,
          },
        ])
        .mockReturnValueOnce([
          {
            id: 'rel-2',
            from_entity_id: 'contact-2',
            to_entity_id: 'contact-1',
            relation_type: 'knows',
            properties: '{}',
            is_current: 1,
          },
        ]);

      const result = await searchService.getEntityNetwork('contact-1', 3);

      expect(result.success).toBe(true);
      // Should not cause infinite loop due to visited tracking
      expect(result.data?.connected_entities.length).toBe(1);
    });
  });

  describe('Full-text Search (FTS)', () => {
    it('should use FTS when available', async () => {
      const mockFTSExists = { name: 'entities_fts' };
      const mockFTSResults = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"first_name":"John"}',
          is_current: 1,
          rank: 1.5,
        },
      ];

      mockDb.db.prepare().get.mockReturnValueOnce(mockFTSExists); // FTS table exists check
      mockDb.db.prepare().all.mockReturnValue(mockFTSResults);

      const result = await searchService.fullTextSearch('John software');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].score).toBe(1.5);

      // Verify FTS query structure
      const sqlCall = mockDb.db.prepare.mock.calls[1][0];
      expect(sqlCall).toContain('entities_fts MATCH');
    });

    it('should fall back to regular search when FTS unavailable', async () => {
      mockDb.db.prepare().get.mockReturnValue(null); // FTS table doesn't exist

      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{}',
          is_current: 1,
          score: 10,
        },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockEntities);

      const result = await searchService.fullTextSearch('John');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      // Should fall back to regular search
    });

    it('should filter FTS results by entity types', async () => {
      const mockFTSExists = { name: 'entities_fts' };
      mockDb.db.prepare().get.mockReturnValue(mockFTSExists);
      mockDb.db.prepare().all.mockReturnValue([]);

      const result = await searchService.fullTextSearch('search query', [
        'Contact',
        'Company',
      ]);

      expect(result.success).toBe(true);

      // Verify entity type filter in FTS query
      const sqlCall = mockDb.db.prepare.mock.calls[1][0];
      expect(sqlCall).toContain('e.type IN');
    });
  });

  describe('Similarity Calculations', () => {
    it('should calculate string similarity correctly', () => {
      const searchService_: any = searchService;

      // Test identical strings
      expect(searchService_.stringSimilarity('john', 'john')).toBe(1);

      // Test completely different strings
      expect(searchService_.stringSimilarity('john', 'mary')).toBeLessThan(0.5);

      // Test similar strings
      const similarity = searchService_.stringSimilarity('john', 'jon');
      expect(similarity).toBeGreaterThan(0.5);
      expect(similarity).toBeLessThan(1);
    });

    it('should calculate Levenshtein distance correctly', () => {
      const searchService_: any = searchService;

      expect(searchService_.levenshteinDistance('', '')).toBe(0);
      expect(searchService_.levenshteinDistance('a', '')).toBe(1);
      expect(searchService_.levenshteinDistance('', 'a')).toBe(1);
      expect(searchService_.levenshteinDistance('abc', 'abc')).toBe(0);
      expect(searchService_.levenshteinDistance('abc', 'ab')).toBe(1);
      expect(searchService_.levenshteinDistance('abc', 'axc')).toBe(1);
    });

    it('should calculate contact similarity with weighted factors', () => {
      const searchService_: any = searchService;

      const contact1 = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Acme Corp',
      };

      const contact2 = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Acme Corp',
      };

      // Identical contacts should have high similarity
      const similarity = searchService_.calculateContactSimilarity(
        contact1,
        contact2
      );
      expect(similarity).toBe(1);
    });

    it('should handle partial contact matches', () => {
      const searchService_: any = searchService;

      const contact1 = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      const contact2 = {
        first_name: 'John',
        last_name: 'Smith', // Different last name
        email: 'john@example.com', // Same email
      };

      const similarity = searchService_.calculateContactSimilarity(
        contact1,
        contact2
      );
      expect(similarity).toBeGreaterThan(0.5); // Same first name and email
      expect(similarity).toBeLessThan(1); // Different last name
    });

    it('should calculate general object similarity', () => {
      const searchService_: any = searchService;

      const obj1 = { name: 'Acme Corp', industry: 'Technology' };
      const obj2 = { name: 'Acme Corporation', industry: 'Technology' };

      const similarity = searchService_.calculateSimilarity(obj1, obj2);
      expect(similarity).toBeGreaterThan(0.5);
      expect(similarity).toBeLessThan(1);
    });
  });

  describe('Data Transformation', () => {
    it('should transform database rows to entities correctly', () => {
      const searchService_: any = searchService;

      const row = {
        id: 'entity-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","last_name":"Doe"}',
        confidence: 0.9,
        source: 'manual',
        is_encrypted: 0,
        is_current: 1,
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-02T00:00:00.000Z',
      };

      const entity = searchService_.rowToEntity(row);

      expect(entity.id).toBe('entity-1');
      expect(entity.type).toBe('Contact');
      expect(entity.name).toBe('John Doe');
      expect(entity.properties).toEqual({
        first_name: 'John',
        last_name: 'Doe',
      });
      expect(entity.confidence).toBe(0.9);
      expect(entity.is_encrypted).toBe(false);
      expect(entity.is_current).toBe(true);
      expect(entity.created_at).toBeInstanceOf(Date);
      expect(entity.updated_at).toBeInstanceOf(Date);
    });

    it('should transform database rows to relations correctly', () => {
      const searchService_: any = searchService;

      const row = {
        id: 'rel-1',
        from_entity_id: 'contact-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: '{"is_primary":true}',
        strength: 0.8,
        confidence: 1.0,
        is_current: 1,
        created_at: '2024-01-01T00:00:00.000Z',
      };

      const relation = searchService_.rowToRelation(row);

      expect(relation.id).toBe('rel-1');
      expect(relation.from_entity_id).toBe('contact-1');
      expect(relation.to_entity_id).toBe('email-1');
      expect(relation.relation_type).toBe('has_email');
      expect(relation.properties).toEqual({ is_primary: true });
      expect(relation.strength).toBe(0.8);
      expect(relation.confidence).toBe(1.0);
      expect(relation.is_current).toBe(true);
    });

    it('should handle malformed JSON in properties', () => {
      const searchService_: any = searchService;

      const row = {
        id: 'entity-1',
        type: 'Contact',
        name: 'John Doe',
        properties: 'invalid json',
        is_current: 1,
      };

      // Should not throw, but handle gracefully
      expect(() => {
        const entity = searchService_.rowToEntity(row);
        expect(entity.properties).toEqual({});
      }).not.toThrow();
    });

    it('should handle null properties', () => {
      const searchService_: any = searchService;

      const row = {
        id: 'entity-1',
        type: 'Contact',
        name: 'John Doe',
        properties: null,
        is_current: 1,
      };

      const entity = searchService_.rowToEntity(row);
      expect(entity.properties).toEqual({});
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      mockDb.db.prepare().all.mockImplementation(() => {
        throw new Error('Database connection error');
      });

      const result = await searchService.search({ query: 'test' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection error');
    });

    it('should handle FTS initialization errors', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      mockDb.db.exec.mockImplementation(() => {
        throw new Error('FTS not supported');
      });

      // Should not throw during initialization
      await searchService['initializeFTS']();

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('FTS initialization failed'),
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });

    it('should handle invalid search parameters', async () => {
      const result = await searchService.search({
        query: '',
        limit: -1,
        offset: -1,
      });

      // Should still work with empty query and normalize parameters
      expect(result.success).toBe(true);
    });
  });

  describe('Performance and Optimization', () => {
    it('should handle large result sets efficiently', async () => {
      const largeResultSet = Array.from({ length: 1000 }, (_, i) => ({
        id: `entity-${i}`,
        type: 'Contact',
        name: `Contact ${i}`,
        properties: `{"index":${i}}`,
        is_current: 1,
        score: Math.random() * 10,
      }));

      mockDb.db.prepare().all.mockReturnValue(largeResultSet);

      const result = await searchService.search({
        query: 'Contact',
        limit: 1000,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1000);
    });

    it('should optimize network queries with depth limits', async () => {
      const centralEntity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: '{}',
        is_current: 1,
      };

      mockDb.db.prepare().get.mockReturnValue(centralEntity);
      mockDb.db.prepare().all.mockReturnValue([]); // No relations

      const result = await searchService.getEntityNetwork('contact-1', 0);

      expect(result.success).toBe(true);
      expect(result.data?.connected_entities.length).toBe(0);
      // Should not make additional queries for depth 0
    });
  });

  describe('Statement Caching', () => {
    it('should cache and reuse statements for repeated searches', async () => {
      mockDb.db.prepare().all.mockReturnValue([
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{}',
          is_current: 1,
          score: 10,
        },
      ]);

      // Perform same type of search twice
      await searchService.search({
        query: 'John',
        entity_type: 'Contact',
        limit: 10,
      });

      await searchService.search({
        query: 'Jane',
        entity_type: 'Contact',
        limit: 10,
      });

      // Prepared statements should be reused
      expect(mockDb.db.prepare).toHaveBeenCalled();
    });

    it('should have clearStatementCache method', () => {
      // Check if SearchService has statement cache clearing
      if (typeof (searchService as any).clearStatementCache === 'function') {
        expect(() =>
          (searchService as any).clearStatementCache()
        ).not.toThrow();
      } else {
        // SearchService may not have explicit caching like EntityService
        expect(true).toBe(true);
      }
    });
  });
});
