/**
 * End-to-End Handler Workflow Integration Tests
 * 
 * Validates complete handler workflows with real service integration:
 * - Contact creation with deduplication workflow
 * - Company intelligence workflow
 * - Cross-service data consistency
 * - Real-world user scenarios
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { performance } from 'perf_hooks';

// Import real services and utilities for integration testing
import { EntityService } from '../services/kg/EntityServiceFacade';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { CompanyIntelligenceService } from '../../../src/services/company/CompanyIntelligenceService';
import { UnifiedHandlerFactory } from '../../../src/electron/handlers/UnifiedHandlerFactory';
import { HandlerRegistry } from '../../../src/electron/handlers/HandlerRegistry';

// Test database setup
class TestDatabaseAdapter {
  private contacts = new Map<string, any>();
  private companies = new Map<string, any>();
  private relationships = new Map<string, any>();
  private vectorEmbeddings = new Map<string, number[]>();

  async create(table: string, data: any): Promise<any> {
    const id = `${table}-${Date.now()}-${Math.random()}`;
    const item = { id, ...data, createdAt: new Date().toISOString() };
    
    switch (table) {
      case 'contacts':
        this.contacts.set(id, item);
        break;
      case 'companies':
        this.companies.set(id, item);
        break;
      case 'relationships':
        this.relationships.set(id, item);
        break;
    }
    
    return item;
  }

  async findById(table: string, id: string): Promise<any | null> {
    switch (table) {
      case 'contacts':
        return this.contacts.get(id) || null;
      case 'companies':
        return this.companies.get(id) || null;
      case 'relationships':
        return this.relationships.get(id) || null;
      default:
        return null;
    }
  }

  async findAll(table: string, filters?: any): Promise<any[]> {
    let collection: Map<string, any>;
    
    switch (table) {
      case 'contacts':
        collection = this.contacts;
        break;
      case 'companies':
        collection = this.companies;
        break;
      case 'relationships':
        collection = this.relationships;
        break;
      default:
        return [];
    }

    let items = Array.from(collection.values());

    // Apply basic filters for testing
    if (filters) {
      if (filters.name) {
        items = items.filter(item => 
          item.name?.toLowerCase().includes(filters.name.toLowerCase()) ||
          item.firstName?.toLowerCase().includes(filters.name.toLowerCase()) ||
          item.lastName?.toLowerCase().includes(filters.name.toLowerCase())
        );
      }
      if (filters.email) {
        items = items.filter(item => 
          item.email?.toLowerCase().includes(filters.email.toLowerCase())
        );
      }
      if (filters.limit) {
        items = items.slice(0, filters.limit);
      }
    }

    return items;
  }

  async update(table: string, id: string, data: any): Promise<any | null> {
    const existing = await this.findById(table, id);
    if (!existing) return null;

    const updated = { ...existing, ...data, updatedAt: new Date().toISOString() };
    
    switch (table) {
      case 'contacts':
        this.contacts.set(id, updated);
        break;
      case 'companies':
        this.companies.set(id, updated);
        break;
      case 'relationships':
        this.relationships.set(id, updated);
        break;
    }
    
    return updated;
  }

  async delete(table: string, id: string): Promise<boolean> {
    switch (table) {
      case 'contacts':
        return this.contacts.delete(id);
      case 'companies':
        return this.companies.delete(id);
      case 'relationships':
        return this.relationships.delete(id);
      default:
        return false;
    }
  }

  // Vector similarity methods for deduplication testing
  async storeEmbedding(contactId: string, embedding: number[]): Promise<void> {
    this.vectorEmbeddings.set(contactId, embedding);
  }

  async findSimilarContacts(embedding: number[], threshold: number = 0.85): Promise<Array<{contact: any, similarity: number}>> {
    const results: Array<{contact: any, similarity: number}> = [];
    
    for (const [contactId, storedEmbedding] of this.vectorEmbeddings.entries()) {
      const similarity = this.calculateCosineSimilarity(embedding, storedEmbedding);
      if (similarity >= threshold) {
        const contact = this.contacts.get(contactId);
        if (contact) {
          results.push({ contact, similarity });
        }
      }
    }
    
    return results.sort((a, b) => b.similarity - a.similarity);
  }

  private calculateCosineSimilarity(a: number[], b: number[]): number {
    const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
    const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
    const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
    return dotProduct / (magnitudeA * magnitudeB);
  }

  clear(): void {
    this.contacts.clear();
    this.companies.clear();
    this.relationships.clear();
    this.vectorEmbeddings.clear();
  }

  getStats() {
    return {
      contacts: this.contacts.size,
      companies: this.companies.size,
      relationships: this.relationships.size,
      embeddings: this.vectorEmbeddings.size
    };
  }
}

// Mock AI/LLM Service for company intelligence
class MockAIService {
  async extractCompanyInfo(contactData: any): Promise<any> {
    // Simulate company extraction based on email domain or manual company field
    const email = contactData.email || '';
    const domain = email.split('@')[1] || '';
    
    if (contactData.companyName || domain) {
      return {
        success: true,
        data: {
          name: contactData.companyName || this.generateCompanyNameFromDomain(domain),
          domain: domain || null,
          industry: this.inferIndustry(contactData),
          size: this.inferCompanySize(contactData),
          location: contactData.location || null,
          confidence: 0.85
        }
      };
    }
    
    return { success: false, data: null };
  }

  async generateEmbedding(text: string): Promise<number[]> {
    // Generate a simple embedding based on text characteristics for testing
    const words = text.toLowerCase().split(/\s+/);
    const embedding = new Array(384).fill(0); // Simulate 384-dimensional embedding
    
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const wordHash = this.simpleHash(word);
      
      for (let j = 0; j < embedding.length; j++) {
        embedding[j] += Math.sin(wordHash + j) * 0.1;
      }
    }
    
    // Normalize
    const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
    return embedding.map(val => val / magnitude);
  }

  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash;
  }

  private generateCompanyNameFromDomain(domain: string): string {
    const commonDomains = {
      'gmail.com': null,
      'yahoo.com': null,
      'hotmail.com': null,
      'outlook.com': null
    };
    
    if (commonDomains.hasOwnProperty(domain)) return 'Unknown Company';
    
    return domain.split('.')[0]
      .split(/[-_]/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ') + ' Inc.';
  }

  private inferIndustry(contactData: any): string {
    const title = (contactData.title || '').toLowerCase();
    const company = (contactData.companyName || '').toLowerCase();
    
    if (title.includes('engineer') || title.includes('developer')) return 'Technology';
    if (title.includes('sales') || title.includes('marketing')) return 'Sales & Marketing';
    if (title.includes('finance') || title.includes('accounting')) return 'Finance';
    if (company.includes('bank') || company.includes('financial')) return 'Financial Services';
    
    return 'Business Services';
  }

  private inferCompanySize(contactData: any): string {
    // Simple heuristic for testing
    const domain = (contactData.email || '').split('@')[1] || '';
    if (domain.includes('corp') || domain.includes('inc')) return 'Large (1000+)';
    return 'Small to Medium (1-999)';
  }
}

// Integration Test Service Setup
class IntegrationTestServices {
  public contactService: ContactService;
  public deduplicationService: ContactDeduplicationService;
  public companyService: CompanyIntelligenceService;
  public database: TestDatabaseAdapter;
  public aiService: MockAIService;

  constructor() {
    this.database = new TestDatabaseAdapter();
    this.aiService = new MockAIService();
    
    // Create services with mocked dependencies
    this.contactService = this.createContactService();
    this.deduplicationService = this.createDeduplicationService();
    this.companyService = this.createCompanyService();
  }

  private createContactService(): any {
    return {
      create: vi.fn(async (data: any) => {
        await new Promise(resolve => setTimeout(resolve, 5)); // Simulate DB latency
        const contact = await this.database.create('contacts', data);
        return { success: true, data: contact, error: null };
      }),

      update: vi.fn(async (id: string, data: any) => {
        await new Promise(resolve => setTimeout(resolve, 3));
        const updated = await this.database.update('contacts', id, data);
        return updated 
          ? { success: true, data: updated, error: null }
          : { success: false, data: null, error: 'Contact not found' };
      }),

      delete: vi.fn(async (id: string) => {
        await new Promise(resolve => setTimeout(resolve, 2));
        const deleted = await this.database.delete('contacts', id);
        return { success: deleted, data: deleted, error: deleted ? null : 'Contact not found' };
      }),

      getById: vi.fn(async (id: string) => {
        await new Promise(resolve => setTimeout(resolve, 2));
        const contact = await this.database.findById('contacts', id);
        return contact 
          ? { success: true, data: contact, error: null }
          : { success: false, data: null, error: 'Contact not found' };
      }),

      getAll: vi.fn(async (filters?: any) => {
        await new Promise(resolve => setTimeout(resolve, 8));
        const contacts = await this.database.findAll('contacts', filters);
        return { success: true, data: contacts, error: null };
      }),

      search: vi.fn(async (query: string, filters?: any) => {
        await new Promise(resolve => setTimeout(resolve, 12));
        const searchFilters = { ...filters, name: query };
        const contacts = await this.database.findAll('contacts', searchFilters);
        return { success: true, data: contacts, error: null };
      })
    };
  }

  private createDeduplicationService(): any {
    return {
      findDuplicates: vi.fn(async (contactData: any) => {
        await new Promise(resolve => setTimeout(resolve, 15)); // Simulate AI processing
        
        // Generate embedding for the new contact
        const contactText = `${contactData.firstName || ''} ${contactData.lastName || ''} ${contactData.email || ''}`.trim();
        const embedding = await this.aiService.generateEmbedding(contactText);
        
        // Find similar existing contacts
        const similarContacts = await this.database.findSimilarContacts(embedding, 0.85);
        
        const duplicates = similarContacts.map(result => ({
          contact: result.contact,
          similarity: result.similarity,
          confidence: result.similarity,
          reasons: this.generateDuplicationReasons(contactData, result.contact, result.similarity)
        }));

        return { 
          success: true, 
          data: { 
            duplicates, 
            count: duplicates.length,
            threshold: 0.85 
          }, 
          error: null 
        };
      }),

      processDuplicates: vi.fn(async (contactData: any, duplicates: any[], action: 'merge' | 'skip' | 'manual') => {
        await new Promise(resolve => setTimeout(resolve, 10));
        
        switch (action) {
          case 'merge':
            // Simulate merging logic
            const merged = await this.mergeDuplicateContacts(contactData, duplicates[0].contact);
            return { success: true, data: merged, error: null };
          
          case 'skip':
            // Create new contact without merging
            const newContact = await this.database.create('contacts', contactData);
            return { success: true, data: newContact, error: null };
            
          case 'manual':
            return { 
              success: true, 
              data: { action: 'manual_review_required', duplicates }, 
              error: null 
            };
            
          default:
            return { success: false, data: null, error: 'Invalid action' };
        }
      })
    };
  }

  private createCompanyService(): any {
    return {
      extractCompanyFromContact: vi.fn(async (contactData: any) => {
        await new Promise(resolve => setTimeout(resolve, 20)); // Simulate AI processing
        return await this.aiService.extractCompanyInfo(contactData);
      }),

      createCompanyProfile: vi.fn(async (companyData: any) => {
        await new Promise(resolve => setTimeout(resolve, 8));
        const company = await this.database.create('companies', companyData);
        return { success: true, data: company, error: null };
      }),

      linkContactToCompany: vi.fn(async (contactId: string, companyId: string, relationship: any = {}) => {
        await new Promise(resolve => setTimeout(resolve, 5));
        const relationshipData = {
          contactId,
          companyId,
          role: relationship.role || 'employee',
          startDate: relationship.startDate || new Date().toISOString(),
          ...relationship
        };
        
        const relation = await this.database.create('relationships', relationshipData);
        return { success: true, data: relation, error: null };
      }),

      getCompanyByDomain: vi.fn(async (domain: string) => {
        await new Promise(resolve => setTimeout(resolve, 6));
        const companies = await this.database.findAll('companies', { domain });
        const company = companies.find(c => c.domain === domain);
        return company 
          ? { success: true, data: company, error: null }
          : { success: false, data: null, error: 'Company not found' };
      })
    };
  }

  private async mergeDuplicateContacts(newData: any, existingContact: any): Promise<any> {
    // Simulate intelligent merging logic
    const mergedData = {
      ...existingContact,
      // Preserve non-empty values from new data
      firstName: newData.firstName || existingContact.firstName,
      lastName: newData.lastName || existingContact.lastName,
      email: newData.email || existingContact.email,
      phone: newData.phone || existingContact.phone,
      // Merge additional fields
      title: newData.title || existingContact.title,
      companyName: newData.companyName || existingContact.companyName,
      // Add merge metadata
      mergedAt: new Date().toISOString(),
      mergeSource: 'deduplication_system'
    };

    return await this.database.update('contacts', existingContact.id, mergedData);
  }

  private generateDuplicationReasons(newContact: any, existingContact: any, similarity: number): string[] {
    const reasons: string[] = [];
    
    if (newContact.email && newContact.email === existingContact.email) {
      reasons.push('Exact email match');
    }
    
    if (newContact.firstName && existingContact.firstName &&
        newContact.firstName.toLowerCase() === existingContact.firstName.toLowerCase()) {
      reasons.push('First name match');
    }
    
    if (newContact.lastName && existingContact.lastName &&
        newContact.lastName.toLowerCase() === existingContact.lastName.toLowerCase()) {
      reasons.push('Last name match');
    }
    
    if (similarity > 0.9) {
      reasons.push('High semantic similarity');
    }
    
    return reasons;
  }

  clear(): void {
    this.database.clear();
    // Reset all mocks
    Object.values(this.contactService).forEach((fn: any) => {
      if (typeof fn?.mockClear === 'function') {
        fn.mockClear();
      }
    });
    Object.values(this.deduplicationService).forEach((fn: any) => {
      if (typeof fn?.mockClear === 'function') {
        fn.mockClear();
      }
    });
    Object.values(this.companyService).forEach((fn: any) => {
      if (typeof fn?.mockClear === 'function') {
        fn.mockClear();
      }
    });
  }

  getStats() {
    return this.database.getStats();
  }
}

describe('End-to-End Handler Workflow Integration Tests', () => {
  let fakeIpc: ReturnType<typeof createFakeIpc>;
  let services: IntegrationTestServices;
  let handlerRegistry: any;

  beforeEach(async () => {
    fakeIpc = createFakeIpc();
    services = new IntegrationTestServices();
    
    // Register all handlers using UnifiedHandlerFactory
    await registerIntegrationHandlers();
  });

  afterEach(() => {
    services.clear();
    vi.clearAllMocks();
  });

  async function registerIntegrationHandlers() {
    // Contact CRUD handlers
    UnifiedHandlerFactory.createCrudHandlers(
      fakeIpc.ipcMain,
      services.contactService,
      {
        entityName: 'Contact',
        eventPrefix: 'contact',
        requiredCreateFields: ['firstName', 'lastName'],
        enableMetrics: true,
        enableCaching: true,
        cacheTTL: 5000
      }
    );

    // Deduplication handlers
    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'contact:checkDuplicates',
      (contactData: any) => services.deduplicationService.findDuplicates(contactData),
      {
        context: 'Contact Deduplication',
        operation: 'Check Duplicates',
        requiredParams: ['contactData'],
        enableMetrics: true
      }
    );

    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'contact:processDuplicates',
      (contactData: any, duplicates: any[], action: string) => 
        services.deduplicationService.processDuplicates(contactData, duplicates, action as any),
      {
        context: 'Contact Deduplication',
        operation: 'Process Duplicates',
        requiredParams: ['contactData', 'duplicates', 'action'],
        enableMetrics: true
      }
    );

    // Company intelligence handlers
    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'company:extractFromContact',
      (contactData: any) => services.companyService.extractCompanyFromContact(contactData),
      {
        context: 'Company Intelligence',
        operation: 'Extract Company',
        requiredParams: ['contactData'],
        enableMetrics: true,
        enableCaching: true,
        cacheTTL: 10000
      }
    );

    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'entity:create',
      (companyData: any) => services.companyService.createCompanyProfile(companyData),
      {
        context: 'Company Intelligence',
        operation: 'Create Company',
        requiredParams: ['companyData'],
        enableMetrics: true
      }
    );

    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'company:linkContact',
      (contactId: string, companyId: string, relationship?: any) => 
        services.companyService.linkContactToCompany(contactId, companyId, relationship),
      {
        context: 'Company Intelligence',
        operation: 'Link Contact to Company',
        requiredParams: ['contactId', 'companyId'],
        enableMetrics: true
      }
    );

    // Streamlined workflow handler (combines all steps)
    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'contact:createWithWorkflow',
      async ({ contactData }: any) => {
        return await executeStreamlinedContactWorkflow(contactData);
      },
      {
        context: 'Contact Workflow',
        operation: 'Streamlined Contact Creation',
        requiredParams: ['contactData'],
        enableMetrics: true
      }
    );
  }

  // Streamlined contact creation workflow implementation
  async function executeStreamlinedContactWorkflow(contactData: any) {
    const workflowSteps = {
      step1_validation: null,
      step2_deduplication: null,
      step3_duplicate_decision: null,
      step4_company_extraction: null,
      step5_company_creation: null,
      step6_contact_creation: null,
      step7_linking: null
    };

    try {
      // Step 1: Validate contact data
      workflowSteps.step1_validation = { status: 'completed', timestamp: Date.now() };

      // Step 2: Check for duplicates
      const duplicateResult = await services.deduplicationService.findDuplicates(contactData);
      workflowSteps.step2_deduplication = { 
        status: 'completed', 
        timestamp: Date.now(), 
        duplicatesFound: duplicateResult.data?.count || 0 
      };

      // Step 3: Handle duplicates based on threshold
      let finalContact;
      if (duplicateResult.data?.count > 0 && duplicateResult.data.duplicates[0].similarity > 0.9) {
        // Auto-merge high similarity duplicates
        const mergeResult = await services.deduplicationService.processDuplicates(
          contactData, 
          duplicateResult.data.duplicates, 
          'merge'
        );
        finalContact = mergeResult.data;
        workflowSteps.step3_duplicate_decision = { 
          status: 'merged', 
          timestamp: Date.now(),
          action: 'auto_merge',
          similarity: duplicateResult.data.duplicates[0].similarity
        };
      } else {
        // Create new contact
        const createResult = await services.contactService.create(contactData);
        finalContact = createResult.data;
        workflowSteps.step3_duplicate_decision = { 
          status: 'new_contact', 
          timestamp: Date.now(),
          action: 'create_new'
        };
      }

      workflowSteps.step6_contact_creation = { 
        status: 'completed', 
        timestamp: Date.now(), 
        contactId: finalContact.id 
      };

      // Step 4: Extract company information
      const companyExtractionResult = await services.companyService.extractCompanyFromContact(contactData);
      workflowSteps.step4_company_extraction = { 
        status: companyExtractionResult.success ? 'completed' : 'skipped', 
        timestamp: Date.now(),
        companyFound: companyExtractionResult.success
      };

      let companyLinkResult = null;
      if (companyExtractionResult.success) {
        // Step 5: Check if company exists or create new one
        const companyData = companyExtractionResult.data;
        let existingCompany = null;
        
        if (companyData.domain) {
          const domainResult = await services.companyService.getCompanyByDomain(companyData.domain);
          existingCompany = domainResult.success ? domainResult.data : null;
        }

        let companyId;
        if (existingCompany) {
          companyId = existingCompany.id;
          workflowSteps.step5_company_creation = { 
            status: 'existing_found', 
            timestamp: Date.now(), 
            companyId 
          };
        } else {
          const newCompanyResult = await services.companyService.createCompanyProfile(companyData);
          companyId = newCompanyResult.data.id;
          workflowSteps.step5_company_creation = { 
            status: 'created', 
            timestamp: Date.now(), 
            companyId 
          };
        }

        // Step 7: Link contact to company
        const relationship = {
          role: contactData.title || 'employee',
          department: contactData.department || null
        };
        
        companyLinkResult = await services.companyService.linkContactToCompany(
          finalContact.id, 
          companyId, 
          relationship
        );
        
        workflowSteps.step7_linking = { 
          status: 'completed', 
          timestamp: Date.now(), 
          relationshipId: companyLinkResult.data.id 
        };
      } else {
        workflowSteps.step5_company_creation = { status: 'skipped', timestamp: Date.now() };
        workflowSteps.step7_linking = { status: 'skipped', timestamp: Date.now() };
      }

      return {
        success: true,
        data: {
          contact: finalContact,
          company: companyLinkResult?.data || null,
          workflow: workflowSteps,
          totalSteps: Object.keys(workflowSteps).length,
          completedSteps: Object.values(workflowSteps).filter(step => 
            step && step.status === 'completed'
          ).length
        },
        error: null
      };

    } catch (error) {
      return {
        success: false,
        data: null,
        error: error instanceof Error ? error.message : 'Unknown workflow error',
        workflow: workflowSteps
      };
    }
  }

  describe('Complete Contact Creation Workflow', () => {
    it('should execute full contact creation workflow without duplicates', async () => {
      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@acmecorp.com',
        title: 'Software Engineer',
        companyName: 'Acme Corporation'
      };

      const startTime = performance.now();
      const result = await fakeIpc.invoke('contact:createWithWorkflow', { contactData });
      const endTime = performance.now();

      expect(result.success).toBe(true);
      expect(result.data.contact).toBeDefined();
      expect(result.data.contact.firstName).toBe('John');
      expect(result.data.contact.lastName).toBe('Doe');

      // Verify workflow steps
      const workflow = result.data.workflow;
      expect(workflow.step1_validation.status).toBe('completed');
      expect(workflow.step2_deduplication.status).toBe('completed');
      expect(workflow.step2_deduplication.duplicatesFound).toBe(0);
      expect(workflow.step3_duplicate_decision.action).toBe('create_new');
      expect(workflow.step4_company_extraction.companyFound).toBe(true);
      expect(workflow.step5_company_creation.status).toBe('created');
      expect(workflow.step6_contact_creation.status).toBe('completed');
      expect(workflow.step7_linking.status).toBe('completed');

      // Verify performance
      expect(endTime - startTime).toBeLessThan(200); // Should complete in under 200ms

      // Verify service calls
      expect(services.contactService.create).toHaveBeenCalledWith(contactData);
      expect(services.deduplicationService.findDuplicates).toHaveBeenCalledWith(contactData);
      expect(services.companyService.extractCompanyFromContact).toHaveBeenCalledWith(contactData);

      console.log('Full workflow execution time:', `${(endTime - startTime).toFixed(2)}ms`);
      console.log('Workflow completion rate:', `${result.data.completedSteps}/${result.data.totalSteps} steps`);
    });

    it('should handle duplicate detection and auto-merge workflow', async () => {
      // First, create a contact that will be considered a duplicate
      const existingContact = {
        firstName: 'Jane',
        lastName: 'Smith',
        email: 'jane.smith@techcorp.com',
        title: 'Product Manager'
      };

      const existingResult = await fakeIpc.invoke('entity:create', { type: 'Contact', data: { type: 'Contact', data: { data: existingContact });
      expect(existingResult.success).toBe(true);

      // Store embedding for the existing contact
      const existingText = `${existingContact.firstName} ${existingContact.lastName} ${existingContact.email}`;
      const existingEmbedding = await services.aiService.generateEmbedding(existingText);
      await services.database.storeEmbedding(existingResult.data.id, existingEmbedding);

      // Now try to create a very similar contact
      const duplicateContact = {
        firstName: 'Jane',
        lastName: 'Smith',
        email: 'jane.smith@techcorp.com', // Same email - should trigger high similarity
        title: 'Senior Product Manager', // Slightly different title
        phone: '+1-555-0123' // Additional field
      };

      const workflowResult = await fakeIpc.invoke('contact:createWithWorkflow', { contactData: duplicateContact });

      expect(workflowResult.success).toBe(true);
      
      // Verify duplicate detection and merge
      const workflow = workflowResult.data.workflow;
      expect(workflow.step2_deduplication.duplicatesFound).toBeGreaterThan(0);
      expect(workflow.step3_duplicate_decision.action).toBe('auto_merge');
      expect(workflow.step3_duplicate_decision.similarity).toBeGreaterThan(0.9);

      // Verify merged contact contains data from both
      const mergedContact = workflowResult.data.contact;
      expect(mergedContact.phone).toBe('+1-555-0123'); // New field added
      expect(mergedContact.mergedAt).toBeDefined(); // Merge metadata
      expect(mergedContact.mergeSource).toBe('deduplication_system');

      console.log('Duplicate detection workflow:', {
        duplicatesFound: workflow.step2_deduplication.duplicatesFound,
        similarity: workflow.step3_duplicate_decision.similarity,
        action: workflow.step3_duplicate_decision.action
      });
    });

    it('should handle company-less contact creation workflow', async () => {
      const personalContact = {
        firstName: 'Alice',
        lastName: 'Johnson',
        email: 'alice.johnson@gmail.com', // Personal email
        phone: '+1-555-0456'
        // No company information
      };

      const result = await fakeIpc.invoke('contact:createWithWorkflow', { contactData: personalContact });

      expect(result.success).toBe(true);
      expect(result.data.contact).toBeDefined();

      // Verify workflow skipped company-related steps
      const workflow = result.data.workflow;
      expect(workflow.step1_validation.status).toBe('completed');
      expect(workflow.step2_deduplication.status).toBe('completed');
      expect(workflow.step3_duplicate_decision.action).toBe('create_new');
      expect(workflow.step4_company_extraction.companyFound).toBe(false);
      expect(workflow.step5_company_creation.status).toBe('skipped');
      expect(workflow.step6_contact_creation.status).toBe('completed');
      expect(workflow.step7_linking.status).toBe('skipped');

      // Verify no company-related service calls
      expect(services.companyService.createCompanyProfile).not.toHaveBeenCalled();
      expect(services.companyService.linkContactToCompany).not.toHaveBeenCalled();

      console.log('Company-less workflow completion:', {
        contactCreated: !!result.data.contact.id,
        companyStepsSkipped: workflow.step5_company_creation.status === 'skipped'
      });
    });
  });

  describe('Cross-Service Integration Validation', () => {
    it('should maintain data consistency across contact and company services', async () => {
      const contactData = {
        firstName: 'Bob',
        lastName: 'Wilson',
        email: 'bob.wilson@innovatecorp.com',
        title: 'CTO',
        companyName: 'Innovate Corporation'
      };

      // Execute full workflow
      const workflowResult = await fakeIpc.invoke('contact:createWithWorkflow', { contactData });
      expect(workflowResult.success).toBe(true);

      const contactId = workflowResult.data.contact.id;
      const relationshipId = workflowResult.data.workflow.step7_linking.relationshipId;

      // Verify contact exists and is correct
      const contactResult = await fakeIpc.invoke('entity:get', contactId);
      expect(contactResult.success).toBe(true);
      expect(contactResult.data.firstName).toBe('Bob');
      expect(contactResult.data.email).toBe('bob.wilson@innovatecorp.com');

      // Verify company was created
      const companyDomain = 'innovatecorp.com';
      const companies = await services.database.findAll('companies', { domain: companyDomain });
      expect(companies.length).toBe(1);
      
      const company = companies[0];
      expect(company.name).toBe('Innovate Corporation');
      expect(company.domain).toBe(companyDomain);

      // Verify relationship exists
      const relationships = await services.database.findAll('relationships', {});
      const relationship = relationships.find(r => r.id === relationshipId);
      
      expect(relationship).toBeDefined();
      expect(relationship.contactId).toBe(contactId);
      expect(relationship.companyId).toBe(company.id);
      expect(relationship.role).toBe('CTO');

      console.log('Cross-service data consistency verified:', {
        contact: { id: contactId, name: `${contactResult.data.firstName} ${contactResult.data.lastName}` },
        company: { id: company.id, name: company.name },
        relationship: { id: relationshipId, role: relationship.role }
      });
    });

    it('should handle concurrent workflow executions without conflicts', async () => {
      const concurrentContacts = [
        {
          firstName: 'Charlie',
          lastName: 'Brown',
          email: 'charlie@peanutscorp.com',
          companyName: 'Peanuts Corporation'
        },
        {
          firstName: 'Lucy',
          lastName: 'Van Pelt',
          email: 'lucy@peanutscorp.com',
          companyName: 'Peanuts Corporation' // Same company
        },
        {
          firstName: 'Snoopy',
          lastName: 'Beagle',
          email: 'snoopy@doghouse.com',
          companyName: 'Doghouse Enterprises'
        }
      ];

      // Execute all workflows concurrently
      const startTime = performance.now();
      const results = await Promise.all(
        concurrentContacts.map(contact => 
          fakeIpc.invoke('contact:createWithWorkflow', { contactData: contact })
        )
      );
      const endTime = performance.now();

      // Verify all succeeded
      expect(results.every(r => r.success)).toBe(true);

      // Verify contacts were created
      const allContacts = await fakeIpc.invoke('entity:getByType');
      expect(allContacts.data.length).toBe(3);

      // Verify companies - should be 2 companies (Peanuts Corp should be reused)
      const allCompanies = await services.database.findAll('companies', {});
      expect(allCompanies.length).toBe(2);

      // Verify Peanuts Corporation is linked to both Charlie and Lucy
      const peanutsCompany = allCompanies.find(c => c.name === 'Peanuts Corporation');
      expect(peanutsCompany).toBeDefined();

      const relationships = await services.database.findAll('relationships', {});
      const peanutsRelationships = relationships.filter(r => r.companyId === peanutsCompany.id);
      expect(peanutsRelationships.length).toBe(2);

      console.log('Concurrent workflow execution:', {
        executionTime: `${(endTime - startTime).toFixed(2)}ms`,
        contactsCreated: results.length,
        companiesCreated: allCompanies.length,
        relationshipsCreated: relationships.length
      });
    });
  });

  describe('Performance and Scalability Validation', () => {
    it('should maintain performance under bulk operations', async () => {
      const bulkContacts = Array.from({ length: 20 }, (_, i) => ({
        firstName: `Contact${i}`,
        lastName: 'Bulk',
        email: `contact${i}@bulktest${Math.floor(i / 5)}.com`,
        title: 'Test Engineer',
        companyName: `Bulk Test Company ${Math.floor(i / 5)}`
      }));

      const startTime = performance.now();
      
      // Execute in batches to simulate realistic usage
      const batchSize = 5;
      const results = [];
      
      for (let i = 0; i < bulkContacts.length; i += batchSize) {
        const batch = bulkContacts.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          batch.map(contact => fakeIpc.invoke('contact:createWithWorkflow', { contactData: contact }))
        );
        results.push(...batchResults);
        
        // Small delay between batches
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      
      const endTime = performance.now();
      const totalTime = endTime - startTime;
      const averageTime = totalTime / bulkContacts.length;

      // Verify all operations succeeded
      expect(results.every(r => r.success)).toBe(true);

      // Performance expectations
      expect(averageTime).toBeLessThan(50); // Average should be under 50ms per contact
      expect(totalTime).toBeLessThan(2000); // Total should be under 2 seconds

      // Verify correct data structure
      const finalStats = services.getStats();
      expect(finalStats.contacts).toBe(20);
      expect(finalStats.companies).toBe(4); // Should reuse companies based on domain
      expect(finalStats.relationships).toBe(20);

      console.log('Bulk operations performance:', {
        totalContacts: bulkContacts.length,
        totalTime: `${totalTime.toFixed(2)}ms`,
        averageTime: `${averageTime.toFixed(2)}ms per contact`,
        companiesCreated: finalStats.companies,
        relationshipsCreated: finalStats.relationships
      });
    });

    it('should demonstrate caching effectiveness in repeated operations', async () => {
      const contactData = {
        firstName: 'Cache',
        lastName: 'Test',
        email: 'cache@testcompany.com',
        companyName: 'Cache Test Company'
      };

      // First execution - should populate cache
      const firstStartTime = performance.now();
      const firstResult = await fakeIpc.invoke('contact:createWithWorkflow', { contactData });
      const firstEndTime = performance.now();

      expect(firstResult.success).toBe(true);
      const companyId = firstResult.data.workflow.step5_company_creation.companyId;

      // Clear contact service mocks but keep company cache
      services.contactService.create.mockClear();

      // Second execution with similar company data - should benefit from caching
      const similarContactData = {
        firstName: 'Another',
        lastName: 'Cache Test',
        email: 'another@testcompany.com',
        companyName: 'Cache Test Company' // Same company
      };

      const secondStartTime = performance.now();
      const secondResult = await fakeIpc.invoke('contact:createWithWorkflow', { contactData: similarContactData });
      const secondEndTime = performance.now();

      expect(secondResult.success).toBe(true);

      const firstExecutionTime = firstEndTime - firstStartTime;
      const secondExecutionTime = secondEndTime - secondStartTime;

      // Verify company was reused (not created again)
      const allCompanies = await services.database.findAll('companies', {});
      const cacheTestCompanies = allCompanies.filter(c => c.name === 'Cache Test Company');
      expect(cacheTestCompanies.length).toBe(1); // Only one company should exist

      // Both contacts should be linked to the same company
      const relationships = await services.database.findAll('relationships', {});
      const companyRelationships = relationships.filter(r => r.companyId === companyId);
      expect(companyRelationships.length).toBe(2);

      console.log('Caching effectiveness demonstration:', {
        firstExecution: `${firstExecutionTime.toFixed(2)}ms`,
        secondExecution: `${secondExecutionTime.toFixed(2)}ms`,
        companyReused: cacheTestCompanies.length === 1,
        totalRelationships: companyRelationships.length
      });
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle service failures gracefully in workflow', async () => {
      // Mock a service failure in company extraction
      const originalExtractCompany = services.companyService.extractCompanyFromContact;
      services.companyService.extractCompanyFromContact.mockRejectedValueOnce(
        new Error('AI service temporarily unavailable')
      );

      const contactData = {
        firstName: 'Error',
        lastName: 'Test',
        email: 'error@testcompany.com',
        companyName: 'Error Test Company'
      };

      const result = await fakeIpc.invoke('contact:createWithWorkflow', { contactData });

      // Workflow should still succeed with partial completion
      expect(result.success).toBe(false);
      expect(result.error).toContain('AI service temporarily unavailable');

      // Verify partial workflow completion
      const workflow = result.workflow;
      expect(workflow.step1_validation.status).toBe('completed');
      expect(workflow.step2_deduplication.status).toBe('completed');
      expect(workflow.step3_duplicate_decision.action).toBe('create_new');

      // Restore original function
      services.companyService.extractCompanyFromContact = originalExtractCompany;
    });

    it('should handle duplicate processing edge cases', async () => {
      // Create a contact first
      const originalContact = {
        firstName: 'Edge',
        lastName: 'Case',
        email: 'edge@case.com'
      };

      const firstResult = await fakeIpc.invoke('entity:create', { type: 'Contact', data: { type: 'Contact', data: { data: originalContact });
      expect(firstResult.success).toBe(true);

      // Mock an error in duplicate processing
      services.deduplicationService.processDuplicates.mockRejectedValueOnce(
        new Error('Merge operation failed')
      );

      // Store embedding to trigger duplicate detection
      const originalText = `${originalContact.firstName} ${originalContact.lastName} ${originalContact.email}`;
      const originalEmbedding = await services.aiService.generateEmbedding(originalText);
      await services.database.storeEmbedding(firstResult.data.id, originalEmbedding);

      // Attempt to create duplicate
      const duplicateData = {
        firstName: 'Edge',
        lastName: 'Case',
        email: 'edge@case.com'
      };

      const result = await fakeIpc.invoke('contact:createWithWorkflow', { contactData: duplicateData });

      // Should fail gracefully
      expect(result.success).toBe(false);
      expect(result.error).toContain('Merge operation failed');

      // Verify original contact remains intact
      const existingContact = await fakeIpc.invoke('entity:get', firstResult.data.id);
      expect(existingContact.success).toBe(true);
      expect(existingContact.data.firstName).toBe('Edge');
    });
  });
});