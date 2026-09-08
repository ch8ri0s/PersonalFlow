/**
 * Tests for DeduplicationOrchestrator (Phase 6)
 *
 * Tests the full pipeline orchestration including:
 * - Stage coordination and sequencing
 * - Event emission for monitoring
 * - Error handling at each stage
 * - Configuration validation
 * - Performance metrics collection
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DeduplicationOrchestrator } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator';
import { PreprocessingService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/PreprocessingService';
import { BlockingService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/BlockingService';
import { ComparisonService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ComparisonService';
import { MatchingService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/MatchingService';
import { ClusteringService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ClusteringService';
import { ContactDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../../src/services/kg/workflows/deduplication/config/DeduplicationConfig';
import type { Entity } from '../../../../../../../src/types/kg';

describe('DeduplicationOrchestrator', () => {
  let orchestrator: DeduplicationOrchestrator;
  let preprocessingService: PreprocessingService;
  let blockingService: BlockingService;
  let comparisonService: ComparisonService;
  let matchingService: MatchingService;
  let clusteringService: ClusteringService;
  let contactStrategy: ContactDeduplicationStrategy;
  let companyStrategy: CompanyDeduplicationStrategy;

  beforeEach(() => {
    // Initialize strategies
    contactStrategy = new ContactDeduplicationStrategy();
    companyStrategy = new CompanyDeduplicationStrategy();

    // Initialize services
    preprocessingService = new PreprocessingService(
      contactStrategy,
      companyStrategy
    );
    blockingService = new BlockingService();
    comparisonService = new ComparisonService(contactStrategy, companyStrategy);
    matchingService = new MatchingService();
    clusteringService = new ClusteringService();

    // Initialize orchestrator with all services
    orchestrator = new DeduplicationOrchestrator({
      preprocessingService,
      blockingService,
      comparisonService,
      matchingService,
      clusteringService,
    });
  });

  describe('Configuration Validation', () => {
    it('should accept valid configuration', () => {
      const config = {
        threshold: 0.85,
        useBlocking: true,
        maxCandidates: 1000,
      };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(true);
    });

    it('should reject invalid threshold (< 0)', () => {
      const config = { threshold: -0.1 };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Threshold must be between 0 and 1');
    });

    it('should reject invalid threshold (> 1)', () => {
      const config = { threshold: 1.5 };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Threshold must be between 0 and 1');
    });

    it('should reject invalid maxCandidates', () => {
      const config = { maxCandidates: 0 };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('maxCandidates must be at least 1');
    });

    it('should reject field weights that do not sum to 1.0', () => {
      const config = {
        fieldWeights: {
          email: 0.3,
          name: 0.4,
          // Sum = 0.7, not 1.0
        },
      };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Field weights must sum to 1.0');
    });

    it('should accept field weights that sum to 1.0', () => {
      const config = {
        fieldWeights: {
          email: 0.35,
          name: 0.65,
        },
      };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(true);
    });

    it('should reject individual field weight below 0', () => {
      const config = {
        fieldWeights: {
          email: -0.1,
          name: 1.1, // Sum is 1.0 but email is negative
        },
      };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('must be between 0 and 1');
    });

    it('should reject individual field weight above 1', () => {
      const config = {
        fieldWeights: {
          email: 1.5,
          name: -0.5, // Sum is 1.0 but values are out of range
        },
      };

      const result = orchestrator.validateConfig(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('must be between 0 and 1');
    });
  });

  describe('Input Validation', () => {
    it('should reject entities with mismatched entity types', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'john@example.com' },
        },
        {
          id: 'comp1',
          type: 'Company', // Mismatched type
          properties: { name: 'Acme Corp' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity type mismatch');
      expect(result.error).toContain('comp1');
    });

    it('should reject entities with duplicate IDs', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'john@example.com' },
        },
        {
          id: 'c1', // Duplicate ID
          type: 'Contact',
          properties: { email: 'jane@example.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Duplicate entity IDs');
      expect(result.error).toContain('c1');
    });

    it('should accept entities with matching types and unique IDs', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'john@example.com' },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { email: 'jane@example.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        useBlocking: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(2);
    });
  });

  describe('Pipeline Execution - Basic', () => {
    it('should execute full pipeline with no duplicates', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: {
            email: 'alice@example.com',
            first_name: 'Alice',
            last_name: 'Smith',
          },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: {
            email: 'bob@example.com',
            first_name: 'Bob',
            last_name: 'Jones',
          },
        },
      ];

      // Disable blocking to ensure all pairs are compared regardless of data format
      const result = await orchestrator.deduplicate(entities, 'Contact', {
        useBlocking: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.totalEntities).toBe(2);
      expect(result.data!.clusters).toHaveLength(0); // No duplicates
      expect(result.data!.totalComparisons).toBe(1); // Only 1 pair (c1, c2)
    });

    it('should detect exact duplicates', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: {
            email: 'john@example.com',
            first_name: 'John',
            last_name: 'Doe',
          },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: {
            email: 'john@example.com', // Same email
            first_name: 'John',
            last_name: 'Doe',
          },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(result.data!.clusters).toHaveLength(1); // One cluster
      expect(result.data!.clusters[0].size).toBe(2); // Two entities in cluster
      expect(result.data!.duplicatesFound).toBe(1); // One duplicate pair
    });

    it('should handle empty entity list', async () => {
      const entities: Entity[] = [];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(0);
      expect(result.data!.clusters).toHaveLength(0);
    });

    it('should handle single entity', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: {
            email: 'john@example.com',
          },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(1);
      expect(result.data!.totalComparisons).toBe(0); // No pairs
      expect(result.data!.clusters).toHaveLength(0);
    });
  });

  describe('Pipeline Execution - Transitive Duplicates', () => {
    it('should group transitive duplicates into single cluster (A=B, B=C → A=B=C)', async () => {
      // Transitive test: A matches B (same email), B matches C (same phone)
      // Result: A, B, C should all be in one cluster
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: {
            email: 'john.doe@example.com',
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1-555-0001', // Different phone from c2
          },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: {
            email: 'john.doe@example.com', // Matches c1 on email
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1-555-9999', // Same phone as c3
          },
        },
        {
          id: 'c3',
          type: 'Contact',
          properties: {
            email: 'jdoe@work.com', // Different email
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1-555-9999', // Matches c2 on phone
          },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        threshold: 0.7, // Lower threshold to allow name+phone matches
      });

      expect(result.success).toBe(true);
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(3); // All three in one cluster via transitive relationship
    });
  });

  describe('Blocking Optimization', () => {
    it('should reduce comparisons with blocking enabled', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'user1@example.com' },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { email: 'user2@example.com' },
        },
        {
          id: 'c3',
          type: 'Contact',
          properties: { email: 'user3@other.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        useBlocking: true,
      });

      expect(result.success).toBe(true);
      // With blocking: c1 and c2 share email_domain:example.com
      // c3 is in email_domain:other.com
      // Total pairs: (c1,c2) from example.com block = 1 pair
      // c3 is isolated (no pair)
      // Without blocking: (c1,c2), (c1,c3), (c2,c3) = 3 pairs
      expect(result.data!.totalComparisons).toBeLessThan(3);
      expect(result.data!.stageMetrics.blocking.reductionRate).toBeGreaterThan(
        0
      );
    });

    it('should compare all pairs with blocking disabled', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'user1@example.com' },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { email: 'user2@example.com' },
        },
        {
          id: 'c3',
          type: 'Contact',
          properties: { email: 'user3@other.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        useBlocking: false,
      });

      expect(result.success).toBe(true);
      // Without blocking: All pairs (c1,c2), (c1,c3), (c2,c3) = 3 pairs
      expect(result.data!.totalComparisons).toBe(3);
      expect(result.data!.stageMetrics.blocking.reductionRate).toBe(0);
    });
  });

  describe('Threshold Configuration', () => {
    it('should find more duplicates with lower threshold', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: {
            email: 'john@example.com',
            first_name: 'John',
            last_name: 'Doe',
          },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: {
            email: 'jane@example.com', // Different email
            first_name: 'John',
            last_name: 'Doe', // Same name
          },
        },
      ];

      const highThreshold = await orchestrator.deduplicate(
        entities,
        'Contact',
        { threshold: 0.9 }
      );
      const lowThreshold = await orchestrator.deduplicate(entities, 'Contact', {
        threshold: 0.5,
      });

      expect(lowThreshold.data!.duplicatesFound).toBeGreaterThanOrEqual(
        highThreshold.data!.duplicatesFound
      );
    });
  });

  describe('Event Emission', () => {
    it('should emit stage events during pipeline execution', async () => {
      const events: any[] = [];
      orchestrator.on('stage', (event) => {
        events.push(event);
      });

      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'test@example.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(true);

      // Should emit started and completed events for each stage
      const stages = [
        'preprocessing',
        'blocking',
        'comparison',
        'matching',
        'clustering',
      ];

      for (const stage of stages) {
        const started = events.find(
          (e) => e.stage === stage && e.status === 'started'
        );
        const completed = events.find(
          (e) => e.stage === stage && e.status === 'completed'
        );

        expect(started).toBeDefined();
        expect(completed).toBeDefined();
      }
    });

    it('should emit completed event when pipeline finishes', async () => {
      let completedEvent: any = null;
      orchestrator.on('completed', (result) => {
        completedEvent = result;
      });

      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'test@example.com' },
        },
      ];

      await orchestrator.deduplicate(entities, 'Contact');

      expect(completedEvent).toBeDefined();
      expect(completedEvent.totalEntities).toBe(1);
    });

    it('should not emit events when emitEvents is false', async () => {
      const events: any[] = [];
      orchestrator.on('stage', (event) => {
        events.push(event);
      });

      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'test@example.com' },
        },
      ];

      await orchestrator.deduplicate(entities, 'Contact', {
        emitEvents: false,
      });

      // Should still log events internally but not emit them
      expect(events).toHaveLength(0);
    });
  });

  describe('Performance Metrics', () => {
    it('should track execution time for each stage', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'test1@example.com' },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { email: 'test2@example.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(true);
      // Execution times can be 0 for very fast operations (sub-millisecond)
      expect(result.data!.executionTime).toBeGreaterThanOrEqual(0);
      expect(
        result.data!.stageMetrics.preprocessing.timeMs
      ).toBeGreaterThanOrEqual(0);
      expect(result.data!.stageMetrics.blocking.timeMs).toBeGreaterThanOrEqual(
        0
      );
      expect(
        result.data!.stageMetrics.comparison.timeMs
      ).toBeGreaterThanOrEqual(0);
      expect(result.data!.stageMetrics.matching.timeMs).toBeGreaterThanOrEqual(
        0
      );
      expect(
        result.data!.stageMetrics.clustering.timeMs
      ).toBeGreaterThanOrEqual(0);
    });

    it('should include stage-specific metrics', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'test1@example.com' },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { email: 'test2@example.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(true);

      // Preprocessing metrics
      expect(result.data!.stageMetrics.preprocessing.entitiesNormalized).toBe(
        2
      );

      // Blocking metrics
      expect(
        result.data!.stageMetrics.blocking.blocksCreated
      ).toBeGreaterThanOrEqual(0);
      expect(
        result.data!.stageMetrics.blocking.candidatePairs
      ).toBeGreaterThanOrEqual(0);

      // Comparison metrics
      expect(
        result.data!.stageMetrics.comparison.pairsCompared
      ).toBeGreaterThanOrEqual(0);

      // Matching metrics
      expect(
        result.data!.stageMetrics.matching.pairsMatched
      ).toBeGreaterThanOrEqual(0);
      // Story 52.4 Phase 2 (AC2): the orchestrator's default threshold now
      // traces to the single `DeduplicationConfig.thresholds.reviewThreshold`
      // source (0.65) — the old divergent 0.8 literal was removed.
      expect(result.data!.stageMetrics.matching.threshold).toBe(
        DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold
      );

      // Clustering metrics
      expect(
        result.data!.stageMetrics.clustering.clustersFormed
      ).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle preprocessing errors', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'InvalidType' as any, // Invalid entity type
          properties: {},
        },
      ];

      const result = await orchestrator.deduplicate(
        entities,
        'InvalidType' as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('failed');
    });

    it('should include eventLog on successful execution', async () => {
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'test@example.com' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.eventLog).toBeDefined();
      expect(result.data!.eventLog.length).toBeGreaterThan(0);
    });

    it('should emit error event with correct stage attribution', async () => {
      const errorEvents: any[] = [];
      orchestrator.on('stage', (event) => {
        if (event.status === 'failed') {
          errorEvents.push(event);
        }
      });

      // Use an invalid entity type to trigger a preprocessing error
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'InvalidType' as any,
          properties: {},
        },
      ];

      await orchestrator.deduplicate(entities, 'InvalidType' as any);

      // The error should be attributed to preprocessing stage (where strategy lookup fails)
      expect(errorEvents.length).toBeGreaterThan(0);
      expect(errorEvents[0].stage).toBe('preprocessing');
      expect(errorEvents[0].error).toBeDefined();
    });

    it('should return error with correct HTTP status code', async () => {
      // Entity type mismatch should return 400 (Bad Request)
      const entities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'john@example.com' },
        },
        {
          id: 'comp1',
          type: 'Company', // Mismatched type
          properties: { name: 'Acme Corp' },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Contact');

      expect(result.success).toBe(false);
      expect(result.code).toBe(400);
    });
  });

  describe('maxCandidates Limit', () => {
    it('should limit candidate pairs when maxCandidates is set', async () => {
      const entities: Entity[] = Array.from({ length: 10 }, (_, i) => ({
        id: `c${i}`,
        type: 'Contact',
        properties: { email: `user${i}@example.com` },
      }));

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        maxCandidates: 5,
        useBlocking: false, // Disable blocking to get all pairs
      });

      expect(result.success).toBe(true);
      // Should have limited to 5 pairs
      expect(result.data!.totalComparisons).toBe(5);
    });

    it('should surface truncation (audit finding #3) when candidate pairs exceed maxCandidates', async () => {
      // 10 entities without blocking = C(10,2) = 45 possible pairs
      const entities: Entity[] = Array.from({ length: 10 }, (_, i) => ({
        id: `c${i}`,
        type: 'Contact',
        properties: { email: `user${i}@example.com` },
      }));

      const result = await orchestrator.deduplicate(entities, 'Contact', {
        maxCandidates: 5,
        useBlocking: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.truncated).toBe(true);
      expect(result.data!.droppedPairs).toBe(45 - 5);
      expect(result.data!.stageMetrics.blocking.truncated).toBe(true);
      expect(result.data!.stageMetrics.blocking.droppedPairs).toBe(45 - 5);
    });

    it('should not report truncation when candidate pairs are within maxCandidates', async () => {
      const entities: Entity[] = Array.from({ length: 4 }, (_, i) => ({
        id: `c${i}`,
        type: 'Contact',
        properties: { email: `user${i}@example.com` },
      }));

      // 4 entities without blocking = C(4,2) = 6 pairs, well under the cap
      const result = await orchestrator.deduplicate(entities, 'Contact', {
        maxCandidates: 1000,
        useBlocking: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.truncated).toBe(false);
      expect(result.data!.droppedPairs).toBe(0);
      expect(result.data!.stageMetrics.blocking.truncated).toBe(false);
      expect(result.data!.stageMetrics.blocking.droppedPairs).toBe(0);
    });
  });

  describe('Company Deduplication', () => {
    it('should deduplicate companies', async () => {
      const entities: Entity[] = [
        {
          id: 'comp1',
          type: 'Company',
          properties: {
            name: 'Acme Corp',
            domain: 'acme.com',
          },
        },
        {
          id: 'comp2',
          type: 'Company',
          properties: {
            name: 'Acme Corporation', // Similar name
            domain: 'acme.com', // Same domain
          },
        },
      ];

      const result = await orchestrator.deduplicate(entities, 'Company', {
        threshold: 0.7,
      });

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(2);
      // Should find duplicates based on domain match + name similarity
      expect(result.data!.duplicatesFound).toBeGreaterThan(0);
    });
  });

  describe('AbortSignal cancellation (PERF-02)', () => {
    const sampleContacts: Entity[] = [
      {
        id: 'c1',
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      },
      {
        id: 'c2',
        type: 'Contact',
        properties: {
          first_name: 'Jon',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      },
      {
        id: 'c3',
        type: 'Contact',
        properties: {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@example.com',
        },
      },
    ];

    it('returns CANCELLED immediately when signal is already aborted', async () => {
      const controller = new AbortController();
      controller.abort();

      const result = await orchestrator.deduplicate(sampleContacts, 'Contact', {
        signal: controller.signal,
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('CANCELLED');
      expect(result.error).toMatch(/cancelled|aborted/i);
    });

    it('stops after a completed stage when signal aborts mid-pipeline', async () => {
      const controller = new AbortController();
      orchestrator.on('stage', (event) => {
        if (event.stage === 'blocking' && event.status === 'completed') {
          controller.abort();
        }
      });

      const result = await orchestrator.deduplicate(sampleContacts, 'Contact', {
        signal: controller.signal,
        threshold: 0.7,
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('CANCELLED');
      // Must not have reached a successful completed emit
      expect(result.data).toBeUndefined();
    });

    it('completes normally when signal is present but never aborted', async () => {
      const controller = new AbortController();
      const result = await orchestrator.deduplicate(sampleContacts, 'Contact', {
        signal: controller.signal,
        threshold: 0.7,
      });
      expect(result.success).toBe(true);
    });
  });
});
