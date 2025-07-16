/**
 * Integration tests for Contact Intelligence Panel with Enrichment History
 * Tests real data flow between contact enhancement and history tracking
 */

import { ContactEnhancementService } from '../../src/services/ContactEnhancementService';
import ContactService from '../../src/services/ContactService';
import { TestDatabaseService } from '../utils/TestDatabaseService';
import { Contact, ContactEnrichmentLog, EnhancementResult } from '../../src/types/database';
import { v4 as uuidv4 } from 'uuid';

describe('Contact Intelligence with Enrichment History - Integration Tests', () => {
  let testDb: TestDatabaseService;
  let contactService: ContactService;
  let enhancementService: ContactEnhancementService;
  let testContact: Contact;

  // Mock external services for focused integration testing
  const mockAIService = {
    enhanceContact: jest.fn(),
  };

  const mockLinkedInService = {
    enrichContact: jest.fn(),
  };

  beforeAll(async () => {
    // Setup test database
    testDb = new TestDatabaseService();
    await testDb.initialize();
    
    // Initialize services
    contactService = new ContactService(testDb);
    await contactService.initialize();

    enhancementService = new ContactEnhancementService(
      mockAIService as any,
      mockLinkedInService as any,
      contactService,
      testDb
    );
    await enhancementService.initialize();
  });

  beforeEach(async () => {
    // Clean database
    await testDb.clearAllTables();
    jest.clearAllMocks();

    // Create test contact
    const contactData = {
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane.smith@techcorp.com',
      company: 'TechCorp',
      tags: []
    };

    const createResult = await contactService.create(contactData);
    expect(createResult.success).toBe(true);
    testContact = createResult.data!;
  });

  afterAll(async () => {
    await testDb.shutdown();
  });

  describe('Contact Intelligence Panel Integration with Enrichment History', () => {
    test('should enhance contact and create history data that matches UI expectations', async () => {
      // Arrange - Mock AI enhancement data that simulates real world scenario
      const aiEnhancementData = {
        contact: {
          ...testContact,
          job_title: 'Senior Software Engineer',
          company: 'TechCorp Inc.',
          linkedin: 'https://linkedin.com/in/janesmith'
        },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Senior Software Engineer',
            confidence: 0.92
          },
          {
            field: 'company',
            oldValue: 'TechCorp',
            newValue: 'TechCorp Inc.',
            confidence: 0.88
          },
          {
            field: 'linkedin',
            oldValue: null,
            newValue: 'https://linkedin.com/in/janesmith',
            confidence: 0.95
          }
        ] as EnhancementResult[],
        relationships: [],
        rawOutput: 'AI analysis completed successfully'
      };

      mockAIService.enhanceContact.mockResolvedValue(aiEnhancementData);

      // Act - Perform enhancement (this should log changes)
      const enhancementResult = await enhancementService.enhanceContact(testContact.id);

      // Assert enhancement succeeded
      expect(enhancementResult.success).toBe(true);
      expect(enhancementResult.data).toBeDefined();
      expect(enhancementResult.data!.changes).toHaveLength(3);

      // Act - Get enrichment history directly from service (simulating what UI would get)
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);

      // Assert real data flow matches what ContactIntelligencePanel expects
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toBeDefined();
      expect(historyResult.data).toHaveLength(3);

      // Verify each logged change has all fields required by EnrichmentHistoryPanel
      const logs = historyResult.data as ContactEnrichmentLog[];
      
      logs.forEach(log => {
        // Required by EnrichmentHistoryPanel interface
        expect(log.id).toBeDefined();
        expect(log.contact_id).toBe(testContact.id);
        expect(log.enrichment_type).toBeDefined();
        expect(log.field_updated).toBeDefined();
        expect(log.new_value).toBeDefined();
        expect(log.confidence_score).toBeDefined();
        expect(log.source).toBeDefined();
        expect(log.enrichment_agent).toBeDefined();
        expect(log.created_at).toBeDefined();
        
        // Verify confidence score is in correct range for UI display
        expect(log.confidence_score).toBeGreaterThanOrEqual(0);
        expect(log.confidence_score).toBeLessThanOrEqual(1);
        
        // Verify enrichment_type mapping is correct for UI icons
        expect(['title', 'social', 'company', 'contact', 'location', 'other']).toContain(log.enrichment_type);
      });

      // Verify specific field mappings that the UI relies on
      const jobTitleLog = logs.find(log => log.field_updated === 'job_title');
      expect(jobTitleLog).toBeDefined();
      expect(jobTitleLog!.enrichment_type).toBe('title'); // Maps to 👔 icon in UI
      expect(jobTitleLog!.new_value).toBe('Senior Software Engineer');
      expect(jobTitleLog!.confidence_score).toBe(0.92);

      const companyLog = logs.find(log => log.field_updated === 'company');
      expect(companyLog).toBeDefined();
      expect(companyLog!.enrichment_type).toBe('company'); // Maps to 🏢 icon in UI
      expect(companyLog!.previous_value).toBe('TechCorp');
      expect(companyLog!.new_value).toBe('TechCorp Inc.');

      const linkedInLog = logs.find(log => log.field_updated === 'linkedin');
      expect(linkedInLog).toBeDefined();
      expect(linkedInLog!.enrichment_type).toBe('social'); // Maps to 🔗 icon in UI
      expect(linkedInLog!.new_value).toBe('https://linkedin.com/in/janesmith');
      expect(linkedInLog!.confidence_score).toBe(0.95);
    });

    test('should support confidence filtering as required by UI', async () => {
      // Arrange - Create mixed confidence enrichment logs
      const enhancementChanges = [
        {
          field: 'job_title',
          oldValue: null,
          newValue: 'Engineer',
          confidence: 0.95
        },
        {
          field: 'company',
          oldValue: null,
          newValue: 'Some Corp',
          confidence: 0.6
        },
        {
          field: 'email',
          oldValue: null,
          newValue: 'jane@example.com',
          confidence: 0.75
        }
      ] as EnhancementResult[];

      const aiData = {
        contact: { ...testContact, job_title: 'Engineer', company: 'Some Corp' },
        changes: enhancementChanges,
        relationships: [],
        rawOutput: 'AI analysis complete'
      };

      mockAIService.enhanceContact.mockResolvedValue(aiData);

      // Act - Enhance to create history
      await enhancementService.enhanceContact(testContact.id);

      // Act - Test different confidence filters (matching UI dropdown options)
      const allHistoryResult = await enhancementService.getEnhancementHistory(testContact.id);
      const highConfidenceResult = await enhancementService.getEnhancementHistory(testContact.id, 0.9);
      const mediumConfidenceResult = await enhancementService.getEnhancementHistory(testContact.id, 0.7);

      // Assert filtering works as expected by UI
      expect(allHistoryResult.success).toBe(true);
      expect(allHistoryResult.data).toHaveLength(3); // "All confidence levels"

      expect(highConfidenceResult.success).toBe(true);
      expect(highConfidenceResult.data).toHaveLength(1); // "90%+ confidence"
      expect(highConfidenceResult.data![0].field_updated).toBe('job_title');
      expect(highConfidenceResult.data![0].confidence_score).toBe(0.95);

      expect(mediumConfidenceResult.success).toBe(true);
      expect(mediumConfidenceResult.data).toHaveLength(2); // "70%+ confidence"
      expect(mediumConfidenceResult.data!.every(log => log.confidence_score >= 0.7)).toBe(true);
    });

    test('should handle multiple enhancement sessions showing complete audit trail', async () => {
      // This test simulates what happens when a user enhances a contact multiple times
      // The UI should show the complete history with proper chronological ordering

      // Arrange - Multiple enhancement sessions
      const firstEnhancement = {
        contact: { ...testContact, job_title: 'Developer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Developer',
            confidence: 0.85
          }
        ] as EnhancementResult[],
        relationships: [],
        rawOutput: 'First AI analysis'
      };

      const secondEnhancement = {
        contact: { ...testContact, job_title: 'Senior Developer', company: 'TechCorp Ltd' },
        changes: [
          {
            field: 'job_title',
            oldValue: 'Developer',
            newValue: 'Senior Developer',
            confidence: 0.9
          },
          {
            field: 'company',
            oldValue: 'TechCorp',
            newValue: 'TechCorp Ltd',
            confidence: 0.8
          }
        ] as EnhancementResult[],
        relationships: [],
        rawOutput: 'Second AI analysis'
      };

      // Act - Perform multiple enhancements
      mockAIService.enhanceContact.mockResolvedValueOnce(firstEnhancement);
      await enhancementService.enhanceContact(testContact.id);

      // Small delay to ensure different timestamps
      await new Promise(resolve => setTimeout(resolve, 10));

      mockAIService.enhanceContact.mockResolvedValueOnce(secondEnhancement);
      await enhancementService.enhanceContact(testContact.id);

      // Act - Get complete history
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);

      // Assert complete history is available for UI
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toHaveLength(3); // 1 from first + 2 from second

      const logs = historyResult.data as ContactEnrichmentLog[];
      
      // Verify chronological ordering (most recent first - as expected by UI)
      const timestamps = logs.map(log => new Date(log.created_at).getTime());
      for (let i = 0; i < timestamps.length - 1; i++) {
        expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i + 1]);
      }

      // Verify we can see the progression of job_title changes
      const jobTitleLogs = logs.filter(log => log.field_updated === 'job_title');
      expect(jobTitleLogs).toHaveLength(2);
      
      // Most recent should be 'Senior Developer'
      const recentJobLog = jobTitleLogs.find(log => log.new_value === 'Senior Developer');
      expect(recentJobLog).toBeDefined();
      expect(recentJobLog!.previous_value).toBe('Developer');
    });

    test('should provide clean error handling when enhancement fails', async () => {
      // This ensures that UI doesn't show corrupt data when enhancement fails

      // Arrange - Mock enhancement failure
      mockAIService.enhanceContact.mockRejectedValue(new Error('AI service timeout'));

      // Act - Attempt enhancement
      const enhancementResult = await enhancementService.enhanceContact(testContact.id);

      // Assert enhancement failed
      expect(enhancementResult.success).toBe(false);

      // Act - Check that history remains clean
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);

      // Assert no corrupt data appears in UI
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toHaveLength(0);
    });
  });
});