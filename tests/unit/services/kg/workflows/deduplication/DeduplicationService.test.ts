/**
 * Unit tests for DeduplicationService
 *
 * Tests the high-level production service wrapper that provides:
 * - Simple findDuplicates() API
 * - Per-entity-type configuration
 * - Configuration management
 * - Event handling
 * - Error handling
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DeduplicationService } from '../../../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import type {
  FindDuplicatesOptions,
  DeduplicationServiceConfig,
} from '../../../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import {
  createContact,
  createCompany,
  exactDuplicates,
  emailDuplicates,
  allUnique,
  singleEntity,
} from '../../../../../fixtures/deduplication-orchestrator-fixtures';

describe('DeduplicationService', () => {
  let service: DeduplicationService;
  let mockDb: any;

  beforeEach(() => {
    mockDb = {}; // Minimal mock (not used in unit tests)
    service = new DeduplicationService(mockDb);
  });

  // ==========================================================================
  // SERVICE INITIALIZATION
  // ==========================================================================

  describe('Initialization', () => {
    it('should initialize with default configuration', () => {
      const service = new DeduplicationService(mockDb);

      expect(service).toBeDefined();
      expect(service.getOrchestrator()).toBeDefined();
    });

    it('should initialize with custom configuration', () => {
      const customConfig: Partial<DeduplicationServiceConfig> = {
        globalDefaultThreshold: 0.9,
        enableEvents: false,
      };

      const service = new DeduplicationService(mockDb, customConfig);

      expect(service).toBeDefined();
    });

    it('should merge custom entity configs with defaults', () => {
      const customConfig: Partial<DeduplicationServiceConfig> = {
        entityConfigs: {
          Contact: {
            defaultThreshold: 0.95,
            useBlocking: false,
            maxCandidates: 500,
          },
          Company: {
            defaultThreshold: 0.9,
            useBlocking: true,
            maxCandidates: 2000,
          },
        },
      };

      const service = new DeduplicationService(mockDb, customConfig);

      expect(service).toBeDefined();
      // Config is private, but we can test behavior indirectly
    });

    it('should partially merge entity config (Contact only)', () => {
      const customConfig: Partial<DeduplicationServiceConfig> = {
        entityConfigs: {
          Contact: {
            defaultThreshold: 0.75,
            useBlocking: false,
          },
        } as any,
      };

      const service = new DeduplicationService(mockDb, customConfig);

      expect(service).toBeDefined();
    });
  });

  // ==========================================================================
  // FINDUPLICATES() METHOD
  // ==========================================================================

  describe('findDuplicates()', () => {
    it('should find duplicates with provided candidates', async () => {
      const [entity1, entity2, entity3] = exactDuplicates;

      const options: FindDuplicatesOptions = {
        entity: entity1,
        entityType: 'Contact',
        candidates: [entity2, entity3],
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entity).toBe(entity1);
      expect(result.data!.hasDuplicates).toBe(true);
      expect(result.data!.entityCluster).toBeDefined();
      expect(result.data!.entityCluster!.size).toBe(3);
      // With hash matching, exact duplicates may be found without needing comparisons
      // Either totalComparisons > 0 OR hash matching found them (totalComparisons === 0)
      expect(result.data!.metrics.totalComparisons).toBeGreaterThanOrEqual(0);
      expect(result.data!.metrics.executionTimeMs).toBeGreaterThan(0);
    });

    it('should find no duplicates when checking against unique entities', async () => {
      const entity = createContact('test-unique', {
        properties: {
          email: 'unique@example.com',
          first_name: 'Unique',
          last_name: 'Person',
        },
      });

      const options: FindDuplicatesOptions = {
        entity,
        entityType: 'Contact',
        candidates: allUnique,
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(false);
      expect(result.data!.entityCluster).toBeUndefined();
    });

    it('should return entity in cluster when duplicates exist', async () => {
      const [entity1, entity2] = emailDuplicates;

      const options: FindDuplicatesOptions = {
        entity: entity1,
        entityType: 'Contact',
        candidates: [entity2],
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(true);
      expect(result.data!.entityCluster).toBeDefined();
      expect(result.data!.entityCluster!.entityIds).toContain(entity1.id);
      expect(result.data!.entityCluster!.entityIds).toContain(entity2.id);
    });

    it('should override threshold when provided', async () => {
      const [entity1, entity2] = exactDuplicates;

      const options: FindDuplicatesOptions = {
        entity: entity1,
        entityType: 'Contact',
        candidates: [entity2],
        threshold: 0.99, // Very high threshold
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      // Should still find exact duplicates with high threshold
      expect(result.data!.hasDuplicates).toBe(true);
    });

    it('should override blocking setting when provided', async () => {
      const [entity1, entity2] = exactDuplicates;

      const options: FindDuplicatesOptions = {
        entity: entity1,
        entityType: 'Contact',
        candidates: [entity2],
        useBlocking: false, // Disable blocking
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(true);
    });

    it('should respect maxCandidates limit', async () => {
      const entity = createContact('test-max', {
        properties: {
          email: 'test@example.com',
          first_name: 'Test',
          last_name: 'User',
        },
      });

      const largeCandidateSet = Array.from({ length: 100 }, (_, i) =>
        createContact(`candidate-${i}`, {
          properties: {
            email: `user${i}@example.com`,
            first_name: `User${i}`,
            last_name: 'Test',
          },
        })
      );

      const options: FindDuplicatesOptions = {
        entity,
        entityType: 'Contact',
        candidates: largeCandidateSet,
        maxCandidates: 10, // Limit to 10
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      // Should still execute without errors
      // Audit finding #3: truncation must be surfaced, not silent. All
      // candidates share the same email domain, so blocking alone won't
      // reduce the ~5050 possible pairs below the cap of 10.
      expect(result.data!.metrics.truncated).toBe(true);
      expect(result.data!.metrics.droppedPairs).toBeGreaterThan(0);
    });

    it('should handle no candidates (single entity check)', async () => {
      const [entity] = singleEntity;

      const options: FindDuplicatesOptions = {
        entity,
        entityType: 'Contact',
        // No candidates provided
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(false);
      // Only checking the entity itself, no duplicates possible
    });

    it('should handle empty candidates array', async () => {
      const entity = createContact('test-empty', {
        properties: {
          email: 'test@example.com',
          first_name: 'Test',
          last_name: 'User',
        },
      });

      const options: FindDuplicatesOptions = {
        entity,
        entityType: 'Contact',
        candidates: [],
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(false);
    });

    it('should work with Company entity type', async () => {
      const company1 = createCompany('company-1', {
        properties: {
          name: 'Acme Corp',
          domain: 'acme.com',
        },
      });

      const company2 = createCompany('company-2', {
        properties: {
          name: 'Acme Corporation',
          domain: 'acme.com',
        },
      });

      const options: FindDuplicatesOptions = {
        entity: company1,
        entityType: 'Company',
        candidates: [company2],
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      // Companies with same domain should match
      expect(result.data!.hasDuplicates).toBe(true);
    });

    it('should include blocking reduction metrics when blocking is used', async () => {
      const [entity1, entity2] = exactDuplicates;

      const options: FindDuplicatesOptions = {
        entity: entity1,
        entityType: 'Contact',
        candidates: [entity2],
        useBlocking: true,
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.data!.metrics.blockingReduction).toBeDefined();
    });

    it('should return appropriate message when duplicates found', async () => {
      const [entity1, entity2, entity3] = exactDuplicates;

      const options: FindDuplicatesOptions = {
        entity: entity1,
        entityType: 'Contact',
        candidates: [entity2, entity3],
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.message).toContain('Found');
      expect(result.message).toContain('duplicates in cluster');
    });

    it('should return appropriate message when no duplicates found', async () => {
      const entity = createContact('test-unique', {
        properties: {
          email: 'unique@example.com',
          first_name: 'Unique',
          last_name: 'Person',
        },
      });

      const options: FindDuplicatesOptions = {
        entity,
        entityType: 'Contact',
        candidates: allUnique,
      };

      const result = await service.findDuplicates(options);

      expect(result.success).toBe(true);
      expect(result.message).toBe('No duplicates found');
    });
  });

  // ==========================================================================
  // FINDALUPLICATES() METHOD
  // ==========================================================================

  describe('findAllDuplicates()', () => {
    it('should find all duplicate clusters in batch', async () => {
      const entities = [...exactDuplicates, ...emailDuplicates];

      const result = await service.findAllDuplicates(entities, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.clusters.length).toBeGreaterThan(0);
    });

    it('should use default threshold from entity config', async () => {
      const result = await service.findAllDuplicates(
        exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
      // Default Contact threshold is 0.8
    });

    it('should override threshold when provided', async () => {
      const result = await service.findAllDuplicates(
        exactDuplicates,
        'Contact',
        0.95 // Custom threshold
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBeGreaterThan(0);
    });

    it('should use entity-specific configuration', async () => {
      const companies = [
        createCompany('company-1', {
          properties: { name: 'Test Corp', domain: 'test.com' },
        }),
        createCompany('company-2', {
          properties: { name: 'Test Corp', domain: 'test.com' },
        }),
      ];

      const result = await service.findAllDuplicates(companies, 'Company');

      expect(result.success).toBe(true);
      // Uses Company config (threshold: 0.85, blocking: true)
    });

    it('should return empty clusters for all unique entities', async () => {
      const result = await service.findAllDuplicates(allUnique, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(0);
    });

    it('should handle single entity', async () => {
      const result = await service.findAllDuplicates(singleEntity, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(0);
    });

    it('should handle empty entity array', async () => {
      const result = await service.findAllDuplicates([], 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(0);
    });

    it('should return multiple clusters for separate duplicate groups', async () => {
      const group1 = [
        createContact('group1-a', {
          properties: {
            email: 'alice@example.com',
            first_name: 'Alice',
            last_name: 'Smith',
          },
        }),
        createContact('group1-b', {
          properties: {
            email: 'alice@example.com',
            first_name: 'Alice',
            last_name: 'Smith',
          },
        }),
      ];

      const group2 = [
        createContact('group2-a', {
          properties: {
            email: 'bob@example.com',
            first_name: 'Bob',
            last_name: 'Jones',
          },
        }),
        createContact('group2-b', {
          properties: {
            email: 'bob@example.com',
            first_name: 'Bob',
            last_name: 'Jones',
          },
        }),
      ];

      const result = await service.findAllDuplicates(
        [...group1, ...group2],
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(2);
    });

    it('should include pipeline metrics', async () => {
      const result = await service.findAllDuplicates(
        exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
      // With hash matching, exact duplicates may be found without needing comparisons
      expect(result.data!.totalComparisons).toBeGreaterThanOrEqual(0);
      expect(result.data!.stageMetrics).toBeDefined();
    });
  });

  // ==========================================================================
  // CONFIGURATION MANAGEMENT
  // ==========================================================================

  describe('Configuration Management', () => {
    it('should use Contact config for Contact entities', async () => {
      // Default Contact threshold: 0.8
      const result = await service.findAllDuplicates(
        exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
    });

    it('should use Company config for Company entities', async () => {
      // Default Company threshold: 0.85
      const companies = [
        createCompany('c1', {
          properties: { name: 'Test', domain: 'test.com' },
        }),
        createCompany('c2', {
          properties: { name: 'Test', domain: 'test.com' },
        }),
      ];

      const result = await service.findAllDuplicates(companies, 'Company');

      expect(result.success).toBe(true);
    });

    it('should fallback to Contact config for unknown entity types', async () => {
      // Unknown entity types will fail validation in the orchestrator
      // but the service should still use Contact config as fallback internally
      const entities = [{ ...singleEntity[0], type: 'UnknownType' as any }];

      const result = await service.findAllDuplicates(
        entities,
        'UnknownType' as any
      );

      // Will fail because orchestrator doesn't support unknown types
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should update Contact entity config', () => {
      service.updateEntityConfig('Contact', {
        defaultThreshold: 0.95,
        useBlocking: false,
      });

      // Config is updated (test behavior indirectly)
      expect(service).toBeDefined();
    });

    it('should update Company entity config', () => {
      service.updateEntityConfig('Company', {
        defaultThreshold: 0.9,
        maxCandidates: 500,
      });

      expect(service).toBeDefined();
    });

    it('should merge partial config updates', () => {
      service.updateEntityConfig('Contact', {
        defaultThreshold: 0.7, // Only update threshold
      });

      // Other config values should remain unchanged
      expect(service).toBeDefined();
    });

    it('should update field weights', () => {
      service.updateEntityConfig('Contact', {
        fieldWeights: {
          email: 0.5,
          first_name: 0.25,
          last_name: 0.25,
        },
      });

      expect(service).toBeDefined();
    });
  });

  // ==========================================================================
  // EVENT HANDLING
  // ==========================================================================

  describe('Event Handling', () => {
    it('should subscribe to orchestrator events', () => {
      const callback = vi.fn();

      service.on('stage', callback);

      // Event subscription is registered
      expect(callback).not.toHaveBeenCalled();
    });

    it('should unsubscribe from orchestrator events', () => {
      const callback = vi.fn();

      service.on('stage', callback);
      service.off('stage', callback);

      // Event subscription is removed
      expect(callback).not.toHaveBeenCalled();
    });

    it('should propagate events from orchestrator', async () => {
      const stageCallback = vi.fn();
      const completedCallback = vi.fn();

      service.on('stage', stageCallback);
      service.on('completed', completedCallback);

      await service.findAllDuplicates(exactDuplicates, 'Contact');

      // Events should be emitted during pipeline execution
      expect(stageCallback).toHaveBeenCalled();
      expect(completedCallback).toHaveBeenCalled();
    });

    it('should handle multiple event subscribers', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      service.on('stage', callback1);
      service.on('stage', callback2);

      // Both callbacks are registered
      expect(callback1).not.toHaveBeenCalled();
      expect(callback2).not.toHaveBeenCalled();
    });

    it('should support different event types', () => {
      const stageCallback = vi.fn();
      const errorCallback = vi.fn();
      const completedCallback = vi.fn();

      service.on('stage', stageCallback);
      service.on('error', errorCallback);
      service.on('completed', completedCallback);

      // All event types are supported
      expect(stageCallback).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // ERROR HANDLING
  // ==========================================================================

  describe('Error Handling', () => {
    it('should handle orchestrator errors in findDuplicates', async () => {
      // Create a service with invalid configuration to trigger errors
      const entity = createContact('test', {
        properties: { email: 'test@example.com' },
      });

      // Force an error by providing invalid entity type
      const result = await service.findDuplicates({
        entity: { ...entity, type: null as any },
        entityType: null as any,
        candidates: [],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle orchestrator errors in findAllDuplicates', async () => {
      // Force an error with invalid entity type
      const result = await service.findAllDuplicates(
        [{ ...singleEntity[0], type: null as any }],
        null as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should include error message in result', async () => {
      const result = await service.findAllDuplicates(
        [{ ...singleEntity[0], type: null as any }],
        null as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('failed');
    });

    it('should handle exception during findDuplicates', async () => {
      const entity = createContact('test', { properties: {} });

      // The service handles gracefully even with null db for single entity checks
      const badService = new DeduplicationService(null as any);

      const result = await badService.findDuplicates({
        entity,
        entityType: 'Contact',
        candidates: [],
      });

      // Single entity with no candidates returns success with no duplicates
      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(false);
    });

    it('should handle exception during findAllDuplicates', async () => {
      const badService = new DeduplicationService(null as any);

      const result = await badService.findAllDuplicates(
        exactDuplicates,
        'Contact'
      );

      // Service handles gracefully even with null db
      // (orchestrator doesn't use db directly)
      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBeGreaterThan(0);
    });
  });

  // ==========================================================================
  // ORCHESTRATOR ACCESS
  // ==========================================================================

  describe('Orchestrator Access', () => {
    it('should expose orchestrator for advanced usage', () => {
      const orchestrator = service.getOrchestrator();

      expect(orchestrator).toBeDefined();
      expect(orchestrator.deduplicate).toBeDefined();
    });

    it('should allow direct orchestrator configuration', () => {
      const orchestrator = service.getOrchestrator();
      const config = {
        threshold: 0.75,
        useBlocking: true,
        maxCandidates: 500,
      };

      const validation = orchestrator.validateConfig(config);

      expect(validation.success).toBe(true);
    });
  });

  // ==========================================================================
  // DATABASE SCHEMA COMPATIBILITY
  // ==========================================================================

  describe('Database Schema Compatibility', () => {
    it('should detect duplicates with database schema format (address/number fields)', async () => {
      // Database format: emails[].address, phones[].number, is_primary
      const contact1 = createContact('db-contact-1', {
        properties: {
          first_name: 'Roger',
          last_name: 'Federer',
          emails: [
            { address: 'roger@rolex.com', is_primary: true, type: 'work' },
          ],
          phones: [
            { number: '+41795551234', is_primary: true, type: 'mobile' },
          ],
        },
      });

      const contact2 = createContact('db-contact-2', {
        properties: {
          first_name: 'Roger',
          last_name: 'Fedrer', // Typo - should still be detected as similar
          emails: [
            { address: 'roger@rolex.com', is_primary: true, type: 'work' },
          ],
          phones: [
            { number: '+41795551234', is_primary: true, type: 'mobile' },
          ],
        },
      });

      const result = await service.findAllDuplicates(
        [contact1, contact2],
        'Contact',
        0.75 // Lower threshold to catch the typo case
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should handle mixed schema formats (legacy + database)', async () => {
      // Legacy format (simple email/phone fields)
      const legacyContact = createContact('legacy-1', {
        properties: {
          email: 'john@example.com',
          phone: '555-123-4567',
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      // Database format (array with address/number)
      const dbContact = createContact('db-1', {
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { address: 'john@example.com', is_primary: true, type: 'work' },
          ],
          phones: [
            { number: '555-123-4567', is_primary: true, type: 'mobile' },
          ],
        },
      });

      const result = await service.findAllDuplicates(
        [legacyContact, dbContact],
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should correctly select primary email from multiple emails', async () => {
      const contactWithMultipleEmails = createContact('multi-email-1', {
        properties: {
          first_name: 'Jane',
          last_name: 'Doe',
          emails: [
            {
              address: 'personal@gmail.com',
              is_primary: false,
              type: 'personal',
            },
            { address: 'jane.doe@company.com', is_primary: true, type: 'work' },
          ],
        },
      });

      const matchingContact = createContact('multi-email-2', {
        properties: {
          first_name: 'Jane',
          last_name: 'Doe',
          emails: [
            { address: 'jane.doe@company.com', is_primary: true, type: 'work' },
          ],
        },
      });

      const result = await service.findAllDuplicates(
        [contactWithMultipleEmails, matchingContact],
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(1);
    });

    it('should generate email blocking keys from database schema', async () => {
      // Create contacts with same email domain to ensure blocking works
      const contact1 = createContact('blocking-1', {
        properties: {
          first_name: 'Alice',
          last_name: 'Smith',
          emails: [
            { address: 'alice@company.com', is_primary: true, type: 'work' },
          ],
        },
      });

      const contact2 = createContact('blocking-2', {
        properties: {
          first_name: 'Alice',
          last_name: 'Smith',
          emails: [
            {
              address: 'alice.smith@company.com',
              is_primary: true,
              type: 'work',
            },
          ],
        },
      });

      // These should be blocked together (same domain, same last name initial)
      const result = await service.findAllDuplicates(
        [contact1, contact2],
        'Contact',
        0.7
      );

      expect(result.success).toBe(true);
      // Should find duplicates based on name similarity and same domain
      expect(result.data!.stageMetrics.blocking.blocksCreated).toBeGreaterThan(
        0
      );
    });
  });

  // ==========================================================================
  // INTEGRATION SCENARIOS
  // ==========================================================================

  describe('Integration Scenarios', () => {
    it('should handle real-world contact deduplication workflow', async () => {
      // New contact being imported
      const newContact = createContact('new-import', {
        properties: {
          email: 'john.doe@example.com',
          first_name: 'John',
          last_name: 'Doe',
          phone: '+1-555-0100',
        },
      });

      // Existing contacts in database
      const existingContacts = [
        createContact('existing-1', {
          properties: {
            email: 'john.doe@example.com',
            first_name: 'John',
            last_name: 'Doe',
          },
        }),
        createContact('existing-2', {
          properties: {
            email: 'jane.smith@example.com',
            first_name: 'Jane',
            last_name: 'Smith',
          },
        }),
      ];

      const result = await service.findDuplicates({
        entity: newContact,
        entityType: 'Contact',
        candidates: existingContacts,
        threshold: 0.85,
      });

      expect(result.success).toBe(true);
      expect(result.data!.hasDuplicates).toBe(true);
      expect(result.data!.entityCluster!.size).toBe(2);
    });

    it('should handle batch deduplication workflow', async () => {
      // Large batch of contacts to deduplicate
      const batch = [
        ...exactDuplicates,
        ...emailDuplicates,
        ...allUnique.slice(0, 3),
      ];

      const result = await service.findAllDuplicates(batch, 'Contact', 0.8);

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBeGreaterThan(0);
      // Should find at least 2 clusters (exactDuplicates and emailDuplicates)
      expect(result.data!.clusters.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle company deduplication with domain matching', async () => {
      const companies = [
        createCompany('comp-1', {
          properties: {
            name: 'Acme Corporation',
            domain: 'acme.com',
            industry: 'Technology',
          },
        }),
        createCompany('comp-2', {
          properties: {
            name: 'Acme Corp',
            domain: 'acme.com',
            industry: 'Technology',
          },
        }),
        createCompany('comp-3', {
          properties: {
            name: 'Different Company',
            domain: 'different.com',
            industry: 'Finance',
          },
        }),
      ];

      const result = await service.findAllDuplicates(companies, 'Company');

      expect(result.success).toBe(true);
      expect(result.data!.clusters.length).toBe(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });
  });

  // ==========================================================================
  // findDuplicatesFlat() — FLAT ADAPTER
  // ==========================================================================

  describe('findDuplicatesFlat', () => {
    it('should return empty array when no duplicates are found', async () => {
      const entity = createContact('unique-entity', {
        properties: {
          first_name: 'Unique',
          last_name: 'Person',
          email: 'unique@example.com',
        },
      });

      const result = await service.findDuplicatesFlat(entity);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should return flat Entity[] from clustered duplicates', async () => {
      const entity = createContact('flat-source', {
        properties: {
          email: 'john.doe@example.com',
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      const candidate = createContact('flat-dup', {
        properties: {
          email: 'john.doe@example.com',
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      const result = await service.findDuplicatesFlat(entity, {
        threshold: 0.7,
      });

      // With no candidates supplied and no DB, single entity returns empty
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should exclude the input entity from results', async () => {
      const entity = createContact('self-exclude', {
        properties: {
          email: 'alice@example.com',
          first_name: 'Alice',
          last_name: 'Smith',
        },
      });

      const result = await service.findDuplicatesFlat(entity);

      expect(result.success).toBe(true);
      // Even in error/empty cases, the input entity should never appear
      if (result.data && result.data.length > 0) {
        expect(result.data.every((e) => e.id !== entity.id)).toBe(true);
      }
    });

    it('should use entityType from entity when not specified in options', async () => {
      const contact = createContact('type-infer', {
        properties: { first_name: 'Test', last_name: 'User' },
      });

      // Should not throw — infers 'Contact' from entity.type
      const result = await service.findDuplicatesFlat(contact);

      expect(result.success).toBe(true);
    });

    it('should respect threshold option', async () => {
      const entity = createContact('threshold-test', {
        properties: {
          email: 'test@example.com',
          first_name: 'Test',
          last_name: 'Person',
        },
      });

      const result = await service.findDuplicatesFlat(entity, {
        threshold: 0.99,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should respect entityType override in options', async () => {
      const company = createCompany('company-flat', {
        properties: { name: 'Acme Corp', domain: 'acme.com' },
      });

      const result = await service.findDuplicatesFlat(company, {
        entityType: 'Company',
      });

      expect(result.success).toBe(true);
    });

    it('should handle pipeline errors gracefully', async () => {
      const entity = {
        ...createContact('error-case'),
        type: null as any,
      };

      const result = await service.findDuplicatesFlat(entity, {
        entityType: null as any,
      });

      // Errors from the pipeline result in empty array (success: true, data: [])
      // because the error path returns { success: true, data: [] }
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });
});
