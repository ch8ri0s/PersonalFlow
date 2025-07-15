/**
 * Integration test suite for complete contact enrichment flow
 * Tests the end-to-end enrichment process with real service integration and logging
 */

import path from 'path';
import os from 'os';
import { ContactEnhancementService } from '../../src/services/ContactEnhancementService';
import { ContactService } from '../../src/services/ContactService';
import { AIService } from '../../src/services/AIService';
import { LinkedInService } from '../../src/services/LinkedInService';
import DatabaseService from '../../src/services/DatabaseService';
import { TestDatabaseService } from '../utils/TestDatabaseService';
import { Contact, ContactEnrichmentLog } from '../../src/types/database';
import { ServiceResult } from '../../src/types/services';

describe('Contact Enrichment Flow - Integration Tests', () => {
  let databaseService: DatabaseService;
  let testDbService: TestDatabaseService;
  let contactService: ContactService;
  let contactEnhancementService: ContactEnhancementService;
  let mockAIService: any;
  let mockLinkedInService: any;
  let testContact: Contact;
  let tempDbPath: string;

  beforeAll(async () => {
    // Setup test database
    tempDbPath = path.join(os.tmpdir(), `test-enrichment-${Date.now()}.db`);
    testDbService = new TestDatabaseService(tempDbPath);
    await testDbService.initialize();
    databaseService = testDbService.getDatabaseService();

    // Setup services
    contactService = new ContactService(databaseService);
    await contactService.initialize();

    // Mock AI and LinkedIn services
    mockAIService = {
      enhanceContact: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    };

    mockLinkedInService = {
      enrichContact: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    };

    contactEnhancementService = new ContactEnhancementService(
      mockAIService,
      mockLinkedInService,
      contactService,
      databaseService
    );

    await contactEnhancementService.initialize();
  });

  afterAll(async () => {
    await contactEnhancementService.shutdown();
    await contactService.shutdown();
    await testDbService.cleanup();
  });

  beforeEach(async () => {
    // Clean up test data
    await databaseService.dbRun('DELETE FROM contact_enrichment_log');
    await databaseService.dbRun('DELETE FROM contacts');
    
    jest.clearAllMocks();

    // Create test contact
    const contactResult = await contactService.create({
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com',
      linkedin: 'https://linkedin.com/in/johndoe'
    });
    
    expect(contactResult.success).toBe(true);
    testContact = contactResult.data!;
  });

  describe('Complete enrichment flow with logging', () => {
    it('should complete full enrichment with AI and LinkedIn and log all steps', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { 
          ...testContact, 
          job_title: 'Software Engineer',
          skills: 'JavaScript, Python, React'
        },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          },
          {
            field: 'skills',
            oldValue: null,
            newValue: 'JavaScript, Python, React',
            confidence: 0.85,
            source: 'ai-analysis'
          }
        ],
        relationships: [
          {
            id: 'rel-1',
            type: 'colleague',
            person: { name: 'Jane Smith', company: 'Tech Corp' },
            confidence: 0.8
          }
        ],
        rawOutput: 'AI analysis completed successfully'
      };

      const mockLinkedInResult = {
        success: true,
        data: {
          data: { 
            company: 'Tech Corp',
            headline: 'Senior Software Engineer'
          },
          changes: [
            {
              field: 'company',
              oldValue: null,
              newValue: 'Tech Corp',
              confidence: 0.95,
              source: 'linkedin'
            }
          ]
        }
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);

      // Act
      const result = await contactEnhancementService.enhanceContact(testContact.id!);

      // Assert - Success
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.contact).toBeDefined();
      expect(result.data!.changes).toHaveLength(3); // 2 from AI + 1 from LinkedIn
      expect(result.data!.relationships).toHaveLength(1);

      // Verify services were called
      expect(mockAIService.enhanceContact).toHaveBeenCalledWith(testContact);
      expect(mockLinkedInService.enrichContact).toHaveBeenCalledWith(
        testContact.id,
        testContact.linkedin
      );

      // Verify enrichment steps were logged
      const logEntries = await databaseService.dbAll(
        'SELECT * FROM contact_enrichment_log WHERE contact_id = ? ORDER BY created_at ASC',
        [testContact.id]
      );

      expect(logEntries.length).toBeGreaterThanOrEqual(6);

      // Verify step progression
      const stepTypes = logEntries.map((entry: any) => ({
        type: entry.enrichment_type,
        field: entry.field_updated,
        value: entry.new_value
      }));

      expect(stepTypes).toContainEqual({
        type: 'enrichment_started',
        field: 'start',
        value: 'Enhancement process initiated'
      });

      expect(stepTypes).toContainEqual({
        type: 'ai_analysis',
        field: 'start',
        value: 'Starting AI analysis'
      });

      expect(stepTypes).toContainEqual({
        type: 'ai_analysis',
        field: 'complete',
        value: 'Found 2 suggestions'
      });

      expect(stepTypes).toContainEqual({
        type: 'linkedin_enrichment',
        field: 'start',
        value: 'Starting LinkedIn profile analysis'
      });

      expect(stepTypes).toContainEqual({
        type: 'linkedin_enrichment',
        field: 'complete',
        value: 'LinkedIn enrichment successful'
      });

      expect(stepTypes).toContainEqual({
        type: 'enrichment_completed',
        field: 'complete',
        value: 'Enhancement completed with 3 changes'
      });
    });

    it('should handle LinkedIn enrichment failure and continue with AI only', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { ...testContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      const linkedInError = new Error('LinkedIn profile not accessible');

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockRejectedValue(linkedInError);

      // Act
      const result = await contactEnhancementService.enhanceContact(testContact.id!);

      // Assert - Success despite LinkedIn failure
      expect(result.success).toBe(true);
      expect(result.data!.changes).toHaveLength(1); // Only AI changes

      // Verify error was logged
      const logEntries = await databaseService.dbAll(
        'SELECT * FROM contact_enrichment_log WHERE contact_id = ? AND enrichment_type = ? AND field_updated = ?',
        [testContact.id, 'linkedin_enrichment', 'error']
      );

      expect(logEntries).toHaveLength(1);
      expect(logEntries[0].new_value).toBe('LinkedIn profile not accessible');
      expect(logEntries[0].confidence_score).toBe(0.0);
    });

    it('should skip LinkedIn enrichment when no LinkedIn URL is provided', async () => {
      // Arrange
      // Update contact to remove LinkedIn URL
      await contactService.update(testContact.id!, { linkedin: undefined });
      const updatedContact = await contactService.getById(testContact.id!);

      const mockAIEnhancements = {
        contact: { ...updatedContact!, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);

      // Act
      const result = await contactEnhancementService.enhanceContact(testContact.id!);

      // Assert
      expect(result.success).toBe(true);
      expect(mockLinkedInService.enrichContact).not.toHaveBeenCalled();

      // Verify no LinkedIn steps were logged
      const linkedInLogEntries = await databaseService.dbAll(
        'SELECT * FROM contact_enrichment_log WHERE contact_id = ? AND enrichment_type = ?',
        [testContact.id, 'linkedin_enrichment']
      );

      expect(linkedInLogEntries).toHaveLength(0);
    });
  });

  describe('Enrichment history retrieval integration', () => {
    it('should retrieve complete enrichment history after enrichment', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { ...testContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue({
        success: true,
        data: {
          data: { company: 'Tech Corp' },
          changes: [
            {
              field: 'company',
              oldValue: null,
              newValue: 'Tech Corp',
              confidence: 0.95,
              source: 'linkedin'
            }
          ]
        }
      });

      // First, perform enrichment
      await contactEnhancementService.enhanceContact(testContact.id!);

      // Act
      const historyResult = await contactEnhancementService.getEnhancementHistory(testContact.id!);

      // Assert
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toBeDefined();
      expect(historyResult.data!.length).toBeGreaterThanOrEqual(6);

      // Verify chronological order (most recent first)
      const timestamps = historyResult.data!.map(entry => new Date(entry.created_at).getTime());
      for (let i = 1; i < timestamps.length; i++) {
        expect(timestamps[i]).toBeLessThanOrEqual(timestamps[i - 1]);
      }
    });

    it('should filter enrichment history by minimum confidence', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { ...testContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);

      // Perform enrichment
      await contactEnhancementService.enhanceContact(testContact.id!);

      // Act - Get history with high confidence filter
      const historyResult = await contactEnhancementService.getEnhancementHistory(testContact.id!, 0.95);

      // Assert
      expect(historyResult.success).toBe(true);
      expect(historyResult.data).toBeDefined();
      
      // All returned entries should have confidence >= 0.95
      historyResult.data!.forEach(entry => {
        expect(entry.confidence_score).toBeGreaterThanOrEqual(0.95);
      });
    });
  });

  describe('Contact update integration', () => {
    it('should update contact with enriched data', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { 
          ...testContact, 
          job_title: 'Software Engineer',
          company: 'Tech Corp',
          skills: 'JavaScript, Python'
        },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);

      // Act
      const result = await contactEnhancementService.enhanceContact(testContact.id!);

      // Assert
      expect(result.success).toBe(true);

      // Verify contact was updated in database
      const updatedContact = await contactService.getById(testContact.id!);
      expect(updatedContact).toBeDefined();
      expect(updatedContact!.job_title).toBe('Software Engineer');
      expect(updatedContact!.company).toBe('Tech Corp');
    });

    it('should handle contact update failures gracefully', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { ...testContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);

      // Mock contact service update to fail
      const originalUpdate = contactService.update;
      contactService.update = jest.fn().mockResolvedValue({
        success: false,
        message: 'Database update failed'
      });

      // Act
      const result = await contactEnhancementService.enhanceContact(testContact.id!);

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Failed to update contact with enhancements');

      // Restore original method
      contactService.update = originalUpdate;
    });
  });

  describe('Error handling and logging integration', () => {
    it('should continue and log when step logging fails', async () => {
      // Arrange
      const mockAIEnhancements = {
        contact: { ...testContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);

      // Mock database to fail on first logging attempt but succeed on others
      const originalDbRun = databaseService.dbRun;
      let callCount = 0;
      databaseService.dbRun = jest.fn().mockImplementation((...args) => {
        callCount++;
        if (callCount === 1) {
          return Promise.reject(new Error('Logging failed'));
        }
        return originalDbRun.apply(databaseService, args);
      });

      // Act
      const result = await contactEnhancementService.enhanceContact(testContact.id!);

      // Assert - Should succeed despite logging failure
      expect(result.success).toBe(true);

      // Restore original method
      databaseService.dbRun = originalDbRun;
    });

    it('should handle non-existent contact gracefully', async () => {
      // Act
      const result = await contactEnhancementService.enhanceContact('nonexistent-contact-id');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact not found');
    });
  });

  describe('Performance and concurrency', () => {
    it('should handle multiple concurrent enrichments', async () => {
      // Arrange
      const contacts = [];
      for (let i = 0; i < 3; i++) {
        const contactResult = await contactService.create({
          first_name: `Test${i}`,
          last_name: 'User',
          email: `test${i}@example.com`
        });
        contacts.push(contactResult.data!);
      }

      const mockAIEnhancements = {
        contact: { job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9,
            source: 'ai-analysis'
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);

      // Act - Perform concurrent enrichments
      const enrichmentPromises = contacts.map(contact => 
        contactEnhancementService.enhanceContact(contact.id!)
      );

      const results = await Promise.all(enrichmentPromises);

      // Assert - All should succeed
      results.forEach(result => {
        expect(result.success).toBe(true);
      });

      // Verify all enrichments were logged
      const allLogEntries = await databaseService.dbAll(
        'SELECT DISTINCT contact_id FROM contact_enrichment_log'
      );

      expect(allLogEntries).toHaveLength(3);
    });
  });
});