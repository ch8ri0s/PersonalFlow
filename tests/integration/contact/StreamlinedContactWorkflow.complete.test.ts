/**
 * Complete integration tests for the 6-step streamlined contact workflow
 * Tests the entire contact creation process from modal entry to final notification
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StreamlinedContactWorkflow } from '../../../src/services/contact/StreamlinedContactWorkflow';
import { ContactCreateOrchestrator } from '../../../src/services/contact/ContactCreateOrchestrator';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { CompanyExtractionService } from '../../../src/services/company/CompanyExtractionService';
import { CompanyService } from '../../../src/services/company/CompanyService';
import { EmbeddingCoordinator } from '../../../src/electron/services/EmbeddingCoordinator';
import { TestDatabaseService } from '../../__mocks__/TestDatabaseService';
import { modernContactFactory } from '../../utils/modernContactFactory';
import { logger } from '../../../src/utils/logger';
import { ServiceResultBuilder } from '../../../src/utils/ServiceResultBuilder';

// Mock external dependencies
vi.mock('../../../src/utils/logger');
vi.mock('../../../src/electron/services/EmbeddingCoordinator');

describe('Complete 6-Step Contact Workflow Integration', () => {
  let workflow: StreamlinedContactWorkflow;
  let orchestrator: ContactCreateOrchestrator;
  let deduplicationService: ContactDeduplicationService;
  let companyExtractionService: CompanyExtractionService;
  let companyService: CompanyService;
  let mockDatabase: TestDatabaseService;
  
  const mockLogger = vi.mocked(logger);
  const mockEmbeddingCoordinator = vi.mocked(EmbeddingCoordinator);

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Setup test database
    mockDatabase = new TestDatabaseService();
    
    // Initialize services with dependency injection
    deduplicationService = new ContactDeduplicationService(mockDatabase);
    companyExtractionService = new CompanyExtractionService(mockDatabase);
    companyService = new CompanyService(mockDatabase);
    
    orchestrator = new ContactCreateOrchestrator(
      mockDatabase,
      deduplicationService,
      companyExtractionService,
      companyService
    );
    
    workflow = new StreamlinedContactWorkflow(orchestrator);

    // Mock embedding coordinator responses
    mockEmbeddingCoordinator.generateContactEmbedding.mockResolvedValue([0.1, 0.2, 0.3]);
    mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Step 1: Contact Modal Entry', () => {
    it('should validate and accept complete contact data', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete({
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@example.com',
        phone: '+1 (555) 123-4567',
        company: 'Tech Corp',
        job_title: 'Senior Engineer'
      });

      // Act
      const validationResult = await workflow.validateContactInput(contactData);

      // Assert
      expect(validationResult.isValid).toBe(true);
      expect(validationResult.errors).toHaveLength(0);
      expect(validationResult.sanitizedData).toBeDefined();
    });

    it('should validate and accept minimal contact data', async () => {
      // Arrange
      const minimalData = modernContactFactory.createMinimal({
        first_name: 'Jane',
        last_name: 'Doe'
      });

      // Act
      const validationResult = await workflow.validateContactInput(minimalData);

      // Assert
      expect(validationResult.isValid).toBe(true);
      expect(validationResult.sanitizedData.first_name).toBe('Jane');
      expect(validationResult.sanitizedData.last_name).toBe('Doe');
    });

    it('should reject invalid contact data', async () => {
      // Arrange
      const invalidData = {
        first_name: '', // Required field missing
        last_name: 'Doe',
        email: 'invalid-email', // Invalid email format
        phone: '123' // Invalid phone format
      };

      // Act
      const validationResult = await workflow.validateContactInput(invalidData);

      // Assert
      expect(validationResult.isValid).toBe(false);
      expect(validationResult.errors.length).toBeGreaterThan(0);
      expect(validationResult.errors).toContain(
        expect.stringMatching(/first_name|required/i)
      );
    });
  });

  describe('Step 2: Deduplication Check', () => {
    beforeEach(() => {
      // Setup existing contacts in database for deduplication testing
      mockDatabase.addMockContact({
        id: '1',
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@techcorp.com',
        company: 'Tech Corp'
      });
    });

    it('should detect high-confidence duplicates', async () => {
      // Arrange - Very similar contact
      const newContactData = modernContactFactory.createComplete({
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@example.com', // Different email, same person
        company: 'Tech Corp'
      });

      // Mock high similarity embedding
      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([
        { id: '1', similarity: 0.95 }
      ]);

      // Act
      const duplicateResult = await workflow.checkForDuplicates(newContactData);

      // Assert
      expect(duplicateResult.hasDuplicates).toBe(true);
      expect(duplicateResult.confidence).toBeGreaterThan(0.8);
      expect(duplicateResult.possibleDuplicates).toHaveLength(1);
      expect(duplicateResult.requiresManualReview).toBe(true);
    });

    it('should allow contacts with low similarity', async () => {
      // Arrange - Different contact
      const newContactData = modernContactFactory.createComplete({
        first_name: 'Alice',
        last_name: 'Johnson',
        email: 'alice@different-company.com',
        company: 'Different Corp'
      });

      // Mock low similarity
      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([
        { id: '1', similarity: 0.2 }
      ]);

      // Act
      const duplicateResult = await workflow.checkForDuplicates(newContactData);

      // Assert
      expect(duplicateResult.hasDuplicates).toBe(false);
      expect(duplicateResult.requiresManualReview).toBe(false);
      expect(duplicateResult.shouldProceed).toBe(true);
    });

    it('should handle deduplication service failures gracefully', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete();
      mockEmbeddingCoordinator.findSimilarContacts.mockRejectedValue(
        new Error('Embedding service unavailable')
      );

      // Act
      const duplicateResult = await workflow.checkForDuplicates(contactData);

      // Assert - Should fallback to fuzzy matching
      expect(duplicateResult.hasDuplicates).toBe(false);
      expect(duplicateResult.usedFallbackMethod).toBe(true);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringMatching(/deduplication.*fallback/i),
        expect.any(Object)
      );
    });
  });

  describe('Step 3: Merge Decision', () => {
    it('should proceed automatically when below merge threshold', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete();
      const lowConfidenceDuplicates = {
        hasDuplicates: true,
        confidence: 0.3, // Below threshold
        possibleDuplicates: [{ id: '1', similarity: 0.3 }],
        requiresManualReview: false,
        shouldProceed: true
      };

      // Act
      const decision = await workflow.makeMergeDecision(contactData, lowConfidenceDuplicates);

      // Assert
      expect(decision.shouldProceed).toBe(true);
      expect(decision.requiresUserInput).toBe(false);
      expect(decision.autoDecision).toBe('proceed');
    });

    it('should require manual review for high-confidence duplicates', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete();
      const highConfidenceDuplicates = {
        hasDuplicates: true,
        confidence: 0.9, // Above threshold
        possibleDuplicates: [{ id: '1', similarity: 0.9 }],
        requiresManualReview: true,
        shouldProceed: false
      };

      // Act
      const decision = await workflow.makeMergeDecision(contactData, highConfidenceDuplicates);

      // Assert
      expect(decision.shouldProceed).toBe(false);
      expect(decision.requiresUserInput).toBe(true);
      expect(decision.recommendedAction).toBe('merge');
      expect(decision.duplicateContacts).toHaveLength(1);
    });
  });

  describe('Step 4: Auto-Company Extraction', () => {
    it('should extract company information in background', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete({
        company: 'Microsoft Corporation',
        email: 'user@microsoft.com',
        job_title: 'Software Engineer'
      });

      // Mock successful company extraction
      vi.spyOn(companyExtractionService, 'extractCompanyInfo').mockResolvedValue(
        ServiceResultBuilder.success({
          name: 'Microsoft Corporation',
          domain: 'microsoft.com',
          industry: 'Technology',
          size: '100000+',
          location: 'Redmond, WA'
        })
      );

      // Act
      const extractionResult = await workflow.extractCompanyInformation(contactData);

      // Assert
      expect(extractionResult.success).toBe(true);
      expect(extractionResult.data.name).toBe('Microsoft Corporation');
      expect(extractionResult.data.domain).toBe('microsoft.com');
      expect(companyExtractionService.extractCompanyInfo).toHaveBeenCalledWith(
        expect.objectContaining({
          companyName: 'Microsoft Corporation',
          contactEmail: 'user@microsoft.com'
        })
      );
    });

    it('should handle company extraction failures gracefully', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete({
        company: 'Unknown Small Business'
      });

      vi.spyOn(companyExtractionService, 'extractCompanyInfo').mockResolvedValue(
        ServiceResultBuilder.error('Company not found in databases')
      );

      // Act
      const extractionResult = await workflow.extractCompanyInformation(contactData);

      // Assert
      expect(extractionResult.success).toBe(false);
      expect(extractionResult.shouldContinueWorkflow).toBe(true); // Don't block contact creation
    });
  });

  describe('Step 5: Company Confirmation', () => {
    it('should create company when extraction is successful', async () => {
      // Arrange
      const companyInfo = {
        name: 'Tech Innovations LLC',
        domain: 'techinno.com',
        industry: 'Software',
        size: '50-100'
      };

      vi.spyOn(companyService, 'findByName').mockResolvedValue(
        ServiceResultBuilder.success(null)
      ); // Company doesn't exist
      vi.spyOn(companyService, 'create').mockResolvedValue(
        ServiceResultBuilder.success({ id: 'company-123', ...companyInfo })
      );

      // Act
      const confirmationResult = await workflow.confirmCompanyCreation(companyInfo);

      // Assert
      expect(confirmationResult.success).toBe(true);
      expect(confirmationResult.data.companyId).toBe('company-123');
      expect(companyService.create).toHaveBeenCalledWith(
        expect.objectContaining(companyInfo)
      );
    });

    it('should skip company creation if company already exists', async () => {
      // Arrange
      const existingCompany = {
        id: 'existing-123',
        name: 'Existing Corp',
        domain: 'existing.com'
      };

      vi.spyOn(companyService, 'findByName').mockResolvedValue(
        ServiceResultBuilder.success(existingCompany)
      );
      vi.spyOn(companyService, 'create').mockImplementation(vi.fn());

      // Act
      const confirmationResult = await workflow.confirmCompanyCreation({
        name: 'Existing Corp'
      });

      // Assert
      expect(confirmationResult.success).toBe(true);
      expect(confirmationResult.data.companyId).toBe('existing-123');
      expect(confirmationResult.data.wasCreated).toBe(false);
      expect(companyService.create).not.toHaveBeenCalled();
    });
  });

  describe('Step 6: Contact Creation & Notification', () => {
    it('should successfully create contact and send notification', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete({
        first_name: 'Sarah',
        last_name: 'Connor',
        email: 'sarah.connor@resistance.com',
        company: 'Resistance'
      });

      const mockCreatedContact = { id: 'contact-456', ...contactData };
      vi.spyOn(orchestrator, 'createContact').mockResolvedValue(
        ServiceResultBuilder.success(mockCreatedContact)
      );

      // Act
      const creationResult = await workflow.createContactWithNotification(contactData);

      // Assert
      expect(creationResult.success).toBe(true);
      expect(creationResult.data.id).toBe('contact-456');
      expect(creationResult.data.notificationSent).toBe(true);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringMatching(/contact.*created.*successfully/i),
        expect.objectContaining({ contactId: 'contact-456' })
      );
    });

    it('should handle contact creation failures', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete();
      vi.spyOn(orchestrator, 'createContact').mockResolvedValue(
        ServiceResultBuilder.error('Database connection failed')
      );

      // Act
      const creationResult = await workflow.createContactWithNotification(contactData);

      // Assert
      expect(creationResult.success).toBe(false);
      expect(creationResult.error).toContain('Database connection failed');
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringMatching(/contact.*creation.*failed/i),
        expect.any(Object)
      );
    });
  });

  describe('Complete End-to-End Workflow', () => {
    it('should complete full 6-step workflow successfully', async () => {
      // Arrange - Setup successful mocks for all steps
      const contactData = modernContactFactory.createComplete({
        first_name: 'Tony',
        last_name: 'Stark',
        email: 'tony@starkindustries.com',
        company: 'Stark Industries',
        job_title: 'CEO'
      });

      // Mock all service calls for success path
      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([]);
      vi.spyOn(companyExtractionService, 'extractCompanyInfo').mockResolvedValue(
        ServiceResultBuilder.success({
          name: 'Stark Industries',
          domain: 'starkindustries.com',
          industry: 'Technology'
        })
      );
      vi.spyOn(companyService, 'findByName').mockResolvedValue(
        ServiceResultBuilder.success(null)
      );
      vi.spyOn(companyService, 'create').mockResolvedValue(
        ServiceResultBuilder.success({ id: 'company-stark', name: 'Stark Industries' })
      );
      vi.spyOn(orchestrator, 'createContact').mockResolvedValue(
        ServiceResultBuilder.success({ id: 'contact-tony', ...contactData })
      );

      // Act
      const workflowResult = await workflow.executeCompleteWorkflow(contactData);

      // Assert
      expect(workflowResult.success).toBe(true);
      expect(workflowResult.data.contactId).toBe('contact-tony');
      expect(workflowResult.data.companyId).toBe('company-stark');
      expect(workflowResult.data.stepsCompleted).toBe(6);
      expect(workflowResult.data.workflowDuration).toBeGreaterThan(0);

      // Verify all steps were executed
      expect(workflowResult.data.stepResults).toEqual([
        expect.objectContaining({ step: 1, success: true }),
        expect.objectContaining({ step: 2, success: true }),
        expect.objectContaining({ step: 3, success: true }),
        expect.objectContaining({ step: 4, success: true }),
        expect.objectContaining({ step: 5, success: true }),
        expect.objectContaining({ step: 6, success: true })
      ]);
    });

    it('should handle partial workflow failures gracefully', async () => {
      // Arrange - Setup failure in step 4 (company extraction)
      const contactData = modernContactFactory.createComplete();

      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([]);
      vi.spyOn(companyExtractionService, 'extractCompanyInfo').mockRejectedValue(
        new Error('External API timeout')
      );
      vi.spyOn(orchestrator, 'createContact').mockResolvedValue(
        ServiceResultBuilder.success({ id: 'contact-partial', ...contactData })
      );

      // Act
      const workflowResult = await workflow.executeCompleteWorkflow(contactData);

      // Assert
      expect(workflowResult.success).toBe(true); // Contact should still be created
      expect(workflowResult.data.contactId).toBe('contact-partial');
      expect(workflowResult.data.stepsCompleted).toBe(6); // All steps attempted
      expect(workflowResult.data.partialFailures).toContain('company_extraction');
      expect(workflowResult.warnings).toContain(
        expect.stringMatching(/company.*extraction.*failed/i)
      );
    });

    it('should abort workflow on critical step failures', async () => {
      // Arrange - Setup failure in step 1 (validation)
      const invalidContactData = {
        first_name: '', // Missing required field
        last_name: '',
        email: 'invalid'
      };

      // Act
      const workflowResult = await workflow.executeCompleteWorkflow(invalidContactData);

      // Assert
      expect(workflowResult.success).toBe(false);
      expect(workflowResult.error).toContain('validation');
      expect(workflowResult.data.stepsCompleted).toBeLessThan(6);
      expect(workflowResult.data.abortedAtStep).toBe(1);
    });

    it('should handle concurrent workflow executions', async () => {
      // Arrange - Multiple contacts being created simultaneously
      const contacts = [
        modernContactFactory.createComplete({ first_name: 'User1' }),
        modernContactFactory.createComplete({ first_name: 'User2' }),
        modernContactFactory.createComplete({ first_name: 'User3' })
      ];

      // Mock successful responses
      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([]);
      vi.spyOn(orchestrator, 'createContact').mockImplementation(async (data) =>
        ServiceResultBuilder.success({ id: `contact-${data.first_name}`, ...data })
      );

      // Act
      const workflowPromises = contacts.map(contact =>
        workflow.executeCompleteWorkflow(contact)
      );
      const results = await Promise.all(workflowPromises);

      // Assert
      expect(results).toHaveLength(3);
      results.forEach((result, index) => {
        expect(result.success).toBe(true);
        expect(result.data.contactId).toBe(`contact-User${index + 1}`);
      });
    });
  });

  describe('Performance and Reliability', () => {
    it('should complete workflow within acceptable time limits', async () => {
      // Arrange
      const contactData = modernContactFactory.createComplete();
      const maxExecutionTime = 5000; // 5 seconds

      // Mock all services for success
      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([]);
      vi.spyOn(orchestrator, 'createContact').mockResolvedValue(
        ServiceResultBuilder.success({ id: 'perf-test', ...contactData })
      );

      // Act
      const startTime = Date.now();
      const workflowResult = await workflow.executeCompleteWorkflow(contactData);
      const executionTime = Date.now() - startTime;

      // Assert
      expect(workflowResult.success).toBe(true);
      expect(executionTime).toBeLessThan(maxExecutionTime);
      expect(workflowResult.data.workflowDuration).toBe(executionTime);
    });

    it('should handle memory pressure during bulk operations', async () => {
      // Arrange - Create many contacts to test memory handling
      const bulkContacts = Array.from({ length: 50 }, (_, i) =>
        modernContactFactory.createComplete({ first_name: `BulkUser${i}` })
      );

      mockEmbeddingCoordinator.findSimilarContacts.mockResolvedValue([]);
      vi.spyOn(orchestrator, 'createContact').mockImplementation(async (data) =>
        ServiceResultBuilder.success({ id: `bulk-${data.first_name}`, ...data })
      );

      // Act
      const results = [];
      for (const contact of bulkContacts) {
        const result = await workflow.executeCompleteWorkflow(contact);
        results.push(result);
        
        // Small delay to prevent overwhelming the system
        await new Promise(resolve => setTimeout(resolve, 10));
      }

      // Assert
      expect(results).toHaveLength(50);
      expect(results.every(r => r.success)).toBe(true);
    });
  });
});