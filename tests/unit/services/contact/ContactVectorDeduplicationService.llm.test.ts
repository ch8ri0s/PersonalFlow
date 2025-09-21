import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContactVectorDeduplicationService } from '../../../../src/services/contact/ContactVectorDeduplicationService';
import { EmbeddingsService } from '../../../../src/services/EmbeddingsService';
import VectorStoreService from '../../../../src/services/vector/VectorStoreService';
import { ContactService } from '../../../../src/services/ContactService';
import { ContactCreationMonitoringService } from '../../../../src/services/monitoring/ContactCreationMonitoringService';
import AIService from '../../../../src/services/AIService';
import { UnifiedContactFormData } from '../../../../src/renderer/src/types/UnifiedContactModal';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock config
vi.mock('../../../../src/config/deduplication.config', () => ({
  getDeduplicationConfig: vi.fn(() => ({
    duplicateThreshold: 85,
    autoMergeThreshold: 99.5,
    vector: {
      enabled: true,
      similarityThreshold: 0.85,
      llmVerificationThreshold: 0.70, // 70% threshold for LLM verification
      topK: 10,
      useLLMVerification: true,
      indexAllContacts: false, // Don't index on startup for tests
    },
    fuzzy: {
      enabled: true,
      confidenceThreshold: 80,
    },
    strategy: {
      preferVector: true,
      allowFallback: true,
    },
  })),
}));

describe('ContactVectorDeduplicationService with LLM Verification', () => {
  let service: ContactVectorDeduplicationService;
  let mockEmbeddingsService: jest.Mocked<EmbeddingsService>;
  let mockVectorStore: jest.Mocked<VectorStoreService>;
  let mockContactService: jest.Mocked<ContactService>;
  let mockMonitoringService: jest.Mocked<ContactCreationMonitoringService>;
  let mockAIService: jest.Mocked<AIService>;

  beforeEach(() => {
    // Create mocks
    mockEmbeddingsService = {
      embedContact: vi.fn().mockResolvedValue({
        success: true,
        data: {
          values: new Float32Array(384).fill(0.5),
          dim: 384,
        },
      }),
    } as any;

    mockVectorStore = {
      isReady: vi.fn().mockReturnValue(true),
      search: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue(true),
    } as any;

    mockContactService = {
      getById: vi.fn(),
      getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any;

    mockMonitoringService = {
      startOperation: vi.fn().mockResolvedValue('op-123'),
      completeOperation: vi.fn().mockResolvedValue(undefined),
    } as any;

    mockAIService = {
      checkForDuplicates: vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'No duplicates found by LLM',
      }),
    } as any;

    // Create service
    service = new ContactVectorDeduplicationService(
      mockEmbeddingsService,
      mockVectorStore,
      mockContactService,
      mockMonitoringService,
      mockAIService
    );
  });

  describe('Borderline Case LLM Verification (70-85% similarity)', () => {
    it('should use LLM for borderline cases between 70-85% similarity', async () => {
      // Setup: Vector search returns a 75% match (borderline case)
      const borderlineMatch = {
        id: 123,
        score: 0.75, // 75% similarity - in the borderline range
      };

      mockVectorStore.search.mockResolvedValue([borderlineMatch]);

      mockContactService.getById.mockResolvedValue({
        success: true,
        data: {
          id: 123,
          first_name: 'Roger',
          last_name: 'Fedrer', // Typo
          email: 'roger@tennis.com',
          phone: '555-0123',
          company: 'ATP Tour',
        },
      });

      // LLM determines it's the same person despite the typo
      mockAIService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [{
          id: '123',
          name: 'Roger Fedrer',
          email: 'roger@tennis.com',
          phone: '555-0123',
          company: 'ATP Tour',
          confidence: 90,
          matchingFields: ['llm-verified'],
        }],
        reasoning: 'Same person detected - "Fedrer" is likely a typo of "Federer"',
      });

      // Test data
      const contactData: UnifiedContactFormData = {
        firstName: 'Roger',
        lastName: 'Federer', // Correct spelling
        emails: [{ value: 'roger@tennis.com', label: 'Work', isPrimary: true }],
        phones: [{ value: '555-0123', label: 'Mobile', isPrimary: true }],
        company: 'ATP Tour',
      };

      // Execute
      await service.initializeService();
      const result = await service.checkForDuplicates(contactData);

      // Verify LLM was called for borderline case
      expect(mockAIService.checkForDuplicates).toHaveBeenCalledWith(
        contactData,
        expect.arrayContaining([
          expect.objectContaining({
            first_name: 'Roger',
            last_name: 'Fedrer',
          }),
        ])
      );

      // Verify result from LLM
      expect(result).toMatchObject({
        hasDuplicates: true,
        confidence: 90,
        reasoning: expect.stringContaining('typo'),
      });

      // Verify monitoring
      expect(mockMonitoringService.completeOperation).toHaveBeenCalledWith(
        'op-123',
        true,
        expect.objectContaining({ hasDuplicates: true }),
        undefined,
        expect.objectContaining({ llmVerified: true })
      );
    });

    it('should skip LLM for high confidence matches (>85%)', async () => {
      // Setup: Vector search returns a 90% match (high confidence)
      const highConfidenceMatch = {
        id: 456,
        score: 0.90, // 90% similarity - above threshold
      };

      mockVectorStore.search.mockResolvedValue([highConfidenceMatch]);

      mockContactService.getById.mockResolvedValue({
        success: true,
        data: {
          id: 456,
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      const contactData: UnifiedContactFormData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', label: 'Work', isPrimary: true }],
      };

      // Execute
      await service.initializeService();
      const result = await service.checkForDuplicates(contactData);

      // Verify LLM was NOT called for high confidence match
      expect(mockAIService.checkForDuplicates).not.toHaveBeenCalled();

      // Verify direct match result
      expect(result).toMatchObject({
        hasDuplicates: true,
        confidence: 90,
        reasoning: expect.stringContaining('High similarity vector match'),
      });
    });

    it('should skip LLM for low similarity matches (<70%)', async () => {
      // Setup: Vector search returns a 60% match (below LLM threshold)
      const lowSimilarityMatch = {
        id: 789,
        score: 0.60, // 60% similarity - below LLM threshold
      };

      mockVectorStore.search.mockResolvedValue([lowSimilarityMatch]);

      const contactData: UnifiedContactFormData = {
        firstName: 'Alice',
        lastName: 'Smith',
        emails: [{ value: 'alice@example.com', label: 'Work', isPrimary: true }],
      };

      // Execute
      await service.initializeService();
      const result = await service.checkForDuplicates(contactData);

      // Verify LLM was NOT called for low similarity
      expect(mockAIService.checkForDuplicates).not.toHaveBeenCalled();

      // Verify no duplicates result (when fallback is allowed)
      expect(result).toBeNull(); // Returns null to allow fallback strategies
    });

    it('should handle multiple borderline cases', async () => {
      // Setup: Multiple borderline matches
      const borderlineMatches = [
        { id: 1, score: 0.75 },
        { id: 2, score: 0.72 },
        { id: 3, score: 0.71 },
      ];

      mockVectorStore.search.mockResolvedValue(borderlineMatches);

      // Mock contacts for each match
      mockContactService.getById
        .mockResolvedValueOnce({
          success: true,
          data: { id: 1, first_name: 'Bob', last_name: 'Smith' },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 2, first_name: 'Robert', last_name: 'Smith' },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 3, first_name: 'Bobby', last_name: 'Smith' },
        });

      const contactData: UnifiedContactFormData = {
        firstName: 'Bob',
        lastName: 'Smith',
      };

      // Execute
      await service.initializeService();
      await service.checkForDuplicates(contactData);

      // Verify LLM was called with all borderline cases
      expect(mockAIService.checkForDuplicates).toHaveBeenCalledWith(
        contactData,
        expect.arrayContaining([
          expect.objectContaining({ first_name: 'Bob' }),
          expect.objectContaining({ first_name: 'Robert' }),
          expect.objectContaining({ first_name: 'Bobby' }),
        ])
      );
    });
  });

  describe('Opik Trace Integration', () => {
    it('should create monitoring traces for deduplication operations', async () => {
      const contactData: UnifiedContactFormData = {
        firstName: 'Test',
        lastName: 'User',
      };

      mockVectorStore.search.mockResolvedValue([]);

      // Execute
      await service.initializeService();
      await service.checkForDuplicates(contactData);

      // Verify monitoring started and completed
      expect(mockMonitoringService.startOperation).toHaveBeenCalledWith(
        'duplicate_detection',
        expect.objectContaining({
          feature: 'vector-deduplication',
          fallbackUsed: false,
        })
      );

      expect(mockMonitoringService.completeOperation).toHaveBeenCalledWith(
        'op-123',
        true,
        expect.any(Object),
        undefined,
        expect.objectContaining({
          cacheHit: false,
          duplicatesFound: 0,
        })
      );
    });

    it('should include LLM verification flag in monitoring when LLM is used', async () => {
      // Setup borderline case that triggers LLM
      mockVectorStore.search.mockResolvedValue([{ id: 1, score: 0.75 }]);
      mockContactService.getById.mockResolvedValue({
        success: true,
        data: { id: 1, first_name: 'Test', last_name: 'User' },
      });

      const contactData: UnifiedContactFormData = {
        firstName: 'Test',
        lastName: 'User',
      };

      // Execute
      await service.initializeService();
      await service.checkForDuplicates(contactData);

      // Verify monitoring includes LLM flag
      expect(mockMonitoringService.completeOperation).toHaveBeenCalledWith(
        'op-123',
        true,
        expect.any(Object),
        undefined,
        expect.objectContaining({
          llmVerified: true,
        })
      );
    });
  });

  describe('Fallback Behavior', () => {
    it('should use AI service as fallback when vector store is not ready', async () => {
      mockVectorStore.isReady.mockReturnValue(false);

      const contactData: UnifiedContactFormData = {
        firstName: 'Test',
        lastName: 'User',
      };

      mockAIService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'No duplicates found by fallback LLM',
      });

      // Execute
      await service.initializeService();
      const result = await service.checkForDuplicates(contactData);

      // When vector store is not ready, AI service is used as fallback
      expect(mockAIService.checkForDuplicates).toHaveBeenCalledWith(contactData);
      expect(result).toMatchObject({
        hasDuplicates: false,
        reasoning: expect.stringContaining('fallback'),
      });
    });

    it('should handle LLM service errors gracefully', async () => {
      // Setup borderline case
      mockVectorStore.search.mockResolvedValue([{ id: 1, score: 0.75 }]);
      mockContactService.getById.mockResolvedValue({
        success: true,
        data: { id: 1, first_name: 'Test', last_name: 'User' },
      });

      // LLM throws error
      mockAIService.checkForDuplicates.mockRejectedValue(new Error('LLM service error'));

      const contactData: UnifiedContactFormData = {
        firstName: 'Test',
        lastName: 'User',
      };

      // Execute - should not throw
      await service.initializeService();

      // The service should throw the error from LLM, not swallow it
      await expect(service.checkForDuplicates(contactData)).rejects.toThrow('LLM service error');
    });
  });
});