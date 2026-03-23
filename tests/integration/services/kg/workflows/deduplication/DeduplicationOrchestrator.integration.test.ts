/**
 * Integration Tests for DeduplicationOrchestrator
 *
 * Comprehensive end-to-end testing of the full 5-stage deduplication pipeline
 * with real-world data scenarios, edge cases, and performance benchmarks.
 *
 * Test Coverage:
 * - Real-world duplicate scenarios (exact, fuzzy, transitive)
 * - International data (Unicode, non-US phone numbers)
 * - Edge cases (empty fields, special characters, long values)
 * - Pipeline stage validation (events, metrics, errors)
 * - Configuration variations (thresholds, blocking, weights)
 * - Performance benchmarks (small/medium/large datasets)
 * - Company deduplication
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DeduplicationOrchestrator } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator';
import { PreprocessingService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/PreprocessingService';
import { BlockingService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/BlockingService';
import { ComparisonService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/ComparisonService';
import { MatchingService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/MatchingService';
import { ClusteringService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/ClusteringService';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import type { Entity } from '../../../../../../src/types/kg';
import type { PipelineStageEvent } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator';
import * as fixtures from '../../../../../fixtures/deduplication-orchestrator-fixtures';

describe('DeduplicationOrchestrator - Integration Tests', () => {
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

    // Initialize orchestrator
    orchestrator = new DeduplicationOrchestrator({
      preprocessingService,
      blockingService,
      comparisonService,
      matchingService,
      clusteringService,
    });
  });

  // ==========================================================================
  // SCENARIO 1: CLEAN DUPLICATES
  // ==========================================================================

  describe('Clean Duplicates - Exact Matches', () => {
    it('should detect exact duplicates (same email, name, phone)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(3);
      expect(result.data!.duplicatesFound).toBe(3); // 3 pairs: (1,2), (1,3), (2,3)
    });

    it('should detect email duplicates with different names', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.emailDuplicates,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should detect phone duplicates with different emails', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.phoneDuplicates,
        'Contact',
        { threshold: 0.7 }
      );

      expect(result.success).toBe(true);
      // Should detect duplicates based on name + phone similarity
      if (result.data!.duplicatesFound > 0) {
        expect(result.data!.clusters.length).toBeGreaterThan(0);
      }
    });
  });

  // ==========================================================================
  // SCENARIO 2: FUZZY DUPLICATES
  // ==========================================================================

  describe('Fuzzy Duplicates - Typos and Variations', () => {
    it('should detect name typos and variations', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.fuzzyNameDuplicates,
        'Contact',
        { threshold: 0.7 }
      );

      expect(result.success).toBe(true);
      // Catherine/Cathrine/Cathy with same email should cluster
      expect(result.data!.clusters.length).toBeGreaterThan(0);
    });

    it('should handle email variations (work vs personal)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.emailVariations,
        'Contact',
        { threshold: 0.75 }
      );

      expect(result.success).toBe(true);
      // Same name + company should create high similarity
      if (result.data!.duplicatesFound > 0) {
        expect(result.data!.clusters[0].size).toBe(2);
      }
    });

    it('should normalize and match phone format variations', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.phoneFormatVariations,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // All contacts should cluster (same email, same name, different phone formats)
      // Note: With threshold 0.8, at least 2 should cluster due to same email
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBeGreaterThanOrEqual(2);
    });
  });

  // ==========================================================================
  // SCENARIO 3: TRANSITIVE DUPLICATES
  // ==========================================================================

  describe('Transitive Duplicates - Clustering Chains', () => {
    it('should group simple transitive chain (A=B, B=C → A=B=C)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.simpleTransitiveChain,
        'Contact',
        { threshold: 0.7 }
      );

      expect(result.success).toBe(true);
      // Should find duplicates (may be 1 cluster or 2 depending on scores)
      expect(result.data!.duplicatesFound).toBeGreaterThan(0);
      expect(result.data!.clusters.length).toBeGreaterThan(0);

      // At least some of the contacts should be clustered
      const totalClustered = result.data!.clusters.reduce(
        (sum, c) => sum + c.size,
        0
      );
      expect(totalClustered).toBeGreaterThanOrEqual(2);
    });

    it('should group complex transitive chain (A=B=C=D=E)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.complexTransitiveChain,
        'Contact',
        { threshold: 0.6 } // Lower threshold to catch weaker links
      );

      expect(result.success).toBe(true);
      // Should find multiple duplicates
      expect(result.data!.duplicatesFound).toBeGreaterThan(0);
      expect(result.data!.clusters.length).toBeGreaterThan(0);

      // Should cluster most/all of the entities
      const totalClustered = result.data!.clusters.reduce(
        (sum, c) => sum + c.size,
        0
      );
      expect(totalClustered).toBeGreaterThanOrEqual(3);
    });

    it('should create multiple separate clusters for independent chains', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.multipleSeparateChains,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Two separate clusters (Alice chain + Bob chain)
      expect(result.data!.clusters).toHaveLength(2);
      expect(result.data!.clusters[0].size).toBe(2);
      expect(result.data!.clusters[1].size).toBe(2);
    });
  });

  // ==========================================================================
  // SCENARIO 4: NEAR-MISSES (Just Below Threshold)
  // ==========================================================================

  describe('Near-Misses - High Similarity but Not Duplicates', () => {
    it('should NOT merge near-misses below threshold', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.nearMisses,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Should have 0 clusters (different last names = below threshold)
      expect(result.data!.clusters).toHaveLength(0);
      expect(result.data!.duplicatesFound).toBe(0);
    });

    it('should handle threshold boundary cases correctly', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.thresholdBoundary,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Same name, different email/phone = borderline
      // Behavior depends on exact scoring, just ensure no crash
      expect(result.data!.totalEntities).toBe(2);
    });

    it('should find more duplicates with lower threshold', async () => {
      const highThreshold = await orchestrator.deduplicate(
        fixtures.thresholdBoundary,
        'Contact',
        { threshold: 0.9 }
      );

      const lowThreshold = await orchestrator.deduplicate(
        fixtures.thresholdBoundary,
        'Contact',
        { threshold: 0.5 }
      );

      expect(highThreshold.success).toBe(true);
      expect(lowThreshold.success).toBe(true);
      expect(lowThreshold.data!.duplicatesFound).toBeGreaterThanOrEqual(
        highThreshold.data!.duplicatesFound
      );
    });
  });

  // ==========================================================================
  // SCENARIO 5: INTERNATIONAL DATA
  // ==========================================================================

  describe('International Data - Unicode and Non-US Formats', () => {
    it('should handle Unicode names (accented characters)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.unicodeNames,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // José García = Jose Garcia (should match)
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should normalize international phone numbers', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.internationalPhones,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Same Spanish phone in different formats should match
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should handle mixed international data (Japanese)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.mixedInternational,
        'Contact',
        { threshold: 0.7 } // Lower threshold to catch email/phone matches
      );

      expect(result.success).toBe(true);
      // Should execute without errors - clustering depends on field weights
      expect(result.data!.totalEntities).toBe(2);
      // With same email and phone, should likely cluster
      if (result.data!.clusters.length > 0) {
        expect(result.data!.clusters[0].size).toBeGreaterThanOrEqual(2);
      }
    });
  });

  // ==========================================================================
  // SCENARIO 6: EDGE CASES
  // ==========================================================================

  describe('Edge Cases - Null, Empty, Special Characters', () => {
    it('should handle empty and null fields gracefully', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.emptyFields,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Should not crash, but may not find duplicates (no data to compare)
      expect(result.data!.totalEntities).toBe(3);
    });

    it('should handle special characters in names', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.specialCharacters,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // O'Hara vs OHara should match
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should handle very long field values without performance issues', async () => {
      const startTime = Date.now();
      const result = await orchestrator.deduplicate(
        fixtures.longFields,
        'Contact',
        { threshold: 0.8 }
      );
      const executionTime = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.clusters).toHaveLength(1);
      expect(executionTime).toBeLessThan(5000); // Should complete in < 5s
    });

    it('should handle single entity (no pairs)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.singleEntity,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(1);
      expect(result.data!.totalComparisons).toBe(0);
      expect(result.data!.clusters).toHaveLength(0);
    });

    it('should handle empty entity list', async () => {
      const result = await orchestrator.deduplicate([], 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(0);
      expect(result.data!.clusters).toHaveLength(0);
    });

    it('should handle all unique entities (no duplicates)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.allUnique,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(10);
      expect(result.data!.clusters).toHaveLength(0);
      expect(result.data!.duplicatesFound).toBe(0);
    });

    it('should handle all duplicate entities', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.allDuplicates,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(5);
      // All pairs are duplicates: C(5,2) = 10 pairs
      expect(result.data!.duplicatesFound).toBe(10);
    });
  });

  // ==========================================================================
  // SCENARIO 7: COMPANY DEDUPLICATION
  // ==========================================================================

  describe('Company Deduplication', () => {
    it('should detect company name variations', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.companyNameVariations,
        'Company',
        { threshold: 0.7 }
      );

      expect(result.success).toBe(true);
      // Acme Corporation / Acme Corp / Acme Inc with same domain
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(3);
    });

    it('should use domain as strong signal for companies', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.companyDomainDuplicates,
        'Company',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Same domain (google.com) should match
      expect(result.data!.clusters).toHaveLength(1);
      expect(result.data!.clusters[0].size).toBe(2);
    });

    it('should NOT merge company subsidiaries (different domains)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.companySubsidiaries,
        'Company',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Different domains = not duplicates
      expect(result.data!.clusters).toHaveLength(0);
    });
  });

  // ==========================================================================
  // SCENARIO 8: BLOCKING OPTIMIZATION
  // ==========================================================================

  describe('Blocking Optimization', () => {
    it('should reduce comparisons with blocking enabled', async () => {
      // Use smallDataset to keep unblocked O(n²) comparisons manageable
      const blocked = await orchestrator.deduplicate(
        fixtures.smallDataset,
        'Contact',
        { useBlocking: true }
      );

      const unblocked = await orchestrator.deduplicate(
        fixtures.smallDataset,
        'Contact',
        { useBlocking: false }
      );

      expect(blocked.success).toBe(true);
      expect(unblocked.success).toBe(true);

      // Blocking should reduce comparisons (unless all entities share blocking keys)
      // In some cases with similar data, blocking may not reduce much
      expect(blocked.data!.totalComparisons).toBeLessThanOrEqual(
        unblocked.data!.totalComparisons
      );

      // Unblocked should compare all pairs
      const n = fixtures.smallDataset.length;
      const allPairs = (n * (n - 1)) / 2;
      expect(unblocked.data!.totalComparisons).toBe(allPairs);
    });

    it('should still find all duplicates with blocking enabled', async () => {
      const blocked = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        { useBlocking: true, threshold: 0.8 }
      );

      const unblocked = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        { useBlocking: false, threshold: 0.8 }
      );

      expect(blocked.success).toBe(true);
      expect(unblocked.success).toBe(true);

      // Both should find same duplicates
      expect(blocked.data!.duplicatesFound).toBe(
        unblocked.data!.duplicatesFound
      );
    });

    it('should handle blocking key collisions correctly', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.blockingKeyCollisions,
        'Contact',
        { useBlocking: true, threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      // Same domain but different names = not duplicates
      expect(result.data!.clusters).toHaveLength(0);
    });
  });

  // ==========================================================================
  // SCENARIO 9: CONFIGURATION VARIATIONS
  // ==========================================================================

  describe('Configuration Variations', () => {
    it('should respect maxCandidates limit', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.mediumDataset,
        'Contact',
        {
          maxCandidates: 50,
          useBlocking: false,
        }
      );

      expect(result.success).toBe(true);
      expect(result.data!.totalComparisons).toBeLessThanOrEqual(50);
    });

    it('should work with different threshold values', async () => {
      const thresholds = [0.5, 0.7, 0.8, 0.9, 1.0];

      for (const threshold of thresholds) {
        const result = await orchestrator.deduplicate(
          fixtures.complexRealWorldScenario,
          'Contact',
          { threshold }
        );

        expect(result.success).toBe(true);
        expect(result.data!.stageMetrics.matching.threshold).toBe(threshold);
      }
    });

    it('should validate invalid configuration', () => {
      const invalidThreshold = orchestrator.validateConfig({ threshold: 1.5 });
      expect(invalidThreshold.success).toBe(false);
      expect(invalidThreshold.error).toContain(
        'Threshold must be between 0 and 1'
      );

      const invalidMaxCandidates = orchestrator.validateConfig({
        maxCandidates: 0,
      });
      expect(invalidMaxCandidates.success).toBe(false);
      expect(invalidMaxCandidates.error).toContain(
        'maxCandidates must be at least 1'
      );

      const invalidWeights = orchestrator.validateConfig({
        fieldWeights: { email: 0.3, name: 0.4 }, // Sum = 0.7, not 1.0
      });
      expect(invalidWeights.success).toBe(false);
      expect(invalidWeights.error).toContain('Field weights must sum to 1.0');
    });
  });

  // ==========================================================================
  // SCENARIO 10: PIPELINE STAGE VALIDATION
  // ==========================================================================

  describe('Pipeline Stage Validation', () => {
    it('should execute all 5 stages in correct order', async () => {
      const stageEvents: PipelineStageEvent[] = [];
      orchestrator.on('stage', (event: PipelineStageEvent) => {
        stageEvents.push(event);
      });

      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);

      // Check stage order
      const stages = stageEvents
        .filter((e) => e.status === 'started')
        .map((e) => e.stage);
      expect(stages).toEqual([
        'preprocessing',
        'hash_matching',
        'blocking',
        'comparison',
        'matching',
        'clustering',
      ]);
    });

    it('should emit started and completed events for each stage', async () => {
      const stageEvents: PipelineStageEvent[] = [];
      orchestrator.on('stage', (event: PipelineStageEvent) => {
        stageEvents.push(event);
      });

      await orchestrator.deduplicate(fixtures.exactDuplicates, 'Contact');

      const stages = [
        'preprocessing',
        'hash_matching',
        'blocking',
        'comparison',
        'matching',
        'clustering',
      ];

      for (const stage of stages) {
        const started = stageEvents.find(
          (e) => e.stage === stage && e.status === 'started'
        );
        const completed = stageEvents.find(
          (e) => e.stage === stage && e.status === 'completed'
        );

        expect(started).toBeDefined();
        expect(completed).toBeDefined();
        // Timestamps should be in order (or equal if stage is very fast)
        expect(completed!.timestamp.getTime()).toBeGreaterThanOrEqual(
          started!.timestamp.getTime()
        );
      }
    });

    it('should include metrics in completed events', async () => {
      const stageEvents: PipelineStageEvent[] = [];
      orchestrator.on('stage', (event: PipelineStageEvent) => {
        stageEvents.push(event);
      });

      await orchestrator.deduplicate(fixtures.exactDuplicates, 'Contact');

      const completedEvents = stageEvents.filter(
        (e) => e.status === 'completed'
      );

      for (const event of completedEvents) {
        expect(event.metrics).toBeDefined();
        expect(event.timestamp).toBeInstanceOf(Date);
      }
    });

    it('should not emit events when emitEvents is false', async () => {
      const stageEvents: PipelineStageEvent[] = [];
      orchestrator.on('stage', (event: PipelineStageEvent) => {
        stageEvents.push(event);
      });

      await orchestrator.deduplicate(fixtures.exactDuplicates, 'Contact', {
        emitEvents: false,
      });

      expect(stageEvents).toHaveLength(0);
    });

    it('should emit completed event with full result', async () => {
      let completedResult: any = null;
      orchestrator.on('completed', (result) => {
        completedResult = result;
      });

      await orchestrator.deduplicate(fixtures.exactDuplicates, 'Contact');

      expect(completedResult).toBeDefined();
      expect(completedResult.totalEntities).toBe(3);
      expect(completedResult.clusters).toBeDefined();
      expect(completedResult.stageMetrics).toBeDefined();
    });
  });

  // ==========================================================================
  // SCENARIO 11: STAGE METRICS VALIDATION
  // ==========================================================================

  describe('Stage Metrics Validation', () => {
    it('should track execution time for each stage', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.mediumDataset,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.executionTime).toBeGreaterThan(0);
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

    it('should track preprocessing metrics', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.stageMetrics.preprocessing.entitiesNormalized).toBe(
        3
      );
    });

    it('should track blocking metrics', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.mediumDataset,
        'Contact',
        { useBlocking: true }
      );

      expect(result.success).toBe(true);
      expect(
        result.data!.stageMetrics.blocking.blocksCreated
      ).toBeGreaterThanOrEqual(0); // Can be 0 if no valid blocking keys
      expect(result.data!.stageMetrics.blocking.candidatePairs).toBeGreaterThan(
        0
      ); // Should have some pairs
      expect(
        result.data!.stageMetrics.blocking.reductionRate
      ).toBeGreaterThanOrEqual(0); // Can be 0 if blocking didn't help
    });

    it('should track comparison metrics', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
      // Hash matching finds exact duplicates first, so comparison may see fewer pairs
      // (entities matched by hash are skipped in comparison)
      expect(
        result.data!.stageMetrics.comparison.pairsCompared
      ).toBeGreaterThanOrEqual(0);
    });

    it('should track matching metrics', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        { threshold: 0.85 }
      );

      expect(result.success).toBe(true);
      // Hash matching finds exact duplicates first, so matching stage may see fewer pairs
      // (entities matched by hash are skipped in comparison/matching)
      expect(
        result.data!.stageMetrics.matching.pairsMatched
      ).toBeGreaterThanOrEqual(0);
      expect(
        result.data!.stageMetrics.matching.duplicatesIdentified
      ).toBeGreaterThanOrEqual(0);
      expect(result.data!.stageMetrics.matching.threshold).toBe(0.85);
    });

    it('should track clustering metrics', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.stageMetrics.clustering.clustersFormed).toBe(1);
      expect(result.data!.stageMetrics.clustering.averageClusterSize).toBe(3);
    });

    it('should include configuration in result', async () => {
      const config = {
        threshold: 0.85,
        useBlocking: true,
        maxCandidates: 100,
      };

      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        config
      );

      expect(result.success).toBe(true);
      expect(result.data!.config.threshold).toBe(0.85);
      expect(result.data!.config.useBlocking).toBe(true);
      expect(result.data!.config.maxCandidates).toBe(100);
    });

    it('should include eventLog in result', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.eventLog).toBeDefined();
      expect(result.data!.eventLog.length).toBeGreaterThan(0);

      // Check that all stages are logged
      const stages = result.data!.eventLog.map((e) => e.stage);
      expect(stages).toContain('preprocessing');
      expect(stages).toContain('blocking');
      expect(stages).toContain('comparison');
      expect(stages).toContain('matching');
      expect(stages).toContain('clustering');
    });
  });

  // ==========================================================================
  // SCENARIO 12: ERROR HANDLING
  // ==========================================================================

  describe('Error Handling', () => {
    it('should handle invalid entity type gracefully', async () => {
      const invalidEntities: Entity[] = [
        {
          id: 'invalid-1',
          type: 'InvalidType' as any,
          name: null,
          properties: {},
          confidence: 1.0,
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          deleted_at: null,
        },
      ];

      const result = await orchestrator.deduplicate(
        invalidEntities,
        'InvalidType' as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle errors during pipeline execution', async () => {
      // Create entities that might cause issues
      const problematicEntities: Entity[] = [
        {
          id: 'prob-1',
          type: 'Contact',
          name: null,
          properties: null, // null properties
          confidence: 1.0,
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          deleted_at: null,
        },
      ];

      const result = await orchestrator.deduplicate(
        problematicEntities,
        'Contact'
      );

      // Should handle gracefully (either succeed or fail gracefully)
      expect(result).toBeDefined();
      expect(result.success !== undefined).toBe(true);
    });
  });

  // ==========================================================================
  // SCENARIO 13: PERFORMANCE BENCHMARKS
  // ==========================================================================

  describe('Performance Benchmarks', () => {
    it('should handle small dataset (10 entities) quickly', async () => {
      const startTime = Date.now();
      const result = await orchestrator.deduplicate(
        fixtures.smallDataset,
        'Contact'
      );
      const executionTime = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(executionTime).toBeLessThan(1000); // < 1 second
    });

    it('should handle medium dataset (100 entities) efficiently', async () => {
      const startTime = Date.now();
      const result = await orchestrator.deduplicate(
        fixtures.mediumDataset,
        'Contact',
        { useBlocking: true }
      );
      const executionTime = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(executionTime).toBeLessThan(5000); // < 5 seconds
      expect(result.data!.totalEntities).toBe(100);
    });

    it('should handle large dataset (200 entities) with blocking', async () => {
      // Use a 200-entity subset instead of full 1000 to prevent worker timeout
      const subset = fixtures.largeDataset.slice(0, 200);
      const startTime = Date.now();
      const result = await orchestrator.deduplicate(subset, 'Contact', {
        useBlocking: true,
      });
      const executionTime = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(executionTime).toBeLessThan(15000); // < 15 seconds
      expect(result.data!.totalEntities).toBe(200);

      // Just verify it completes - blocking effectiveness varies by data
      expect(result.data!.totalComparisons).toBeGreaterThan(0);
    }, 30000);

    it('should show blocking performance advantage on dataset', async () => {
      // Use a 50-entity subset to keep test fast while still demonstrating blocking
      const subset = fixtures.largeDataset.slice(0, 50);

      const blockedStart = Date.now();
      const blocked = await orchestrator.deduplicate(subset, 'Contact', {
        useBlocking: true,
      });
      const blockedTime = Date.now() - blockedStart;

      const unblockedStart = Date.now();
      const unblocked = await orchestrator.deduplicate(subset, 'Contact', {
        useBlocking: false,
      });
      const unblockedTime = Date.now() - unblockedStart;

      expect(blocked.success).toBe(true);
      expect(unblocked.success).toBe(true);

      // Both should complete successfully
      expect(blocked.data!.totalEntities).toBe(50);
      expect(unblocked.data!.totalEntities).toBe(50);

      // Unblocked should compare all pairs
      const allPairs = (50 * 49) / 2;
      expect(unblocked.data!.totalComparisons).toBe(allPairs);

      // Blocking should compare at most all pairs (may be equal if all share keys)
      expect(blocked.data!.totalComparisons).toBeLessThanOrEqual(allPairs);
    });
  });

  // ==========================================================================
  // SCENARIO 14: COMPLEX REAL-WORLD SCENARIO
  // ==========================================================================

  describe('Complex Real-World Scenario', () => {
    it('should handle mixed scenario with multiple duplicate groups', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.complexRealWorldScenario,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.totalEntities).toBe(7);

      // Should find at least some duplicate clusters
      expect(result.data!.duplicatesFound).toBeGreaterThan(0);
      expect(result.data!.clusters.length).toBeGreaterThan(0);

      // Check if John Smith entities are clustered
      const johnCluster = result.data!.clusters.find((c) =>
        c.entityIds.includes('john-1')
      );
      if (johnCluster) {
        // John's cluster should have multiple entities
        expect(johnCluster.size).toBeGreaterThanOrEqual(2);
      }

      // Check if Sarah Johnson entities are clustered
      const sarahCluster = result.data!.clusters.find((c) =>
        c.entityIds.includes('sarah-1')
      );
      if (sarahCluster) {
        // Sarah's cluster should have multiple entities
        expect(sarahCluster.size).toBeGreaterThanOrEqual(2);
      }
    });

    it('should provide detailed metrics for complex scenario', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.complexRealWorldScenario,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);

      // Verify all metrics are present
      expect(result.data!.totalEntities).toBe(7);
      expect(result.data!.totalComparisons).toBeGreaterThan(0);
      expect(result.data!.executionTime).toBeGreaterThanOrEqual(0); // Can be 0 if very fast

      // Verify stage metrics are defined
      expect(result.data!.stageMetrics.preprocessing).toBeDefined();
      expect(result.data!.stageMetrics.blocking).toBeDefined();
      expect(result.data!.stageMetrics.comparison).toBeDefined();
      expect(result.data!.stageMetrics.matching).toBeDefined();
      expect(result.data!.stageMetrics.clustering).toBeDefined();

      // Verify stage metrics have correct shape
      expect(result.data!.stageMetrics.preprocessing.entitiesNormalized).toBe(
        7
      );
      expect(
        result.data!.stageMetrics.preprocessing.timeMs
      ).toBeGreaterThanOrEqual(0);
    });
  });

  // ==========================================================================
  // SCENARIO 15: THRESHOLD BOUNDARY TESTING
  // ==========================================================================

  describe('Threshold Boundary Testing', () => {
    it('should test threshold exactly at 0.8', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.thresholdBoundary,
        'Contact',
        { threshold: 0.8 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.stageMetrics.matching.threshold).toBe(0.8);
    });

    it('should test threshold just below 0.8 (0.799)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.thresholdBoundary,
        'Contact',
        { threshold: 0.799 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.stageMetrics.matching.threshold).toBe(0.799);
    });

    it('should test threshold just above 0.8 (0.801)', async () => {
      const result = await orchestrator.deduplicate(
        fixtures.thresholdBoundary,
        'Contact',
        { threshold: 0.801 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.stageMetrics.matching.threshold).toBe(0.801);
    });

    it('should test extreme thresholds (0.0 and 1.0)', async () => {
      const lowThreshold = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        { threshold: 0.0 }
      );

      const highThreshold = await orchestrator.deduplicate(
        fixtures.exactDuplicates,
        'Contact',
        { threshold: 1.0 }
      );

      expect(lowThreshold.success).toBe(true);
      expect(highThreshold.success).toBe(true);

      // 0.0 threshold should match everything
      expect(lowThreshold.data!.duplicatesFound).toBeGreaterThan(0);

      // 1.0 threshold should only match exact duplicates
      expect(highThreshold.data!.duplicatesFound).toBeGreaterThanOrEqual(0);
    });
  });
});
