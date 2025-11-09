/**
 * Comprehensive diagnostic tests for contact deduplication system
 * Tests each layer in isolation to identify where the bug occurs
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { DatabaseService } from '../../src/services/core/DatabaseService';
import { EntityService } from '../services/kg/EntityServiceFacade';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { ContactVectorDeduplicationService } from '../../src/services/contact/ContactVectorDeduplicationService';
import { StreamlinedContactWorkflow } from '../../src/services/contact/StreamlinedContactWorkflow';
import { EmbeddingService } from '../../src/services/ai/EmbeddingService';
import { CompanyService } from '../../src/services/company/CompanyService';
import { DIContainer } from '../../src/services/core/DIContainer';

const TEST_DB_PATH = path.join(__dirname, 'test-dedup-diagnosis.db');

// Test contact data matching the production scenario
const ROGER_FEDERER_EXISTING = {
  id: 1,
  firstName: 'Roger',
  lastName: 'Federer',
  email: 'roger.federer@tennis.com',
  phone: '+41791234567',
  title: 'Professional Tennis Player',
  companyName: 'ATP Tour',
  notes: 'Tennis legend with 20 Grand Slam titles',
  tags: ['tennis', 'athlete', 'switzerland'],
  createdAt: '2024-01-15T10:30:00.000Z',
  updatedAt: '2024-01-15T10:30:00.000Z',
};

const ROGER_FEDRER_NEW = {
  firstName: 'Roger',
  lastName: 'Fedrer', // Intentional typo
  email: 'roger.fedrer@tennis.org', // Different domain
  phone: '+41791234568', // Different last digit
  title: 'Tennis Professional',
  companyName: 'ATP',
  notes: 'Swiss tennis champion',
  tags: ['sports', 'professional'],
};

describe('Deduplication Bug Investigation - Layer by Layer', () => {
  let database: Database.Database;
  let databaseService: DatabaseService;
  let contactService: ContactService;
  let deduplicationService: ContactDeduplicationService;
  let vectorDeduplicationService: ContactVectorDeduplicationService;
  let embeddingService: EmbeddingService;
  let companyService: CompanyService;
  let streamlinedWorkflow: StreamlinedContactWorkflow;
  let container: DIContainer;

  beforeEach(async () => {
    // Clean up any existing test database
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }

    // Initialize services with dependency injection
    container = new DIContainer();

    // Register core services
    database = new Database(TEST_DB_PATH);
    databaseService = new DatabaseService(database);
    await container.register('DatabaseService', databaseService);

    contactService = new EntityService(databaseService);
    await container.register('ContactService', contactService);

    companyService = new CompanyService(databaseService);
    await container.register('CompanyService', companyService);

    // Register AI services (with mocked embedding service for isolation)
    embeddingService = {
      generateEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
      isAvailable: vi.fn().mockReturnValue(true),
      calculateSimilarity: vi.fn().mockReturnValue(0.95),
    } as any;
    await container.register('EmbeddingService', embeddingService);

    // Initialize deduplication services
    deduplicationService = new ContactDeduplicationService(contactService);
    await container.register(
      'ContactDeduplicationService',
      deduplicationService
    );

    vectorDeduplicationService = new ContactVectorDeduplicationService(
      contactService,
      embeddingService
    );
    await container.register(
      'ContactVectorDeduplicationService',
      vectorDeduplicationService
    );

    // Initialize streamlined workflow
    streamlinedWorkflow = new StreamlinedContactWorkflow(
      contactService,
      companyService,
      deduplicationService,
      vectorDeduplicationService
    );

    // Run migrations to set up database schema
    await databaseService.runMigrations();

    // Insert the existing Roger Federer contact
    await contactService.create(ROGER_FEDERER_EXISTING);
  });

  describe('Layer 1: Database State Verification', () => {
    it('should have Roger Federer in the database', async () => {
      console.log('\n=== LAYER 1: DATABASE STATE ===');

      const allContacts = await contactService.getAll();
      console.log('All contacts in database:', allContacts.data);

      expect(allContacts.success).toBe(true);
      expect(allContacts.data).toHaveLength(1);
      expect(allContacts.data[0].firstName).toBe('Roger');
      expect(allContacts.data[0].lastName).toBe('Federer');

      console.log('✅ Database state verified - Roger Federer exists');
    });
  });

  describe('Layer 2: Direct Deduplication Service Testing', () => {
    it('should detect fuzzy match between Roger Federer and Roger Fedrer', async () => {
      console.log('\n=== LAYER 2: DIRECT DEDUPLICATION SERVICE ===');

      const result =
        await deduplicationService.findDuplicates(ROGER_FEDRER_NEW);

      console.log('Deduplication service input:', ROGER_FEDRER_NEW);
      console.log('Deduplication service result:', result);

      expect(result.success).toBe(true);
      expect(result.data.duplicates).toHaveLength(1);
      expect(result.data.duplicates[0].contact.firstName).toBe('Roger');
      expect(result.data.duplicates[0].contact.lastName).toBe('Federer');
      expect(result.data.duplicates[0].confidence).toBeGreaterThan(0.8);

      console.log('✅ Direct deduplication service working correctly');
    });

    it('should detect vector similarity when available', async () => {
      console.log('\n=== LAYER 2b: VECTOR DEDUPLICATION SERVICE ===');

      const result =
        await vectorDeduplicationService.findDuplicates(ROGER_FEDRER_NEW);

      console.log('Vector deduplication input:', ROGER_FEDRER_NEW);
      console.log('Vector deduplication result:', result);

      expect(result.success).toBe(true);
      expect(result.data.duplicates).toHaveLength(1);
      expect(result.data.duplicates[0].confidence).toBeGreaterThan(0.9);

      console.log('✅ Vector deduplication service working correctly');
    });
  });

  describe('Layer 3: Streamlined Workflow Integration', () => {
    it('should detect duplicates during workflow execution', async () => {
      console.log('\n=== LAYER 3: STREAMLINED WORKFLOW ===');

      const result =
        await streamlinedWorkflow.processContactCreation(ROGER_FEDRER_NEW);

      console.log('Workflow input:', ROGER_FEDRER_NEW);
      console.log('Workflow result:', result);

      expect(result.success).toBe(true);
      expect(result.data.step).toBe('deduplication_check');
      expect(result.data.duplicatesFound).toBe(true);
      expect(result.data.duplicates).toHaveLength(1);

      console.log('✅ Streamlined workflow detecting duplicates correctly');
    });

    it('should handle missing services gracefully', async () => {
      console.log('\n=== LAYER 3b: WORKFLOW WITH MISSING SERVICES ===');

      // Test with undefined vector service
      const workflowWithoutVector = new StreamlinedContactWorkflow(
        contactService,
        companyService,
        deduplicationService,
        undefined
      );

      const result =
        await workflowWithoutVector.processContactCreation(ROGER_FEDRER_NEW);

      console.log('Workflow without vector service result:', result);

      expect(result.success).toBe(true);
      expect(result.data.duplicatesFound).toBe(true); // Should still work with fuzzy matching

      console.log('✅ Workflow graceful degradation working');
    });
  });

  describe('Layer 4: Service Dependency Validation', () => {
    it('should verify all required services are properly injected', async () => {
      console.log('\n=== LAYER 4: SERVICE DEPENDENCY VALIDATION ===');

      // Check if services are properly available
      const contactServiceAvailable = await container.get('ContactService');
      const dedupServiceAvailable = await container.get(
        'ContactDeduplicationService'
      );
      const vectorServiceAvailable = await container.get(
        'ContactVectorDeduplicationService'
      );

      console.log('Service availability:');
      console.log('- ContactService:', !!contactServiceAvailable);
      console.log('- ContactDeduplicationService:', !!dedupServiceAvailable);
      console.log(
        '- ContactVectorDeduplicationService:',
        !!vectorServiceAvailable
      );

      expect(contactServiceAvailable).toBeDefined();
      expect(dedupServiceAvailable).toBeDefined();
      expect(vectorServiceAvailable).toBeDefined();

      console.log('✅ All services properly registered in container');
    });
  });

  describe('Layer 5: Configuration and Threshold Testing', () => {
    it('should verify deduplication thresholds are correctly configured', async () => {
      console.log('\n=== LAYER 5: CONFIGURATION TESTING ===');

      // Test with different confidence thresholds
      const highThresholdResult = await deduplicationService.findDuplicates(
        ROGER_FEDRER_NEW,
        { confidenceThreshold: 0.99 }
      );

      const lowThresholdResult = await deduplicationService.findDuplicates(
        ROGER_FEDRER_NEW,
        { confidenceThreshold: 0.5 }
      );

      console.log(
        'High threshold (0.99) result:',
        highThresholdResult.data?.duplicates?.length || 0,
        'duplicates'
      );
      console.log(
        'Low threshold (0.5) result:',
        lowThresholdResult.data?.duplicates?.length || 0,
        'duplicates'
      );

      expect(lowThresholdResult.data.duplicates).toHaveLength(1);

      console.log('✅ Threshold configuration working correctly');
    });
  });

  afterEach(() => {
    if (database) {
      database.close();
    }
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });
});
