/**
 * BlockingService Tests (TDD - Phase 2.2)
 *
 * Tests written BEFORE implementation to follow strict TDD methodology.
 * BlockingService partitions entities into blocks for efficient comparison.
 *
 * Performance goal: Reduce 10,000 entities from 50M comparisons to ~50K (99% reduction)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { BlockingService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/BlockingService';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';

describe('BlockingService - TDD', () => {
  let blockingService: BlockingService;

  beforeEach(() => {
    blockingService = new BlockingService();
  });

  describe('Block creation', () => {
    it('should create blocks from normalized entities', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: { email: 'john@example.com' },
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
        {
          id: 'contact-2',
          type: 'Contact',
          normalizedFields: { email: 'jane@example.com' },
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.size).toBe(1); // One block for "email_domain:example.com"
      expect(result.data!.get('email_domain:example.com')?.length).toBe(2);
    });

    it('should handle multiple blocking keys per entity', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {
            email: 'john@example.com',
            phone: '555-123-4567',
          },
          blockingKeys: ['email_domain:example.com', 'phone_area:555'],
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      // Entity should appear in both blocks
      expect(result.data!.has('email_domain:example.com')).toBe(true);
      expect(result.data!.has('phone_area:555')).toBe(true);
    });

    it('should create separate blocks for different keys', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: { email: 'john@example.com' },
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
        {
          id: 'contact-2',
          type: 'Contact',
          normalizedFields: { email: 'jane@gmail.com' },
          blockingKeys: ['email_domain:gmail.com'],
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      expect(result.data!.size).toBe(2); // Two separate blocks
      expect(result.data!.get('email_domain:example.com')?.length).toBe(1);
      expect(result.data!.get('email_domain:gmail.com')?.length).toBe(1);
    });

    it('should handle empty entity array', () => {
      const result = blockingService.createBlocks([]);

      expect(result.success).toBe(true);
      expect(result.data!.size).toBe(0);
    });

    it('should handle entity with no blocking keys', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: [],
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      // Should still succeed, but entity won't be in any block
      expect(result.data!.size).toBe(0);
    });

    it('should handle large number of entities efficiently', () => {
      // Create 1000 entities with same blocking key
      const entities: NormalizedEntity[] = Array.from(
        { length: 1000 },
        (_, i) => ({
          id: `contact-${i}`,
          type: 'Contact' as const,
          normalizedFields: { email: `user${i}@example.com` },
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        })
      );

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      expect(result.data!.get('email_domain:example.com')?.length).toBe(1000);
    });
  });

  describe('Candidate pair generation', () => {
    it('emits selective-block candidates before pairs from broad blocks', () => {
      const a: NormalizedEntity = {
        id: 'contact-a',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: ['lastname_initial:l', 'email_domain:rare.example'],
        originalEntity: {} as any,
      };
      const b: NormalizedEntity = {
        id: 'contact-b',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: ['lastname_initial:l', 'email_domain:rare.example'],
        originalEntity: {} as any,
      };
      const c: NormalizedEntity = {
        id: 'contact-c',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: ['lastname_initial:l'],
        originalEntity: {} as any,
      };
      const d: NormalizedEntity = {
        id: 'contact-d',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: ['lastname_initial:l'],
        originalEntity: {} as any,
      };
      const blocks = new Map<string, NormalizedEntity[]>([
        ['lastname_initial:l', [a, b, c, d]],
        ['email_domain:rare.example', [a, b]],
      ]);

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      expect(result.data![0].map((entity) => entity.id)).toEqual([
        'contact-a',
        'contact-b',
      ]);
      expect(result.data).toHaveLength(6);
    });

    it('should generate pairs from blocks', () => {
      const blocks = new Map<string, NormalizedEntity[]>();
      blocks.set('email_domain:example.com', [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: { email: 'john@example.com' },
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
        {
          id: 'contact-2',
          type: 'Contact',
          normalizedFields: { email: 'jane@example.com' },
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
      ]);

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1); // One pair: (contact-1, contact-2)
      expect(result.data![0][0].id).toBe('contact-1');
      expect(result.data![0][1].id).toBe('contact-2');
    });

    it('should generate all pairs within a block', () => {
      const blocks = new Map<string, NormalizedEntity[]>();
      blocks.set('email_domain:example.com', [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
        {
          id: 'contact-2',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
        {
          id: 'contact-3',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
      ]);

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      // 3 entities should generate 3 pairs: (1,2), (1,3), (2,3)
      expect(result.data!.length).toBe(3);
    });

    it('should not generate duplicate pairs', () => {
      // Entity in multiple blocks should not create duplicate pairs
      const blocks = new Map<string, NormalizedEntity[]>();
      const entity1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: ['email_domain:example.com', 'phone_area:555'],
        originalEntity: {} as any,
      };
      const entity2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: ['email_domain:example.com', 'phone_area:555'],
        originalEntity: {} as any,
      };

      // Both entities in both blocks
      blocks.set('email_domain:example.com', [entity1, entity2]);
      blocks.set('phone_area:555', [entity1, entity2]);

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      // Should only have 1 pair (not 2), despite appearing in 2 blocks
      expect(result.data!.length).toBe(1);
    });

    it('should handle empty blocks map', () => {
      const blocks = new Map<string, NormalizedEntity[]>();

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(0);
    });

    it('should skip blocks with single entity', () => {
      const blocks = new Map<string, NormalizedEntity[]>();
      blocks.set('email_domain:example.com', [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
      ]);

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      // Single entity can't form a pair with itself
      expect(result.data!.length).toBe(0);
    });

    it('should handle large blocks efficiently', () => {
      // 100 entities in one block = 4,950 pairs
      const blocks = new Map<string, NormalizedEntity[]>();
      const entities: NormalizedEntity[] = Array.from(
        { length: 100 },
        (_, i) => ({
          id: `contact-${i}`,
          type: 'Contact' as const,
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        })
      );
      blocks.set('email_domain:example.com', entities);

      const result = blockingService.getCandidatePairs(blocks);

      expect(result.success).toBe(true);
      // n(n-1)/2 = 100*99/2 = 4950 pairs
      expect(result.data!.length).toBe(4950);
    });
  });

  describe('Performance metrics', () => {
    it('should calculate blocking reduction correctly', () => {
      // 1000 entities, all in same block
      // Without blocking: 1000*999/2 = 499,500 comparisons
      // With blocking: same (worst case)
      const entities: NormalizedEntity[] = Array.from(
        { length: 1000 },
        (_, i) => ({
          id: `contact-${i}`,
          type: 'Contact' as const,
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        })
      );

      const blocks = blockingService.createBlocks(entities);
      const pairs = blockingService.getCandidatePairs(blocks.data!);

      expect(pairs.data!.length).toBe(499500);
    });

    it('should demonstrate blocking effectiveness', () => {
      // 1000 entities, split into 10 blocks of 100 each
      // Without blocking: 1000*999/2 = 499,500 comparisons
      // With blocking: 10 * (100*99/2) = 49,500 comparisons (90% reduction)
      const entities: NormalizedEntity[] = Array.from(
        { length: 1000 },
        (_, i) => ({
          id: `contact-${i}`,
          type: 'Contact' as const,
          normalizedFields: {},
          blockingKeys: [`email_domain:example${Math.floor(i / 100)}.com`],
          originalEntity: {} as any,
        })
      );

      const blocks = blockingService.createBlocks(entities);
      const pairs = blockingService.getCandidatePairs(blocks.data!);

      expect(blocks.data!.size).toBe(10); // 10 blocks
      expect(pairs.data!.length).toBe(49500); // 90% reduction
    });
  });

  describe('Edge cases', () => {
    it('should handle entities with duplicate blocking keys', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: [
            'email_domain:example.com',
            'email_domain:example.com',
          ], // Duplicate
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      // Should handle duplicates gracefully (only add once per block)
      expect(result.data!.get('email_domain:example.com')?.length).toBe(1);
    });

    it('should handle special characters in blocking keys', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:café.com'],
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      expect(result.data!.has('email_domain:café.com')).toBe(true);
    });

    it('should preserve entity order in blocks', () => {
      const entities: NormalizedEntity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
        {
          id: 'contact-2',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: ['email_domain:example.com'],
          originalEntity: {} as any,
        },
      ];

      const result = blockingService.createBlocks(entities);

      expect(result.success).toBe(true);
      const block = result.data!.get('email_domain:example.com')!;
      expect(block[0].id).toBe('contact-1');
      expect(block[1].id).toBe('contact-2');
    });
  });
});
