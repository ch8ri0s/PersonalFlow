import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { ContactService } from '../../src/services/ContactService';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { ContactWorkflowOrchestrator } from '../../src/services/contact/ContactWorkflowOrchestrator';
import { CompanyService } from '../../src/services/company/CompanyService';
import KnowledgeGraphService from '../../src/services/KnowledgeGraphService';
import { EmbeddingsService } from '../../src/services/EmbeddingsService';
import VectorStoreService from '../../src/services/vector/VectorStoreService';
import TransformersService from '../../src/services/TransformersService';
import PromptManager from '../../src/services/PromptManager';
import AIService from '../../src/services/AIService';
import { DatabaseService } from '../../src/services/DatabaseService';
import { SettingsService } from '../../src/services/SettingsService';
import { UserService } from '../../src/services/UserService';
import path from 'path';
import fs from 'fs';
import os from 'os';

/**
 * E2E Integration Test for Contact Deduplication Flow
 * Tests the complete flow from contact creation to deduplication detection
 */
describe('Contact Deduplication E2E Integration', () => {
  let services: {
    databaseService: DatabaseService;
    settingsService: SettingsService;
    userService: UserService;
    contactService: ContactService;
    companyService: CompanyService;
    knowledgeGraphService: KnowledgeGraphService;
    transformersService: TransformersService;
    embeddingsService: EmbeddingsService;
    vectorStoreService: VectorStoreService;
    promptManager: PromptManager;
    aiService: AIService;
    contactDeduplicationService: ContactDeduplicationService;
    contactWorkflowOrchestrator: ContactWorkflowOrchestrator;
  };

  let tempDbPath: string;

  beforeAll(async () => {
    // Create temporary database for testing
    tempDbPath = path.join(os.tmpdir(), `test-dedup-${Date.now()}.db`);
    
    // Initialize core services
    services = {} as any;
    
    // Database and settings
    services.databaseService = new DatabaseService({ filePath: tempDbPath });
    await services.databaseService.initialize();
    
    services.settingsService = new SettingsService(services.databaseService);
    await services.settingsService.initialize();
    
    services.userService = new UserService(services.databaseService);
    
    // Business services
    services.contactService = new ContactService(services.databaseService);
    services.companyService = new CompanyService(services.databaseService);
    services.knowledgeGraphService = new KnowledgeGraphService(services.databaseService);
    
    // AI and Vector services
    services.transformersService = new TransformersService();
    await services.transformersService.initialize();
    
    services.embeddingsService = new EmbeddingsService(services.transformersService);
    
    services.vectorStoreService = new VectorStoreService();
    await services.vectorStoreService.initialize('intfloat/e5-small-v2', 384);
    
    // Mock prompt manager and AI service for testing
    services.promptManager = {
      isInitialized: () => true,
      getPrompt: async () => 'CONFIDENCE_THRESHOLD: 85\nTest prompt for deduplication...'
    } as any;
    
    services.aiService = {
      generateResponse: async () => ({ 
        success: false, 
        error: 'AI service disabled for E2E test' 
      })
    } as any;
    
    // Deduplication service with vector support
    services.contactDeduplicationService = new ContactDeduplicationService(
      services.promptManager,
      services.aiService,
      services.contactService,
      undefined, // monitoring service
      services.vectorStoreService,
      services.embeddingsService
    );
    await services.contactDeduplicationService.initialize();
    
    // Workflow orchestrator
    services.contactWorkflowOrchestrator = new ContactWorkflowOrchestrator(
      services.contactService as any,
      services.companyService,
      services.knowledgeGraphService,
      services.contactDeduplicationService
    );
    
    console.log('E2E test services initialized successfully');
  }, 30000); // 30 second timeout for initialization

  afterAll(async () => {
    // Cleanup
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  beforeEach(async () => {
    // Clear contacts before each test
    await services.databaseService.run('DELETE FROM contacts');
    await services.databaseService.run('DELETE FROM contact_emails');
    await services.databaseService.run('DELETE FROM contact_phones');
    
    // Clear vector store
    // Note: In a real implementation, you'd clear the vector database too
  });

  test('should detect exact name match with high confidence', async () => {
    // Create an existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'Roger',
      lastName: 'Federer',
      email: 'roger.federer@tennis.com',
      phone: '+1-555-0123',
      company: 'ATP'
    });

    expect(existingContact.success).toBe(true);

    // Try to create a duplicate
    const newContactData = {
      information: {
        firstName: 'Roger',
        lastName: 'Federer', // Exact match
        emails: [{ value: 'roger.federer@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'Professional Tennis'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBeGreaterThan(90);
    expect(result.data.possibleDuplicates).toHaveLength(1);
    expect(result.data.possibleDuplicates[0].name).toBe('Roger Federer');
  });

  test('should detect typo in last name (Roger Fedrer vs Roger Federer)', async () => {
    // Create an existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'Roger',
      lastName: 'Federer',
      email: 'roger.federer@tennis.com',
      phone: '+1-555-0123',
      company: 'ATP'
    });

    expect(existingContact.success).toBe(true);

    // Try to create contact with typo
    const newContactData = {
      information: {
        firstName: 'Roger',
        lastName: 'Fedrer', // Missing 'e' - this is the reported issue
        emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'Professional Tennis'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBeGreaterThan(75); // Should be high due to vector similarity
    expect(result.data.possibleDuplicates).toHaveLength(1);
    expect(result.data.possibleDuplicates[0].name).toBe('Roger Federer');
    
    console.log('Roger Fedrer vs Roger Federer result:', {
      hasDuplicates: result.data.hasDuplicates,
      confidence: result.data.confidence,
      reasoning: result.data.possibleDuplicates[0]?.reasoning
    });
  });

  test('should detect nickname variations (Jon vs Jonathan)', async () => {
    // Create existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'Jonathan',
      lastName: 'Doe',
      email: 'jonathan.doe@company.com',
      phone: '+1-555-0123',
      company: 'Acme Corp'
    });

    expect(existingContact.success).toBe(true);

    // Try to create contact with nickname
    const newContactData = {
      information: {
        firstName: 'Jon', // Nickname for Jonathan
        lastName: 'Doe',
        emails: [{ value: 'jon.doe@company.com', isPrimary: true }],
        phones: [{ value: '+1-555-0124', isPrimary: true, type: 'work' }],
        company: 'Acme Corporation'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBeGreaterThan(70);
    expect(result.data.possibleDuplicates).toHaveLength(1);
    expect(result.data.possibleDuplicates[0].name).toBe('Jonathan Doe');
  });

  test('should detect company name variations', async () => {
    // Create existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'John',
      lastName: 'Smith',
      email: 'john.smith@acme.com',
      phone: '+1-555-0123',
      company: 'Acme Corporation'
    });

    expect(existingContact.success).toBe(true);

    // Try to create contact with company variation
    const newContactData = {
      information: {
        firstName: 'John',
        lastName: 'Smith',
        emails: [{ value: 'j.smith@acme.com', isPrimary: true }],
        phones: [{ value: '+1-555-0124', isPrimary: true, type: 'work' }],
        company: 'Acme Inc' // Variation of "Acme Corporation"
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBeGreaterThan(80);
    expect(result.data.possibleDuplicates).toHaveLength(1);
  });

  test('should detect title/suffix variations (Dr. John Doe Jr. vs John Doe)', async () => {
    // Create existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@hospital.com',
      phone: '+1-555-0123',
      company: 'City Hospital'
    });

    expect(existingContact.success).toBe(true);

    // Try to create contact with title/suffix
    const newContactData = {
      information: {
        firstName: 'Dr. John',
        lastName: 'Doe Jr.',
        emails: [{ value: 'dr.john.doe@hospital.com', isPrimary: true }],
        phones: [{ value: '+1-555-0124', isPrimary: true, type: 'work' }],
        company: 'City Medical Center'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBeGreaterThan(70);
    expect(result.data.possibleDuplicates).toHaveLength(1);
  });

  test('should handle email domain similarity', async () => {
    // Create existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'Sarah',
      lastName: 'Wilson',
      email: 'sarah.wilson@company.com',
      phone: '+1-555-0123',
      company: 'Tech Startup'
    });

    expect(existingContact.success).toBe(true);

    // Try to create contact with same email domain
    const newContactData = {
      information: {
        firstName: 'Sarah',
        lastName: 'Wilson',
        emails: [{ value: 'swilson@company.com', isPrimary: true }], // Same domain, different format
        phones: [{ value: '+1-555-0124', isPrimary: true, type: 'work' }],
        company: 'Tech Company'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.confidence).toBeGreaterThan(85);
    expect(result.data.possibleDuplicates).toHaveLength(1);
  });

  test('should not flag completely different contacts as duplicates', async () => {
    // Create existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'Alice',
      lastName: 'Johnson',
      email: 'alice.johnson@company1.com',
      phone: '+1-555-0123',
      company: 'Company One'
    });

    expect(existingContact.success).toBe(true);

    // Try to create completely different contact
    const newContactData = {
      information: {
        firstName: 'Bob',
        lastName: 'Brown',
        emails: [{ value: 'bob.brown@company2.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'Company Two'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(false);
    expect(result.data.confidence).toBeLessThan(50);
    expect(result.data.possibleDuplicates).toHaveLength(0);
  });

  test('should handle multiple potential duplicates', async () => {
    // Create multiple existing contacts
    await services.contactService.createContact({
      firstName: 'Michael',
      lastName: 'Johnson',
      email: 'michael.johnson@company.com',
      phone: '+1-555-0123',
      company: 'Acme Corp'
    });

    await services.contactService.createContact({
      firstName: 'Mike',
      lastName: 'Johnson',
      email: 'mike.johnson@company.com',
      phone: '+1-555-0124',
      company: 'Acme Corporation'
    });

    await services.contactService.createContact({
      firstName: 'M.',
      lastName: 'Johnson',
      email: 'm.johnson@company.com',
      phone: '+1-555-0125',
      company: 'Acme Inc'
    });

    // Try to create contact that might match multiple
    const newContactData = {
      information: {
        firstName: 'Michael',
        lastName: 'Johnson',
        emails: [{ value: 'mjohnson@company.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'Acme'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    expect(result.data.possibleDuplicates.length).toBeGreaterThan(0);
    expect(result.data.confidence).toBeGreaterThan(80);
  });

  test('should verify vector strategy is being used over fuzzy fallback', async () => {
    // Create existing contact
    const existingContact = await services.contactService.createContact({
      firstName: 'Vector',
      lastName: 'Test',
      email: 'vector.test@ai.com',
      phone: '+1-555-0123',
      company: 'AI Company'
    });

    expect(existingContact.success).toBe(true);

    // Try to create similar contact
    const newContactData = {
      information: {
        firstName: 'Vector',
        lastName: 'Test',
        emails: [{ value: 'v.test@ai.com', isPrimary: true }],
        phones: [{ value: '+1-555-9999', isPrimary: true, type: 'work' }],
        company: 'AI Corp'
      }
    };

    const result = await services.contactWorkflowOrchestrator.executeCreateWorkflow(newContactData);

    expect(result.success).toBe(true);
    expect(result.data.hasDuplicates).toBe(true);
    
    // Check that vector strategy was used (should be mentioned in reasoning)
    const reasoning = result.data.possibleDuplicates[0]?.reasoning || '';
    expect(reasoning).toMatch(/VectorEmbedding/i);
    
    console.log('Vector strategy verification:', {
      hasDuplicates: result.data.hasDuplicates,
      confidence: result.data.confidence,
      strategy: reasoning
    });
  });
});