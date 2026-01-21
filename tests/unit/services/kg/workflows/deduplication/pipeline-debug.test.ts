/**
 * Debug test to trace the full deduplication pipeline with real database entity structures
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import { PreprocessingService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/PreprocessingService';
import { BlockingService } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/BlockingService';
import type { Entity } from '../../../../../../src/types/kg';

describe('Pipeline Debug', () => {
  // Exact data structure as it would come from the database after hydration
  // RowTransformers.rowToEntity() parses the JSON, so properties is an object
  const rogerFederer1: Entity = {
    id: 'be210680-7504-41d5-8608-57e204f34669',
    type: 'Contact',
    name: 'Roger Federer',
    properties: {
      first_name: 'Roger',
      last_name: 'Federer',
      emails: [],
      phones: [],
      title: '',
      company: '',
      notes: '',
      meeting_ids: [],
    },
    is_current: 1,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  } as Entity;

  const rogerFederer2: Entity = {
    id: 'd4412ed9-25e1-4265-9034-d5eedaf1913c',
    type: 'Contact',
    name: 'Roger Federer',
    properties: {
      first_name: 'Roger',
      last_name: 'Federer',
      emails: [{ address: 'roger@rolex.com', is_primary: true, type: 'work' }],
      phones: [],
      title: '',
      company: 'Rolex',
      notes: '',
      meeting_ids: [],
    },
    is_current: 1,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  } as Entity;

  describe('Stage 1: PreprocessingService', () => {
    it('should generate blocking keys for both Roger Federers', () => {
      const contactStrategy = new ContactDeduplicationStrategy();
      const companyStrategy = new CompanyDeduplicationStrategy();
      const preprocessingService = new PreprocessingService(contactStrategy, companyStrategy);

      const result = preprocessingService.batchNormalize([rogerFederer1, rogerFederer2], 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);

      console.log('\n=== PREPROCESSING STAGE ===');
      for (const normalized of result.data!) {
        console.log(`Entity ${normalized.id.slice(0, 8)}:`);
        console.log('  - blockingKeys:', normalized.blockingKeys);
        console.log('  - normalizedFields:', normalized.normalizedFields);
      }

      // Both should have lastname_initial:f
      expect(result.data![0].blockingKeys).toContain('lastname_initial:f');
      expect(result.data![1].blockingKeys).toContain('lastname_initial:f');
    });
  });

  describe('Stage 2: BlockingService', () => {
    it('should create blocks with both Roger Federers in the same block', () => {
      const contactStrategy = new ContactDeduplicationStrategy();
      const companyStrategy = new CompanyDeduplicationStrategy();
      const preprocessingService = new PreprocessingService(contactStrategy, companyStrategy);
      const blockingService = new BlockingService();

      // Normalize first
      const normalizedResult = preprocessingService.batchNormalize([rogerFederer1, rogerFederer2], 'Contact');
      expect(normalizedResult.success).toBe(true);

      // Create blocks
      const blocksResult = blockingService.createBlocks(normalizedResult.data!);
      expect(blocksResult.success).toBe(true);

      console.log('\n=== BLOCKING STAGE ===');
      console.log('Blocks created:', blocksResult.data!.size);
      for (const [key, entities] of blocksResult.data!.entries()) {
        console.log(`Block "${key}": ${entities.length} entities`);
        entities.forEach((e) => console.log(`  - ${e.id.slice(0, 8)}`));
      }

      // Should have at least one block with both entities
      const lastnameBlock = blocksResult.data!.get('lastname_initial:f');
      expect(lastnameBlock).toBeDefined();
      expect(lastnameBlock!.length).toBe(2);
    });

    it('should generate candidate pairs from blocks', () => {
      const contactStrategy = new ContactDeduplicationStrategy();
      const companyStrategy = new CompanyDeduplicationStrategy();
      const preprocessingService = new PreprocessingService(contactStrategy, companyStrategy);
      const blockingService = new BlockingService();

      // Normalize first
      const normalizedResult = preprocessingService.batchNormalize([rogerFederer1, rogerFederer2], 'Contact');
      expect(normalizedResult.success).toBe(true);

      // Create blocks
      const blocksResult = blockingService.createBlocks(normalizedResult.data!);
      expect(blocksResult.success).toBe(true);

      // Generate candidate pairs
      const pairsResult = blockingService.getCandidatePairs(blocksResult.data!);
      expect(pairsResult.success).toBe(true);

      console.log('\n=== CANDIDATE PAIRS ===');
      console.log('Total candidate pairs:', pairsResult.data!.length);
      for (const [e1, e2] of pairsResult.data!) {
        console.log(`Pair: ${e1.id.slice(0, 8)} <-> ${e2.id.slice(0, 8)}`);
      }

      // Should have at least one pair
      expect(pairsResult.data!.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Full Pipeline Simulation', () => {
    it('should detect Roger Federers as duplicates', () => {
      const strategy = new ContactDeduplicationStrategy();

      // Calculate similarity directly
      const similarity = strategy.calculateSimilarity(rogerFederer1, rogerFederer2);

      console.log('\n=== SIMILARITY SCORE ===');
      console.log('Overall:', similarity.overall);
      console.log('Field scores:', similarity.fieldScores);

      // Should be high similarity (same first/last name)
      expect(similarity.overall).toBeGreaterThan(0.7);
    });
  });
});
