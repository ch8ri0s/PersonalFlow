import { describe, test, expect, beforeEach, vi } from 'vitest';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { ContactWorkflowOrchestrator } from '../../src/services/contact/ContactWorkflowOrchestrator';

/**
 * Simple integration test to verify the deduplication service flow
 * Tests the actual integration without the full service stack
 */
describe('Contact Deduplication Integration - Simple', () => {
  let deduplicationService: ContactDeduplicationService;
  let workflowOrchestrator: ContactWorkflowOrchestrator;
  let mockContactService: any;
  let mockEmbeddingsService: any;
  let mockVectorStoreService: any;

  beforeEach(async () => {
    // Mock contact service with existing contacts
    mockContactService = {
      getAll: vi.fn().mockResolvedValue([
        {
          id: 'existing-1',
          first_name: 'Roger',
          last_name: 'Federer',
          email: 'roger.federer@tennis.com',
          phone: '+1-555-0123',
          company: 'ATP',
          emails: [{ email: 'roger.federer@tennis.com' }],
          phones: [{ phone: '+1-555-0123' }]
        },
        {
          id: 'existing-2',
          first_name: 'Jonathan',
          last_name: 'Doe',
          email: 'jonathan.doe@company.com',
          phone: '+1-555-0124',
          company: 'Acme Corp',
          emails: [{ email: 'jonathan.doe@company.com' }],
          phones: [{ phone: '+1-555-0124' }]
        }
      ]),
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'new-contact-id' }
      }),
      updateContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'updated-contact-id' }
      })
    };

    // Mock vector services
    mockVectorStoreService = {
      initialize: vi.fn().mockResolvedValue(true),
      findSimilarContacts: vi.fn().mockImplementation(async (embedding, options) => {
        // Simulate high similarity for similar names
        return [
          { contactId: 'existing-1', similarity: 0.94 }, // Roger Fedrer -> Roger Federer (high similarity)
          { contactId: 'existing-2', similarity: 0.82 }  // Jon -> Jonathan (good similarity)
        ];
      })
    };

    mockEmbeddingsService = {
      generateEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4])
    };

    // Mock prompt manager
    const mockPromptManager = {
      isInitialized: vi.fn().mockReturnValue(true),
      getPrompt: vi.fn().mockResolvedValue('CONFIDENCE_THRESHOLD: 85\\nTest prompt...')
    };

    // Mock AI service (should not be used due to vector priority)
    const mockAIService = {
      generateResponse: vi.fn().mockResolvedValue({ 
        success: false, 
        error: 'AI service should not be called when vector services work' 
      })
    };

    // Create deduplication service with vector support
    deduplicationService = new ContactDeduplicationService(
      mockPromptManager,
      mockAIService,
      mockContactService,
      undefined, // monitoring service
      mockVectorStoreService,
      mockEmbeddingsService
    );

    await deduplicationService.initialize();

    // Create workflow orchestrator (simplified mocks for other dependencies)
    const mockCompanyService = { /* company service methods */ };
    const mockKnowledgeGraphService = { /* knowledge graph methods */ };

    workflowOrchestrator = new ContactWorkflowOrchestrator(
      mockContactService as any,
      mockCompanyService as any,
      mockKnowledgeGraphService as any,
      deduplicationService
    );
  });

  test('should detect typo in Roger Fedrer vs Roger Federer with high confidence', async () => {
    console.log('🧪 Testing Roger Fedrer deduplication issue...');

    const contactData = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Typo: missing 'e'
      emails: ['roger.fedrer@example.com'],
      phones: ['+1-555-9999']
    };

    // Test the checkDuplicates method directly
    const result = await workflowOrchestrator.checkDuplicates(contactData);

    console.log('📊 Deduplication Result:', {
      success: result.success,
      error: result.error,
      data: result.data,
      hasDuplicates: result.data?.hasDuplicates,
      confidence: result.data?.confidence,
      duplicatesCount: result.data?.possibleDuplicates?.length,
      reasoning: result.data?.possibleDuplicates?.[0]?.reasoning
    });

    // Verify the service was called correctly
    expect(mockContactService.getAll).toHaveBeenCalled();
    expect(mockEmbeddingsService.generateEmbedding).toHaveBeenCalled();
    expect(mockVectorStoreService.findSimilarContacts).toHaveBeenCalled();
    
    // AI service should NOT be called since vector services work
    expect(mockAIService.generateResponse).not.toHaveBeenCalled();

    // Verify deduplication results
    expect(result.success).toBe(true);
    expect(result.data?.hasDuplicates).toBe(true);
    expect(result.data?.confidence).toBeGreaterThan(85); // Should be high due to vector similarity
    expect(result.data?.possibleDuplicates).toHaveLength(1);
    expect(result.data?.possibleDuplicates[0].name).toBe('Roger Federer');

    // Verify vector strategy was used
    const reasoning = result.data?.possibleDuplicates[0]?.reasoning || '';
    expect(reasoning).toMatch(/VectorEmbedding/i);
  });

  test('should detect nickname variation Jon vs Jonathan', async () => {
    console.log('🧪 Testing Jon vs Jonathan deduplication...');

    const newContactData = {
      information: {
        firstName: 'Jon', // Nickname for Jonathan
        lastName: 'Doe',
        emails: [{ value: 'jon.doe@company.com', isPrimary: true }],
        phones: [{ value: '+1-555-0125', isPrimary: true, type: 'work' }],
        company: 'Acme Corporation'
      }
    };

    const result = await workflowOrchestrator.executeCreateWorkflow(newContactData);

    console.log('📊 Jon vs Jonathan Result:', {
      hasDuplicates: result.data?.hasDuplicates,
      confidence: result.data?.confidence,
      duplicatesCount: result.data?.possibleDuplicates?.length
    });

    expect(result.success).toBe(true);
    expect(result.data?.hasDuplicates).toBe(true);
    expect(result.data?.confidence).toBeGreaterThan(75);
    expect(result.data?.possibleDuplicates).toHaveLength(1);
    expect(result.data?.possibleDuplicates[0].name).toBe('Jonathan Doe');
  });

  test('should verify vector strategy takes priority over LLM/fuzzy fallback', async () => {
    console.log('🧪 Testing vector strategy priority...');

    const newContactData = {
      information: {
        firstName: 'Vector',
        lastName: 'Test',
        emails: [{ value: 'vector.test@ai.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'AI Company'
      }
    };

    // Mock the vector service to return a match
    mockVectorStoreService.findSimilarContacts.mockResolvedValueOnce([
      { contactId: 'existing-1', similarity: 0.88 }
    ]);

    const result = await workflowOrchestrator.executeCreateWorkflow(newContactData);

    console.log('📊 Vector Strategy Priority Result:', {
      hasDuplicates: result.data?.hasDuplicates,
      confidence: result.data?.confidence,
      strategy: result.data?.possibleDuplicates?.[0]?.reasoning
    });

    // Verify vector services were called
    expect(mockEmbeddingsService.generateEmbedding).toHaveBeenCalled();
    expect(mockVectorStoreService.findSimilarContacts).toHaveBeenCalled();
    
    // AI service should NOT be called when vector works
    expect(mockAIService.generateResponse).not.toHaveBeenCalled();

    // Verify results indicate vector strategy was used
    expect(result.success).toBe(true);
    const reasoning = result.data?.possibleDuplicates?.[0]?.reasoning || '';
    expect(reasoning).toMatch(/VectorEmbedding/i);
  });

  test('should fall back to fuzzy matching when vector services fail', async () => {
    console.log('🧪 Testing fallback to fuzzy matching...');

    // Create a new service without vector services to test fallback
    const fallbackService = new ContactDeduplicationService(
      { getPrompt: async () => 'CONFIDENCE_THRESHOLD: 85\\nTest prompt...' } as any,
      { generateResponse: async () => ({ success: false, error: 'AI disabled' }) } as any,
      mockContactService,
      undefined, // monitoring
      undefined, // no vector store
      undefined  // no embeddings
    );

    await fallbackService.initialize();

    const fallbackOrchestrator = new ContactWorkflowOrchestrator(
      mockContactService as any,
      {} as any, // company service
      {} as any, // knowledge graph
      fallbackService
    );

    const newContactData = {
      information: {
        firstName: 'Roger',
        lastName: 'Fedrer',
        emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'Professional Tennis'
      }
    };

    const result = await fallbackOrchestrator.executeCreateWorkflow(newContactData);

    console.log('📊 Fuzzy Fallback Result:', {
      hasDuplicates: result.data?.hasDuplicates,
      confidence: result.data?.confidence,
      strategy: result.data?.possibleDuplicates?.[0]?.reasoning
    });

    expect(result.success).toBe(true);
    
    // Should use fuzzy matching strategy
    const reasoning = result.data?.possibleDuplicates?.[0]?.reasoning || '';
    expect(reasoning).toMatch(/FuzzyMatching/i);
  });

  test('should handle edge case with no existing contacts', async () => {
    console.log('🧪 Testing empty database scenario...');

    // Mock empty contact list
    mockContactService.getAll.mockResolvedValueOnce([]);

    const newContactData = {
      information: {
        firstName: 'New',
        lastName: 'Person',
        emails: [{ value: 'new.person@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'New Company'
      }
    };

    const result = await workflowOrchestrator.executeCreateWorkflow(newContactData);

    console.log('📊 Empty Database Result:', {
      hasDuplicates: result.data?.hasDuplicates,
      confidence: result.data?.confidence,
      duplicatesCount: result.data?.possibleDuplicates?.length
    });

    expect(result.success).toBe(true);
    expect(result.data?.hasDuplicates).toBe(false);
    expect(result.data?.confidence).toBe(0);
    expect(result.data?.possibleDuplicates).toHaveLength(0);
  });
});