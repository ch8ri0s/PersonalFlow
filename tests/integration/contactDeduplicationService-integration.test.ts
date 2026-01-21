/**
 * Integration test for ContactDeduplicationService with ServiceRegistry
 * Tests the actual fix for the DI container initialization
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { logger } from '../../src/utils/logger';
import { DIContainer } from '../../src/services/di/DIContainer';
import ServiceRegistry from '../../src/services/di/ServiceRegistry';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';

// Mock the logger
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }
}));

// Mock dependencies
vi.mock('../../src/services/database', () => ({
  default: {
    getInstance: vi.fn().mockResolvedValue({
      initialize: vi.fn().mockResolvedValue(undefined),
      getConnection: vi.fn().mockReturnValue({}),
    })
  }
}));

vi.mock('../../src/services/SecureStorageService', () => ({
  SecureStorageService: {
    getInstance: vi.fn().mockReturnValue({})
  }
}));

vi.mock('../../src/services/SettingsService', () => ({
  default: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../src/services/UserService', () => ({
  default: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../src/services/ContactService', () => ({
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
          company: 'Tennis Pro'
        }
      ]
    })
  }))
}));

vi.mock('../../src/services/EnhancedContactService', () => ({
  EnhancedContactService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../src/services/company/CompanyService', () => ({
  CompanyService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../src/services/KnowledgeGraphService', () => ({
  default: vi.fn().mockImplementation(() => ({}))
}));

describe('ContactDeduplicationService Integration', () => {
  let container: DIContainer;
  let registry: ServiceRegistry;

  beforeEach(() => {
    vi.clearAllMocks();
    container = new DIContainer();
    registry = new ServiceRegistry(container);
  });

  afterEach(async () => {
    try {
      await container.shutdown();
    } catch (error) {
      // Ignore shutdown errors in tests
    }
  });

  it('should initialize ContactDeduplicationService via ServiceRegistry', async () => {
    console.log('=== Integration Test: Full ServiceRegistry Initialization ===');

    // Register core services first
    await registry.registerAllServices();

    console.log('=== All services registered, attempting to resolve contactDeduplicationService ===');

    // Try to resolve the service
    const service = await container.resolve('contactDeduplicationService');

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ContactDeduplicationService);

    console.log('✅ ContactDeduplicationService successfully resolved via ServiceRegistry');

    // Test initialization
    await service.initialize();
    console.log('✅ ContactDeduplicationService successfully initialized');

    // Test the fuzzy matching functionality
    const contactData = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Typo: missing 'e'
      emails: [{ value: 'roger.fedrer@test.com', type: 'work' as const }],
      phones: [{ value: '+1234567890', type: 'work' as const }],
      address: '',
      company: '',
      notes: ''
    };

    console.log('=== Testing Roger Fedrer -> Roger Federer deduplication ===');
    const result = await service.checkForDuplicates(contactData);

    console.log('Deduplication result:', {
      hasDuplicates: result.hasDuplicates,
      confidence: result.confidence,
      duplicatesFound: result.possibleDuplicates.length,
      reasoning: result.reasoning
    });

    // Verify the deduplication works
    expect(result.hasDuplicates).toBe(true);
    expect(result.confidence).toBeGreaterThan(90);
    expect(result.possibleDuplicates).toHaveLength(1);
    expect(result.possibleDuplicates[0].name).toContain('Roger Federer');

    console.log('✅ Fuzzy matching correctly identifies Roger Fedrer as duplicate of Roger Federer');
    console.log(`✅ Confidence level: ${result.confidence}% (target: >90%)`);
  });

  it('should handle multiple duplicate contacts', async () => {
    console.log('\n=== Integration Test: Multiple Duplicates ===');

    // Mock ContactService with multiple similar contacts
    const mockContactService = {
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: 1,
            first_name: 'Roger',
            last_name: 'Federer',
            email: 'roger@federer.com',
            phone: '+1234567890',
            company: 'Tennis Pro'
          },
          {
            id: 2,
            first_name: 'Roger',
            last_name: 'Federrer', // Different typo
            email: 'roger@tennis.com',
            phone: '+1234567891',
            company: 'Tennis Academy'
          },
          {
            id: 3,
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@doe.com',
            phone: '+9876543210',
            company: 'Different Company'
          }
        ]
      })
    };

    const service = new ContactDeduplicationService(mockContactService as any);
    await service.initialize();

    const contactData = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Should match both Roger entries
      emails: [{ value: 'roger.new@test.com', type: 'work' as const }],
      phones: [{ value: '+1111111111', type: 'work' as const }],
      address: '',
      company: '',
      notes: ''
    };

    const result = await service.checkForDuplicates(contactData);

    console.log('Multiple duplicates result:', {
      hasDuplicates: result.hasDuplicates,
      confidence: result.confidence,
      duplicatesFound: result.possibleDuplicates.length,
      duplicates: result.possibleDuplicates.map(d => ({ name: d.name, confidence: d.confidence }))
    });

    // Should find both Roger entries as duplicates
    expect(result.hasDuplicates).toBe(true);
    expect(result.possibleDuplicates.length).toBeGreaterThanOrEqual(2);

    // Check that duplicates are sorted by confidence (highest first)
    for (let i = 1; i < result.possibleDuplicates.length; i++) {
      expect(result.possibleDuplicates[i-1].confidence).toBeGreaterThanOrEqual(
        result.possibleDuplicates[i].confidence
      );
    }

    console.log('✅ Multiple duplicates correctly identified and sorted by confidence');
  });
});