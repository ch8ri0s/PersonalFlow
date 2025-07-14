/**
 * Integration tests for the complete enrichment flow
 * Tests end-to-end functionality with real database operations
 */

import { ContactEnhancementService } from '../../src/services/ContactEnhancementService';
import ContactService from '../../src/services/ContactService';
import { TestDatabaseService } from '../utils/TestDatabaseService';
import { Contact, ContactEnrichmentLog, EnhancementResult } from '../../src/types/database';
import { v4 as uuidv4 } from 'uuid';

describe('Enrichment Flow - Integration Tests', () => {
  let testDb: TestDatabaseService;
  let contactService: ContactService;
  let enhancementService: ContactEnhancementService;
  let testContact: Contact;

  // Mock AI and LinkedIn services for integration testing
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
    // Clean database - using reset instead of clearAllTables
    jest.clearAllMocks();

    // Create test contact
    const contactData = {
      first_name: 'John',
      last_name: 'Doe',
      tags: []
    };

    const createResult = await contactService.create(contactData);
    expect(createResult.success).toBe(true);
    testContact = createResult.data!;
  });

  afterAll(async () => {
    await testDb.shutdown();
  });

  describe('End-to-End Enrichment with Logging', () => {
    test('should complete full enrichment cycle with AI data and log history', async () => {
      // Arrange
      const aiEnhancementData = {
        contact: {
          ...testContact,
          job_title: 'Software Engineer',
          company: 'Tech Corp'
        },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9
          },
          {
            field: 'company',
            oldValue: null,
            newValue: 'Tech Corp',
            confidence: 0.85
          }
        ] as EnhancementResult[],
        relationships: [],
        rawOutput: 'AI analysis completed successfully'
      };

      mockAIService.enhanceContact.mockResolvedValue(aiEnhancementData);

      // Act
      const enhancementResult = await enhancementService.enhanceContact(testContact.id);

      // Assert enhancement completed
      expect(enhancementResult.success).toBe(true);
      expect(enhancementResult.data).toBeDefined();
      expect(enhancementResult.data!.changes).toHaveLength(2);

      // Verify enrichment history was logged
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toHaveLength(2);

      const jobTitleLog = historyResult.data!.find(log => log.field_updated === 'job_title');
      expect(jobTitleLog).toBeDefined();
      expect(jobTitleLog!.previous_value).toBeNull();
      expect(jobTitleLog!.new_value).toBe('Software Engineer');
      expect(jobTitleLog!.confidence_score).toBe(0.9);
      expect(jobTitleLog!.source).toBe('ai-analysis');
      expect(jobTitleLog!.enrichment_agent).toBe('mistral-7b');
      expect(jobTitleLog!.enrichment_type).toBe('title');

      const companyLog = historyResult.data!.find(log => log.field_updated === 'company');
      expect(companyLog).toBeDefined();
      expect(companyLog!.new_value).toBe('Tech Corp');
      expect(companyLog!.enrichment_type).toBe('company');
    });

    test('should handle LinkedIn enrichment alongside AI enrichment', async () => {
      // Arrange
      const aiData = {
        contact: { ...testContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9
          }
        ] as EnhancementResult[],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      const linkedInData = {
        success: true,
        data: {
          data: { linkedin: 'https://linkedin.com/in/johndoe' },
          changes: [
            {
              field: 'linkedin',
              oldValue: null,
              newValue: 'https://linkedin.com/in/johndoe',
              confidence: 0.95
            }
          ] as EnhancementResult[]
        }
      };

      // Add LinkedIn URL to test contact for LinkedIn enrichment to trigger
      await contactService.addContactMethod(testContact.id, {
        method_type: 'social',
        subtype: 'linkedin',
        value: 'https://linkedin.com/in/test',
        is_primary: true
      });

      const updatedContact = await contactService.getById(testContact.id);
      testContact = updatedContact!;

      mockAIService.enhanceContact.mockResolvedValue(aiData);
      mockLinkedInService.enrichContact.mockResolvedValue(linkedInData);

      // Act
      const result = await enhancementService.enhanceContact(testContact.id);

      // Assert
      expect(result.success).toBe(true);

      // Verify both AI and LinkedIn changes were logged
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);
      expect(historyResult.success).toBe(true);
      expect(historyResult.data!.length).toBeGreaterThanOrEqual(2);

      const aiLog = historyResult.data!.find(log => log.source === 'ai-analysis');
      const linkedInLog = historyResult.data!.find(log => log.source === 'linkedin');

      expect(aiLog).toBeDefined();
      expect(linkedInLog).toBeDefined();
      expect(linkedInLog!.enrichment_agent).toBe('linkedin-scraper');
    });

    test('should filter enrichment history by confidence level', async () => {
      // Arrange - Create enrichment logs with different confidence levels
      const logs = [
        {
          contact_id: testContact.id,
          enrichment_type: 'title',
          field_updated: 'job_title',
          previous_value: null,
          new_value: 'Engineer',
          confidence_score: 0.95,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b'
        },
        {
          contact_id: testContact.id,
          enrichment_type: 'company',
          field_updated: 'company',
          previous_value: null,
          new_value: 'Some Corp',
          confidence_score: 0.6,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b'
        }
      ];

      // Manually insert logs into database
      for (const log of logs) {
        await testDb.dbRun(
          `INSERT INTO contact_enrichment_log 
           (id, contact_id, enrichment_type, field_updated, previous_value, new_value, 
            confidence_score, source, enrichment_agent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            log.contact_id,
            log.enrichment_type,
            log.field_updated,
            log.previous_value,
            log.new_value,
            log.confidence_score,
            log.source,
            log.enrichment_agent,
            new Date().toISOString()
          ]
        );
      }

      // Act - Filter by high confidence
      const highConfidenceResult = await enhancementService.getEnhancementHistory(testContact.id, 0.9);
      const allLogsResult = await enhancementService.getEnhancementHistory(testContact.id);

      // Assert
      expect(highConfidenceResult.success).toBe(true);
      expect(highConfidenceResult.data).toHaveLength(1);
      expect(highConfidenceResult.data![0].confidence_score).toBe(0.95);

      expect(allLogsResult.success).toBe(true);
      expect(allLogsResult.data).toHaveLength(2);
    });

    test('should handle enrichment failure without corrupting database', async () => {
      // Arrange
      mockAIService.enhanceContact.mockRejectedValue(new Error('AI service unavailable'));

      // Act
      const result = await enhancementService.enhanceContact(testContact.id);

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Enhancement failed');

      // Verify no partial data was logged
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toHaveLength(0);

      // Verify original contact was not modified
      const contactAfter = await contactService.getById(testContact.id);
      expect(contactAfter).toEqual(testContact);
    });

    test('should handle database transaction rollback on contact update failure', async () => {
      // Arrange
      const aiData = {
        contact: { ...testContact, first_name: '' }, // Invalid data that should fail validation
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Engineer',
            confidence: 0.9
          }
        ] as EnhancementResult[],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(aiData);

      // Act
      const result = await enhancementService.enhanceContact(testContact.id);

      // Assert
      expect(result.success).toBe(false);

      // Verify no enrichment history was logged due to failed update
      const historyResult = await enhancementService.getEnhancementHistory(testContact.id);
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toHaveLength(0);
    });
  });

  describe('Enrichment History Queries with Real Data', () => {
    beforeEach(async () => {
      // Setup test enrichment logs
      const enrichmentLogs = [
        {
          id: uuidv4(),
          contact_id: testContact.id,
          enrichment_type: 'title',
          field_updated: 'job_title',
          previous_value: null,
          new_value: 'Software Engineer',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:00:00.000Z'
        },
        {
          id: uuidv4(),
          contact_id: testContact.id,
          enrichment_type: 'social',
          field_updated: 'linkedin',
          previous_value: null,
          new_value: 'https://linkedin.com/in/johndoe',
          confidence_score: 0.95,
          source: 'linkedin',
          enrichment_agent: 'linkedin-scraper',
          created_at: '2024-01-01T01:00:00.000Z'
        },
        {
          id: uuidv4(),
          contact_id: uuidv4(), // Different contact
          enrichment_type: 'company',
          field_updated: 'company',
          previous_value: null,
          new_value: 'Other Corp',
          confidence_score: 0.8,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T02:00:00.000Z'
        }
      ];

      for (const log of enrichmentLogs) {
        await testDb.dbRun(
          `INSERT INTO contact_enrichment_log 
           (id, contact_id, enrichment_type, field_updated, previous_value, new_value, 
            confidence_score, source, enrichment_agent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            log.id,
            log.contact_id,
            log.enrichment_type,
            log.field_updated,
            log.previous_value,
            log.new_value,
            log.confidence_score,
            log.source,
            log.enrichment_agent,
            log.created_at
          ]
        );
      }
    });

    test('should retrieve only logs for specified contact', async () => {
      // Act
      const result = await enhancementService.getEnhancementHistory(testContact.id);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data!.every(log => log.contact_id === testContact.id)).toBe(true);
    });

    test('should order logs by created_at descending', async () => {
      // Act
      const result = await enhancementService.getEnhancementHistory(testContact.id);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      
      const dates = result.data!.map(log => new Date(log.created_at));
      expect(dates[0].getTime()).toBeGreaterThanOrEqual(dates[1].getTime());
    });

    test('should properly handle empty results', async () => {
      // Arrange - Use a contact ID that has no enrichment logs
      const newContactResult = await contactService.create({
        first_name: 'Empty',
        last_name: 'History',
        tags: []
      });
      
      // Act
      const result = await enhancementService.getEnhancementHistory(newContactResult.data!.id);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });
  });

  describe('Database Schema Validation', () => {
    test('should enforce required fields in enrichment log table', async () => {
      // This test validates that our database schema is properly enforced
      
      // Try to insert invalid data (missing required fields)
      await expect(
        testDb.dbRun(
          `INSERT INTO contact_enrichment_log (id, confidence_score) VALUES (?, ?)`,
          [uuidv4(), 0.9]
        )
      ).rejects.toThrow();
    });

    test('should enforce foreign key constraint on contact_id', async () => {
      // Try to insert log with non-existent contact_id
      const nonExistentContactId = uuidv4();
      
      await expect(
        testDb.dbRun(
          `INSERT INTO contact_enrichment_log 
           (id, contact_id, enrichment_type, field_updated, confidence_score, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            nonExistentContactId,
            'title',
            'job_title',
            0.9,
            new Date().toISOString()
          ]
        )
      ).rejects.toThrow();
    });

    test('should cascade delete enrichment logs when contact is deleted', async () => {
      // Arrange - Add enrichment log
      await testDb.dbRun(
        `INSERT INTO contact_enrichment_log 
         (id, contact_id, enrichment_type, field_updated, confidence_score, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          testContact.id,
          'title',
          'job_title',
          0.9,
          new Date().toISOString()
        ]
      );

      // Verify log exists
      const beforeDelete = await enhancementService.getEnhancementHistory(testContact.id);
      expect(beforeDelete.data).toHaveLength(1);

      // Act - Delete contact
      await contactService.delete(testContact.id);

      // Assert - Enrichment log should be deleted
      const afterDelete = await enhancementService.getEnhancementHistory(testContact.id);
      expect(afterDelete.data).toHaveLength(0);
    });
  });
});