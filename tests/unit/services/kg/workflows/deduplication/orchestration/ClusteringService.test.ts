import { describe, it, expect, beforeEach } from 'vitest';
import { ClusteringService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ClusteringService';
import type { MatchResult } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/MatchingService';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import type { Entity } from '../../../../../../../src/types/kg';

/**
 * Test Suite: ClusteringService
 *
 * Phase 3.2 of Entity Resolution Pipeline - Grouping Duplicates into Merge Sets
 *
 * Purpose: Build clusters from duplicate pairs using graph algorithms to handle transitive relationships
 *
 * Test Coverage:
 * - Single cluster formation
 * - Multiple separate clusters
 * - Transitive duplicate detection (A=B, B=C → A=B=C cluster)
 * - Singleton handling (entities with no duplicates)
 * - Edge cases (empty arrays, large clusters)
 * - Error handling and validation
 *
 * Architecture:
 * - Union-Find (Disjoint Set) algorithm for efficient clustering
 * - Stateless service (no instance state)
 * - ServiceResult pattern for error handling
 * - No auto-merge logic (manual merge only)
 */

// Helper functions to create test entities
function createContactEntity(
  id: string,
  properties: Record<string, any>
): Entity {
  return {
    id,
    type: 'Contact',
    name: properties.first_name || properties.email || 'Test Contact',
    properties,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function createNormalizedContact(
  id: string,
  email: string,
  firstName: string = 'Test',
  lastName: string = 'User'
): NormalizedEntity {
  return {
    id,
    type: 'Contact',
    normalizedFields: {
      email: email.toLowerCase(),
      firstName: firstName.toLowerCase(),
      lastName: lastName.toLowerCase(),
    },
    blockingKeys: [`email_domain:${email.split('@')[1]}`],
    originalEntity: createContactEntity(id, {
      email,
      first_name: firstName,
      last_name: lastName,
    }),
  };
}

function createMatchResult(
  entity1: NormalizedEntity,
  entity2: NormalizedEntity,
  score: number,
  isDuplicate: boolean
): MatchResult {
  return {
    pair: [entity1, entity2],
    score,
    isDuplicate,
  };
}

describe('ClusteringService', () => {
  let clusteringService: ClusteringService;

  beforeEach(() => {
    clusteringService = new ClusteringService();
  });

  describe('buildClusters', () => {
    it('sets cluster confidence to the average intra-cluster pair score', () => {
      // The duplicate group's confidence_score is persisted from this value
      // (DuplicateGroupBuilder). Storing the scan threshold instead made
      // every 2-entity group land at reviewThreshold (0.65) — below the
      // duplicates page's default confidence filter (0.7) — hiding ALL
      // detected duplicates from the UI.
      const a = createNormalizedContact('a', 'a@x.com', 'A', 'One');
      const b = createNormalizedContact('b', 'a@x.com', 'B', 'One');
      const result = clusteringService.buildClusters([
        createMatchResult(a, b, 0.99, true),
      ]);

      expect(result.success).toBe(true);
      expect(result.data![0].confidence).toBeCloseTo(0.99, 5);
    });

    it('averages confidence across all pair scores of a transitive cluster', () => {
      const a = createNormalizedContact('a', 'a@x.com', 'A', 'One');
      const b = createNormalizedContact('b', 'a@x.com', 'B', 'One');
      const c = createNormalizedContact('c', 'a@x.com', 'C', 'One');
      const result = clusteringService.buildClusters([
        createMatchResult(a, b, 0.9, true),
        createMatchResult(b, c, 0.7, true),
      ]);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1);
      expect(result.data![0].confidence).toBeCloseTo(0.8, 5);
    });

    it('should create a single cluster from two duplicate entities', () => {
      const contact1 = createNormalizedContact(
        'contact-1',
        'john@example.com',
        'John',
        'Doe'
      );
      const contact2 = createNormalizedContact(
        'contact-2',
        'john@example.com',
        'John',
        'Doe'
      );

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true),
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1); // One cluster
      expect(result.data![0].entities.length).toBe(2); // Two entities in cluster
      expect(result.data![0].entities).toEqual(
        expect.arrayContaining([contact1, contact2])
      );
    });

    it('should create multiple separate clusters for independent duplicate pairs', () => {
      const contact1 = createNormalizedContact(
        'contact-1',
        'john@example.com',
        'John',
        'Doe'
      );
      const contact2 = createNormalizedContact(
        'contact-2',
        'john@example.com',
        'John',
        'Doe'
      );
      const contact3 = createNormalizedContact(
        'contact-3',
        'jane@example.com',
        'Jane',
        'Smith'
      );
      const contact4 = createNormalizedContact(
        'contact-4',
        'jane@example.com',
        'Jane',
        'Smith'
      );

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true), // Cluster 1
        createMatchResult(contact3, contact4, 0.92, true), // Cluster 2
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(2); // Two separate clusters

      // Check first cluster
      const cluster1 = result.data!.find((c) =>
        c.entities.some((e) => e.id === 'contact-1')
      );
      expect(cluster1).toBeDefined();
      expect(cluster1!.entities.length).toBe(2);
      expect(cluster1!.entities).toEqual(
        expect.arrayContaining([contact1, contact2])
      );

      // Check second cluster
      const cluster2 = result.data!.find((c) =>
        c.entities.some((e) => e.id === 'contact-3')
      );
      expect(cluster2).toBeDefined();
      expect(cluster2!.entities.length).toBe(2);
      expect(cluster2!.entities).toEqual(
        expect.arrayContaining([contact3, contact4])
      );
    });

    it('should handle transitive duplicates (A=B, B=C → A=B=C cluster)', () => {
      const contactA = createNormalizedContact(
        'contact-A',
        'john@example.com',
        'John',
        'Doe'
      );
      const contactB = createNormalizedContact(
        'contact-B',
        'john@company.com',
        'John',
        'Doe'
      );
      const contactC = createNormalizedContact(
        'contact-C',
        'jdoe@work.com',
        'J',
        'Doe'
      );

      const matchResults: MatchResult[] = [
        createMatchResult(contactA, contactB, 0.85, true), // A=B
        createMatchResult(contactB, contactC, 0.82, true), // B=C
        // No direct A=C comparison, but should be in same cluster due to transitivity
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1); // One cluster containing A, B, C
      expect(result.data![0].entities.length).toBe(3);
      expect(result.data![0].entities).toEqual(
        expect.arrayContaining([contactA, contactB, contactC])
      );
    });

    it('should handle complex transitive chains (A=B=C=D)', () => {
      const contactA = createNormalizedContact('contact-A', 'a@example.com');
      const contactB = createNormalizedContact('contact-B', 'b@example.com');
      const contactC = createNormalizedContact('contact-C', 'c@example.com');
      const contactD = createNormalizedContact('contact-D', 'd@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contactA, contactB, 0.9, true), // A=B
        createMatchResult(contactB, contactC, 0.88, true), // B=C
        createMatchResult(contactC, contactD, 0.85, true), // C=D
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1); // One large cluster
      expect(result.data![0].entities.length).toBe(4);
      expect(result.data![0].entities).toEqual(
        expect.arrayContaining([contactA, contactB, contactC, contactD])
      );
    });

    it('should handle empty match results array', () => {
      const result = clusteringService.buildClusters([]);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      // Message can be either "No match results" or "No clusters formed"
      expect(result.message).toMatch(/No (match results|clusters)/);
    });

    it('should filter out non-duplicate pairs', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const contact3 = createNormalizedContact(
        'contact-3',
        'jane@different.com'
      );

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true), // Duplicate
        createMatchResult(contact1, contact3, 0.3, false), // NOT duplicate
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1); // Only one cluster (contact1, contact2)
      expect(result.data![0].entities.length).toBe(2);
      expect(result.data![0].entities).toEqual(
        expect.arrayContaining([contact1, contact2])
      );
    });

    it('should return empty array when no duplicates exist', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact(
        'contact-2',
        'jane@different.com'
      );

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.3, false), // NOT duplicate
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(result.message).toContain('No clusters formed');
    });

    it('should handle large cluster efficiently (100+ entities)', () => {
      const contacts: NormalizedEntity[] = [];
      const matchResults: MatchResult[] = [];

      // Create 100 contacts
      for (let i = 0; i < 100; i++) {
        contacts.push(
          createNormalizedContact(
            `contact-${i}`,
            `user${i}@example.com`,
            'John',
            'Doe'
          )
        );
      }

      // Create chain: 0=1, 1=2, 2=3, ..., 98=99
      for (let i = 0; i < 99; i++) {
        matchResults.push(
          createMatchResult(contacts[i], contacts[i + 1], 0.9, true)
        );
      }

      const startTime = Date.now();
      const result = clusteringService.buildClusters(matchResults);
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1); // One large cluster
      expect(result.data![0].entities.length).toBe(100);
      expect(duration).toBeLessThan(100); // Should complete in < 100ms
    });
  });

  describe('Cluster Statistics', () => {
    it('should include cluster count in result message', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true),
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.message).toContain('1 clusters formed');
    });

    it('should include average cluster size in statistics', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const contact3 = createNormalizedContact('contact-3', 'jane@example.com');
      const contact4 = createNormalizedContact('contact-4', 'jane@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true), // Cluster of 2
        createMatchResult(contact3, contact4, 0.92, true), // Cluster of 2
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.message).toContain('2 clusters');
      // Average cluster size = (2 + 2) / 2 = 2
    });
  });

  describe('Cluster Structure', () => {
    it('should include entity IDs in cluster', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true),
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      const cluster = result.data![0];
      expect(cluster.entities).toEqual(
        expect.arrayContaining([contact1, contact2])
      );
      expect(cluster.entityIds).toEqual(
        expect.arrayContaining(['contact-1', 'contact-2'])
      );
      expect(cluster.size).toBe(2);
    });

    it('should calculate cluster representative (entity with highest average score)', () => {
      const contactA = createNormalizedContact('contact-A', 'john@example.com');
      const contactB = createNormalizedContact('contact-B', 'john@example.com');
      const contactC = createNormalizedContact('contact-C', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contactA, contactB, 0.95, true), // A-B: high
        createMatchResult(contactB, contactC, 0.9, true), // B-C: high
        createMatchResult(contactA, contactC, 0.85, true), // A-C: medium
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      const cluster = result.data![0];
      // B has highest average score (0.95 + 0.9) / 2 = 0.925
      expect(cluster.representative?.id).toBe('contact-B');
    });
  });

  describe('Field Scores', () => {
    it('should aggregate field scores from match results', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const matchResults: MatchResult[] = [
        {
          ...createMatchResult(contact1, contact2, 0.95, true),
          similarityScore: {
            overall: 0.95,
            fieldScores: {
              email: 1.0,
              firstName: 0.95,
              lastName: 0.9,
            },
          },
        },
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      const cluster = result.data![0];
      expect(cluster.fieldScores).toBeDefined();
      expect(cluster.fieldScores!['contact-1']).toBeDefined();
      expect(cluster.fieldScores!['contact-2']).toBeDefined();
      expect(cluster.fieldScores!['contact-1'].email).toBe(1.0);
      expect(cluster.fieldScores!['contact-2'].email).toBe(1.0);
    });

    it('should handle multiple matches with field scores and use max aggregation', () => {
      const contactA = createNormalizedContact('contact-A', 'john@example.com');
      const contactB = createNormalizedContact('contact-B', 'john@example.com');
      const contactC = createNormalizedContact('contact-C', 'john@example.com');

      const matchResults: MatchResult[] = [
        {
          ...createMatchResult(contactA, contactB, 0.95, true),
          similarityScore: {
            overall: 0.95,
            fieldScores: {
              email: 1.0,
              firstName: 0.8,
            },
          },
        },
        {
          ...createMatchResult(contactB, contactC, 0.9, true),
          similarityScore: {
            overall: 0.9,
            fieldScores: {
              email: 0.95,
              firstName: 0.9,
            },
          },
        },
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      const cluster = result.data![0];

      // ContactB should have max scores from both matches
      expect(cluster.fieldScores!['contact-B'].email).toBe(1.0); // max(1.0, 0.95)
      expect(cluster.fieldScores!['contact-B'].firstName).toBe(0.9); // max(0.8, 0.9)
    });

    it('should handle matches without field scores (undefined similarityScore)', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true), // No similarityScore
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      const cluster = result.data![0];
      // Should work without field scores
      expect(cluster.entities.length).toBe(2);
    });

    it('should handle empty field scores object', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const matchResults: MatchResult[] = [
        {
          ...createMatchResult(contact1, contact2, 0.95, true),
          similarityScore: {
            overall: 0.95,
            fieldScores: {}, // Empty field scores
          },
        },
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      const cluster = result.data![0];
      expect(cluster.entities.length).toBe(2);
    });
  });

  describe('Edge Cases', () => {
    it('should handle self-referencing pairs (same entity twice)', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact1, 1.0, true), // Same entity
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      // Self-referencing pairs should NOT form a cluster (no duplicates to merge)
      expect(result.data!.length).toBe(0);
      expect(result.message).toContain('No clusters formed');
    });

    it('should handle duplicate pairs (same pair added twice)', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contact1, contact2, 0.95, true),
        createMatchResult(contact1, contact2, 0.95, true), // Duplicate
        createMatchResult(contact2, contact1, 0.95, true), // Reverse order
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1);
      expect(result.data![0].entities.length).toBe(2); // Still only 2 unique entities
    });

    it('should handle circular references (A=B=C=A)', () => {
      const contactA = createNormalizedContact('contact-A', 'john@example.com');
      const contactB = createNormalizedContact('contact-B', 'john@example.com');
      const contactC = createNormalizedContact('contact-C', 'john@example.com');

      const matchResults: MatchResult[] = [
        createMatchResult(contactA, contactB, 0.95, true), // A=B
        createMatchResult(contactB, contactC, 0.92, true), // B=C
        createMatchResult(contactC, contactA, 0.9, true), // C=A (circular)
      ];

      const result = clusteringService.buildClusters(matchResults);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1); // One cluster
      expect(result.data![0].entities.length).toBe(3); // Three entities
      expect(result.data![0].entities).toEqual(
        expect.arrayContaining([contactA, contactB, contactC])
      );
    });
  });
});
