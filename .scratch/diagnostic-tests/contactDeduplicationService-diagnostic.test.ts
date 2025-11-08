/**
 * Diagnostic test for ContactDeduplicationService initialization issues
 * This test isolates the DI container initialization problem to identify root cause
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { logger } from '../../../src/utils/logger';
import {
  DIContainer,
  ServiceLifecycle,
} from '../../../src/services/di/DIContainer';
import ServiceRegistry from '../../../src/services/di/ServiceRegistry';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { ContactService } from '../../../src/services/ContactService';
import DatabaseService from '../../../src/services/database';

// Mock the logger to capture debug logs
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock DatabaseService
vi.mock('../../../src/services/database', () => ({
  default: {
    getInstance: vi.fn().mockResolvedValue({
      initialize: vi.fn().mockResolvedValue(undefined),
      getConnection: vi.fn().mockReturnValue({}),
    }),
  },
}));

// Mock ContactService
vi.mock('../../../src/services/ContactService', () => ({
  ContactService: vi.fn().mockImplementation(() => ({
    getAll: vi.fn().mockResolvedValue({
      success: true,
      data: [
        {
          id: 1,
          first_name: 'Roger',
          last_name: 'Federer',
          email: 'roger@federer.com',
          phone: '+1234567890',
          company: 'Tennis Pro',
        },
      ],
    }),
  })),
}));

describe('ContactDeduplicationService DI Diagnostic', () => {
  let container: DIContainer;
  let registry: ServiceRegistry;

  beforeEach(() => {
    vi.clearAllMocks();
    container = new DIContainer();
    registry = new ServiceRegistry(container);
  });

  it('should register ContactDeduplicationService directly in container', async () => {
    console.log('=== STEP 1: Direct DI Container Registration ===');

    // Register mock ContactService
    container.register('contactService', () => {
      console.log('Creating mock ContactService');
      return new EntityService({} as any);
    });

    // Register ContactDeduplicationService directly
    container.register(
      'contactDeduplicationService',
      (contactService) => {
        console.log(
          '🚀 DIRECT FACTORY: ContactDeduplicationService factory called'
        );
        console.log(
          '🚀 DIRECT FACTORY: ContactService received:',
          !!contactService
        );

        const service = new ContactDeduplicationService(contactService);
        console.log('🚀 DIRECT FACTORY: Service created successfully');
        return service;
      },
      {
        dependencies: ['contactService'],
        lifecycle: ServiceLifecycle.SINGLETON,
      }
    );

    // Try to resolve the service
    console.log('=== Attempting to resolve contactDeduplicationService ===');
    const service = await container.resolve('contactDeduplicationService');

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ContactDeduplicationService);
    console.log('✅ Direct DI container registration WORKS');
  });

  it('should test ContactDeduplicationService with ServiceRegistry', async () => {
    console.log('\n=== STEP 2: ServiceRegistry Registration ===');

    // Register a minimal set of services via ServiceRegistry
    registry.register({
      id: 'mockDb',
      factory: async () => {
        console.log('Creating mock database');
        return {
          initialize: () => Promise.resolve(),
          getConnection: () => ({}),
        };
      },
      description: 'Mock database for testing',
    });

    registry.register({
      id: 'mockContactService',
      factory: (db) => {
        console.log('Creating mock ContactService with db:', !!db);
        return new EntityService(db);
      },
      dependencies: ['mockDb'],
      description: 'Mock contact service for testing',
    });

    // Register ContactDeduplicationService exactly as in ServiceRegistry
    registry.register({
      id: 'contactDeduplicationService',
      factory: async (container) => {
        console.log(
          '🚀 REGISTRY FACTORY: ContactDeduplicationService factory called'
        );
        console.log(
          '🚀 REGISTRY FACTORY: Container received:',
          typeof container,
          !!container
        );

        // Get contactService
        const contactService = await container.get('mockContactService');
        console.log(
          '🚀 REGISTRY FACTORY: ContactService retrieved:',
          !!contactService
        );

        const service = new ContactDeduplicationService(contactService);
        console.log('🚀 REGISTRY FACTORY: Service created successfully');

        // Initialize
        await service.initialize();
        console.log('🚀 REGISTRY FACTORY: Service initialized successfully');

        return service;
      },
      dependencies: ['mockContactService'],
      optional: false,
      description: 'Contact deduplication service test',
    });

    // Try to resolve through registry
    console.log('=== Attempting to resolve via ServiceRegistry ===');
    const registryContainer = registry.getContainer();
    const service = await registryContainer.resolve(
      'contactDeduplicationService'
    );

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ContactDeduplicationService);
    console.log('✅ ServiceRegistry registration WORKS');
  });

  it('should test Roger Fedrer -> Roger Federer fuzzy matching', async () => {
    console.log('\n=== STEP 3: Fuzzy Matching Test ===');

    // Create a working ContactDeduplicationService directly
    const mockContactService = new EntityService({} as any);
    const service = new ContactDeduplicationService(mockContactService);
    await service.initialize();

    // Test the specific case
    const contactData = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Typo: missing 'e'
      emails: [{ value: 'roger.fedrer@test.com', type: 'work' as const }],
      phones: [{ value: '+1234567890', type: 'work' as const }],
      address: '',
      company: '',
      notes: '',
    };

    console.log('Testing Roger Fedrer vs Roger Federer similarity...');
    const result = await service.checkForDuplicates(contactData);

    console.log('Duplicate check result:', {
      hasDuplicates: result.hasDuplicates,
      confidence: result.confidence,
      duplicatesFound: result.possibleDuplicates.length,
      reasoning: result.reasoning,
    });

    // Should find "Roger Federer" as a duplicate with high confidence
    expect(result.hasDuplicates).toBe(true);
    expect(result.confidence).toBeGreaterThan(90); // High confidence for name similarity
    expect(result.possibleDuplicates).toHaveLength(1);
    expect(result.possibleDuplicates[0].name).toContain('Roger Federer');

    console.log(
      '✅ Fuzzy matching correctly identifies Roger Fedrer as duplicate of Roger Federer'
    );
    console.log(`✅ Confidence level: ${result.confidence}% (target: >90%)`);
  });

  it('should diagnose the specific DI container error pattern', async () => {
    console.log('\n=== STEP 4: DI Container Error Pattern Diagnosis ===');

    // Try to reproduce the exact factory pattern from ServiceRegistry
    container.register(
      'testContactService',
      () => new EntityService({} as any)
    );

    const problematicFactory = async (container: DIContainer) => {
      console.log(
        '🚀 PROBLEMATIC FACTORY ENTRY: Called with container:',
        typeof container
      );

      // This is the pattern that might be causing issues
      let contactService;
      let retries = 0;
      const maxRetries = 5;

      while (!contactService && retries < maxRetries) {
        try {
          contactService = await container.resolve('testContactService');
          if (contactService) break;
        } catch (error) {
          console.log(
            `Waiting for contactService (attempt ${retries + 1}/${maxRetries})`,
            error
          );
        }

        if (!contactService) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          retries++;
        }
      }

      if (!contactService) {
        throw new Error(
          'ContactService is required but was not available after retries'
        );
      }

      console.log(
        '🚀 PROBLEMATIC FACTORY: Creating service with contactService'
      );
      const service = new ContactDeduplicationService(contactService);

      console.log('🚀 PROBLEMATIC FACTORY: About to initialize');
      await service.initialize();
      console.log('🚀 PROBLEMATIC FACTORY: Initialization completed');

      return service;
    };

    container.register('problematicDeduplicationService', problematicFactory, {
      dependencies: ['testContactService'],
    });

    console.log('=== Testing problematic factory pattern ===');
    try {
      const service = await container.resolve(
        'problematicDeduplicationService'
      );
      expect(service).toBeDefined();
      console.log('✅ Problematic factory pattern actually WORKS');
    } catch (error) {
      console.error('❌ Problematic factory pattern FAILED:', error);
      throw error;
    }
  });
});
