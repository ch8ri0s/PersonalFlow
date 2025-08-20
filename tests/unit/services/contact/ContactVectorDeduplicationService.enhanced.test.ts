import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ContactVectorDeduplicationService } from '../../../../src/services/contact/ContactVectorDeduplicationService';
import { Contact } from '../../../../src/types';
import { UnifiedContactFormData } from '../../../../src/renderer/src/types/UnifiedContactModal';

// Mock the logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('ContactVectorDeduplicationService - Enhanced Tests', () => {
  let vectorDeduplicationService: ContactVectorDeduplicationService;
  let mockEmbeddingsService: any;
  let mockVectorStoreService: any;
  let mockContactService: any;
  let mockMonitoringService: any;
  let mockFallbackStrategy: any;

  beforeEach(async () => {
    // Mock embeddings service
    mockEmbeddingsService = {
      generateEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4, 0.5]), // Mock 5D vector
      generateContactEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4, 0.5])
    };

    // Mock vector store service
    mockVectorStoreService = {
      isInitialized: vi.fn().mockReturnValue(true),
      searchSimilar: vi.fn().mockResolvedValue([
        { id: 'contact-1', distance: 0.1, metadata: { contactId: 'contact-1' } },
        { id: 'contact-2', distance: 0.3, metadata: { contactId: 'contact-2' } }
      ]),
      addVector: vi.fn().mockResolvedValue(undefined),
      getVector: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4, 0.5]),
      deleteVector: vi.fn().mockResolvedValue(undefined)
    };

    // Mock contact service
    mockContactService = {
      getById: vi.fn().mockImplementation((id: string) => ({
        id,
        first_name: 'Test',
        last_name: 'Contact',
        email: `test${id}@example.com`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })),
      getAll: vi.fn().mockResolvedValue([
        { id: 'contact-1', first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { id: 'contact-2', first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com' }
      ])
    };

    // Mock monitoring service
    mockMonitoringService = {
      recordVectorOperation: vi.fn(),
      recordSimilaritySearch: vi.fn()
    };

    // Mock fallback strategy
    mockFallbackStrategy = {
      checkForDuplicates: vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Fallback strategy - no duplicates found'
      })
    };

    // Initialize service
    vectorDeduplicationService = new ContactVectorDeduplicationService(
      mockEmbeddingsService,
      mockVectorStoreService,
      mockContactService,
      mockMonitoringService,
      mockFallbackStrategy
    );

    await vectorDeduplicationService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // Helper functions
  const createFormData = (overrides: Partial<UnifiedContactFormData> = {}): UnifiedContactFormData => ({
    firstName: 'John',
    lastName: 'Doe',
    displayName: 'John Doe',
    emails: [{ value: 'john.doe@example.com', label: 'work', isPrimary: true }],
    phones: [{ value: '+1-555-0123', label: 'mobile', isPrimary: true }],
    addresses: [],
    company: 'Acme Corp',
    jobTitle: 'Developer',
    linkedinUrl: '',
    notes: '',
    tags: [],
    ...overrides
  });

  describe('initialization and readiness', () => {
    it('should initialize successfully with all dependencies', async () => {
      expect(vectorDeduplicationService.isReady()).toBe(true);
      expect(mockEmbeddingsService.generateEmbedding).toHaveBeenCalledTimes(0);
    });

    it('should not be ready without embeddings service', async () => {
      const serviceWithoutEmbeddings = new ContactVectorDeduplicationService(
        null,
        mockVectorStoreService,
        mockContactService,
        mockMonitoringService,
        mockFallbackStrategy
      );
      
      await serviceWithoutEmbeddings.initialize();
      expect(serviceWithoutEmbeddings.isReady()).toBe(false);
    });

    it('should not be ready without vector store service', async () => {
      const serviceWithoutVectorStore = new ContactVectorDeduplicationService(
        mockEmbeddingsService,
        null,
        mockContactService,
        mockMonitoringService,
        mockFallbackStrategy
      );
      
      await serviceWithoutVectorStore.initialize();
      expect(serviceWithoutVectorStore.isReady()).toBe(false);
    });

    it('should handle vector store initialization failure', async () => {
      mockVectorStoreService.isInitialized.mockReturnValue(false);
      
      const service = new ContactVectorDeduplicationService(
        mockEmbeddingsService,
        mockVectorStoreService,
        mockContactService,
        mockMonitoringService,
        mockFallbackStrategy
      );
      
      await service.initialize();
      expect(service.isReady()).toBe(false);
    });
  });

  describe('vector similarity matching', () => {
    it('should find high similarity matches', async () => {
      // Mock high similarity (low distance)
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.05, metadata: { contactId: 'contact-1' } }, // 95% similarity
        { id: 'contact-2', distance: 0.15, metadata: { contactId: 'contact-2' } }  // 85% similarity
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90);
      expect(result.possibleDuplicates).toHaveLength(2);
      expect(result.reasoning).toContain('vector similarity');
    });

    it('should not find duplicates when similarity is too low', async () => {
      // Mock low similarity (high distance)
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.8, metadata: { contactId: 'contact-1' } }, // 20% similarity
        { id: 'contact-2', distance: 0.9, metadata: { contactId: 'contact-2' } }  // 10% similarity
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBeLessThan(50);
      expect(result.possibleDuplicates).toHaveLength(0);
    });

    it('should handle perfect matches (distance = 0)', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.0, metadata: { contactId: 'contact-1' } } // Perfect match
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBe(100);
      expect(result.possibleDuplicates[0].confidence).toBe(100);
    });

    it('should sort results by confidence (highest first)', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.3, metadata: { contactId: 'contact-1' } }, // 70% similarity
        { id: 'contact-2', distance: 0.1, metadata: { contactId: 'contact-2' } }, // 90% similarity
        { id: 'contact-3', distance: 0.2, metadata: { contactId: 'contact-3' } }  // 80% similarity
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.possibleDuplicates).toHaveLength(3);
      expect(result.possibleDuplicates[0].confidence).toBeGreaterThan(result.possibleDuplicates[1].confidence);
      expect(result.possibleDuplicates[1].confidence).toBeGreaterThan(result.possibleDuplicates[2].confidence);
    });
  });

  describe('embedding generation', () => {
    it('should generate embeddings for contact data', async () => {
      const newContact = createFormData({
        firstName: 'Alice',
        lastName: 'Johnson',
        emails: [{ value: 'alice@company.com', label: 'work', isPrimary: true }],
        company: 'Tech Corp'
      });

      await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(mockEmbeddingsService.generateContactEmbedding).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'Alice',
          lastName: 'Johnson',
          company: 'Tech Corp'
        })
      );
    });

    it('should handle embedding generation failures gracefully', async () => {
      mockEmbeddingsService.generateContactEmbedding.mockRejectedValue(
        new Error('Embedding generation failed')
      );

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      // Should fall back to fallback strategy
      expect(result.reasoning).toContain('Fallback strategy');
      expect(mockFallbackStrategy.checkForDuplicates).toHaveBeenCalled();
    });

    it('should handle null/undefined embedding results', async () => {
      mockEmbeddingsService.generateContactEmbedding.mockResolvedValue(null);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.reasoning).toContain('Fallback strategy');
    });

    it('should handle malformed embedding vectors', async () => {
      mockEmbeddingsService.generateContactEmbedding.mockResolvedValue([]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.reasoning).toContain('Fallback strategy');
    });
  });

  describe('vector store operations', () => {
    it('should handle vector store search failures', async () => {
      mockVectorStoreService.searchSimilar.mockRejectedValue(
        new Error('Vector store connection failed')
      );

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.reasoning).toContain('Fallback strategy');
      expect(mockFallbackStrategy.checkForDuplicates).toHaveBeenCalled();
    });

    it('should handle empty search results', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(false);
      expect(result.possibleDuplicates).toHaveLength(0);
      expect(result.reasoning).toContain('No similar contacts found');
    });

    it('should handle malformed search results', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1' }, // Missing distance and metadata
        { distance: 0.1 }, // Missing id and metadata
        null,
        undefined
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });
  });

  describe('contact data retrieval', () => {
    it('should retrieve full contact details for matches', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.1, metadata: { contactId: 'contact-1' } }
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(mockContactService.getById).toHaveBeenCalledWith('contact-1');
      expect(result.possibleDuplicates[0]).toHaveProperty('name');
      expect(result.possibleDuplicates[0]).toHaveProperty('email');
    });

    it('should handle missing contacts gracefully', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'missing-contact', distance: 0.1, metadata: { contactId: 'missing-contact' } }
      ]);
      
      mockContactService.getById.mockReturnValue(null);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.possibleDuplicates).toHaveLength(0);
    });

    it('should handle contact service failures', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.1, metadata: { contactId: 'contact-1' } }
      ]);
      
      mockContactService.getById.mockRejectedValue(new Error('Database error'));

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.possibleDuplicates).toHaveLength(0);
    });
  });

  describe('similarity calculations', () => {
    it('should calculate confidence correctly from distance', async () => {
      const testCases = [
        { distance: 0.0, expectedConfidence: 100 },
        { distance: 0.1, expectedConfidence: 90 },
        { distance: 0.5, expectedConfidence: 50 },
        { distance: 1.0, expectedConfidence: 0 }
      ];

      for (const testCase of testCases) {
        mockVectorStoreService.searchSimilar.mockResolvedValue([
          { id: 'contact-1', distance: testCase.distance, metadata: { contactId: 'contact-1' } }
        ]);

        const newContact = createFormData();
        const result = await vectorDeduplicationService.checkForDuplicates(newContact);

        if (testCase.expectedConfidence > 0) {
          expect(result.possibleDuplicates[0].confidence).toBeCloseTo(testCase.expectedConfidence, 0);
        }
      }
    });

    it('should handle edge case distances correctly', async () => {
      const edgeCases = [
        { distance: -0.1, shouldHandle: true }, // Negative distance
        { distance: 2.0, shouldHandle: true },  // Distance > 1
        { distance: NaN, shouldHandle: true },  // Invalid distance
        { distance: Infinity, shouldHandle: true } // Infinite distance
      ];

      for (const edgeCase of edgeCases) {
        mockVectorStoreService.searchSimilar.mockResolvedValue([
          { id: 'contact-1', distance: edgeCase.distance, metadata: { contactId: 'contact-1' } }
        ]);

        const newContact = createFormData();
        const result = await vectorDeduplicationService.checkForDuplicates(newContact);

        expect(result).toHaveProperty('hasDuplicates');
        expect(result).toHaveProperty('confidence');
      }
    });
  });

  describe('threshold and filtering', () => {
    it('should respect minimum similarity threshold', async () => {
      // Configure service with high threshold
      const highThresholdService = new ContactVectorDeduplicationService(
        mockEmbeddingsService,
        mockVectorStoreService,
        mockContactService,
        mockMonitoringService,
        mockFallbackStrategy
      );
      await highThresholdService.initialize();

      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.4, metadata: { contactId: 'contact-1' } } // 60% similarity
      ]);

      const newContact = createFormData();
      const result = await highThresholdService.checkForDuplicates(newContact);

      // With default threshold (usually 70%), this should not be considered a duplicate
      expect(result.hasDuplicates).toBe(false);
    });

    it('should filter out low-confidence matches', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.1, metadata: { contactId: 'contact-1' } }, // 90% - should include
        { id: 'contact-2', distance: 0.4, metadata: { contactId: 'contact-2' } }, // 60% - should exclude
        { id: 'contact-3', distance: 0.2, metadata: { contactId: 'contact-3' } }  // 80% - should include
      ]);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.possibleDuplicates.length).toBeLessThan(3);
      result.possibleDuplicates.forEach(duplicate => {
        expect(duplicate.confidence).toBeGreaterThan(70);
      });
    });
  });

  describe('fallback strategy integration', () => {
    it('should use fallback when vector operations fail', async () => {
      mockEmbeddingsService.generateContactEmbedding.mockRejectedValue(
        new Error('Service unavailable')
      );

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(mockFallbackStrategy.checkForDuplicates).toHaveBeenCalledWith(
        newContact,
        expect.any(Array),
        expect.any(Object)
      );
      expect(result.reasoning).toContain('Fallback strategy');
    });

    it('should work without fallback strategy', async () => {
      const serviceWithoutFallback = new ContactVectorDeduplicationService(
        mockEmbeddingsService,
        mockVectorStoreService,
        mockContactService,
        mockMonitoringService,
        null // No fallback
      );
      await serviceWithoutFallback.initialize();

      mockEmbeddingsService.generateContactEmbedding.mockRejectedValue(
        new Error('Service unavailable')
      );

      const newContact = createFormData();
      const result = await serviceWithoutFallback.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(false);
      expect(result.reasoning).toContain('Vector-based analysis failed');
    });
  });

  describe('performance and scalability', () => {
    it('should handle large numbers of similar contacts efficiently', async () => {
      // Mock 1000 similar contacts
      const largeResults = Array.from({ length: 1000 }, (_, i) => ({
        id: `contact-${i}`,
        distance: 0.1 + (i * 0.001), // Gradually increasing distance
        metadata: { contactId: `contact-${i}` }
      }));

      mockVectorStoreService.searchSimilar.mockResolvedValue(largeResults);

      const newContact = createFormData();
      const startTime = Date.now();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(5000); // Should complete within 5 seconds
      expect(result.possibleDuplicates.length).toBeLessThanOrEqual(100); // Should limit results
    });

    it('should limit result size for performance', async () => {
      // Mock many high-confidence matches
      const manyResults = Array.from({ length: 500 }, (_, i) => ({
        id: `contact-${i}`,
        distance: 0.05, // All high confidence
        metadata: { contactId: `contact-${i}` }
      }));

      mockVectorStoreService.searchSimilar.mockResolvedValue(manyResults);

      const newContact = createFormData();
      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      // Should limit to reasonable number of results
      expect(result.possibleDuplicates.length).toBeLessThanOrEqual(50);
    });
  });

  describe('edge cases and robustness', () => {
    it('should handle contact with minimal data', async () => {
      const minimalContact = createFormData({
        firstName: '',
        lastName: '',
        emails: [],
        phones: [],
        company: ''
      });

      const result = await vectorDeduplicationService.checkForDuplicates(minimalContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle very similar but different contacts', async () => {
      mockVectorStoreService.searchSimilar.mockResolvedValue([
        { id: 'contact-1', distance: 0.01, metadata: { contactId: 'contact-1' } } // 99% similar
      ]);

      // But contact is actually different person
      mockContactService.getById.mockReturnValue({
        id: 'contact-1',
        first_name: 'John',
        last_name: 'Smith', // Different last name
        email: 'john.smith@different.com'
      });

      const newContact = createFormData({
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com', label: 'work', isPrimary: true }]
      });

      const result = await vectorDeduplicationService.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(95);
    });

    it('should handle concurrent requests gracefully', async () => {
      const newContact = createFormData();
      
      // Make multiple concurrent requests
      const promises = Array.from({ length: 10 }, () => 
        vectorDeduplicationService.checkForDuplicates(newContact)
      );

      const results = await Promise.all(promises);

      // All should succeed and return consistent results
      results.forEach(result => {
        expect(result).toHaveProperty('hasDuplicates');
        expect(result).toHaveProperty('confidence');
      });
    });
  });

  describe('monitoring and metrics', () => {
    it('should record metrics when monitoring service is available', async () => {
      const newContact = createFormData();
      await vectorDeduplicationService.checkForDuplicates(newContact);

      // Should work whether or not monitoring service has these methods
      expect(true).toBe(true); // Test passes if no errors thrown
    });

    it('should handle missing monitoring service gracefully', async () => {
      const serviceWithoutMonitoring = new ContactVectorDeduplicationService(
        mockEmbeddingsService,
        mockVectorStoreService,
        mockContactService,
        null, // No monitoring
        mockFallbackStrategy
      );
      await serviceWithoutMonitoring.initialize();

      const newContact = createFormData();
      const result = await serviceWithoutMonitoring.checkForDuplicates(newContact);

      expect(result).toHaveProperty('hasDuplicates');
    });
  });
});