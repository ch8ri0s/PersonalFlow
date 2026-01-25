/**
 * UnionFind Unit Tests
 *
 * Tests for the Union-Find (Disjoint Set Union) data structure
 * used for transitive closure clustering in deduplication.
 *
 * @see FR-034: Transitive duplicate clustering using Union-Find
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { UnionFind } from '../../../../../../../src/services/kg/workflows/deduplication/clustering/UnionFind';

describe('UnionFind', () => {
  let unionFind: UnionFind;

  beforeEach(() => {
    unionFind = new UnionFind();
  });

  describe('Basic Operations', () => {
    it('should create an empty union-find structure', () => {
      expect(unionFind.getClusterCount()).toBe(0);
      expect(unionFind.getAllClusters()).toEqual([]);
    });

    it('should add single elements as their own cluster', () => {
      unionFind.add('A');
      unionFind.add('B');
      unionFind.add('C');

      expect(unionFind.getClusterCount()).toBe(3);
      expect(unionFind.find('A')).toBe('A');
      expect(unionFind.find('B')).toBe('B');
      expect(unionFind.find('C')).toBe('C');
    });

    it('should return undefined for non-existent elements', () => {
      expect(unionFind.find('X')).toBeUndefined();
    });

    it('should check if element exists', () => {
      unionFind.add('A');
      expect(unionFind.has('A')).toBe(true);
      expect(unionFind.has('B')).toBe(false);
    });
  });

  describe('Union Operations', () => {
    it('should merge two elements into one cluster', () => {
      unionFind.add('A');
      unionFind.add('B');

      unionFind.union('A', 'B');

      expect(unionFind.getClusterCount()).toBe(1);
      expect(unionFind.find('A')).toBe(unionFind.find('B'));
    });

    it('should handle union with same element (no-op)', () => {
      unionFind.add('A');
      unionFind.union('A', 'A');

      expect(unionFind.getClusterCount()).toBe(1);
      expect(unionFind.find('A')).toBe('A');
    });

    it('should auto-add elements on union if not present', () => {
      unionFind.union('A', 'B');

      expect(unionFind.has('A')).toBe(true);
      expect(unionFind.has('B')).toBe(true);
      expect(unionFind.getClusterCount()).toBe(1);
    });

    it('should return true when union creates a new merge', () => {
      unionFind.add('A');
      unionFind.add('B');

      const result = unionFind.union('A', 'B');
      expect(result).toBe(true);
    });

    it('should return false when elements are already in same cluster', () => {
      unionFind.union('A', 'B');

      const result = unionFind.union('A', 'B');
      expect(result).toBe(false);
    });
  });

  describe('Transitive Closure (FR-034)', () => {
    it('should form transitive cluster: A=B, B=C => {A,B,C}', () => {
      unionFind.union('A', 'B');
      unionFind.union('B', 'C');

      expect(unionFind.getClusterCount()).toBe(1);
      expect(unionFind.connected('A', 'C')).toBe(true);
      expect(unionFind.getClusterMembers('A')).toEqual(
        expect.arrayContaining(['A', 'B', 'C'])
      );
    });

    it('should form complex transitive chains', () => {
      // Chain 1: A-B-C-D
      unionFind.union('A', 'B');
      unionFind.union('B', 'C');
      unionFind.union('C', 'D');

      expect(unionFind.connected('A', 'D')).toBe(true);
      expect(unionFind.getClusterCount()).toBe(1);
    });

    it('should merge separate clusters when connected', () => {
      // Create two separate clusters
      unionFind.union('A', 'B');
      unionFind.union('C', 'D');

      expect(unionFind.getClusterCount()).toBe(2);
      expect(unionFind.connected('A', 'C')).toBe(false);

      // Merge them
      unionFind.union('B', 'C');

      expect(unionFind.getClusterCount()).toBe(1);
      expect(unionFind.connected('A', 'D')).toBe(true);
    });

    it('should handle multiple separate clusters', () => {
      unionFind.union('A', 'B');
      unionFind.union('C', 'D');
      unionFind.union('E', 'F');

      expect(unionFind.getClusterCount()).toBe(3);

      const clusters = unionFind.getAllClusters();
      expect(clusters).toHaveLength(3);
    });
  });

  describe('Cluster Size Limits', () => {
    it('should enforce maxClusterSize limit', () => {
      const limitedUnionFind = new UnionFind({ maxClusterSize: 3 });

      limitedUnionFind.union('A', 'B');
      limitedUnionFind.union('B', 'C');

      // This should fail - would exceed limit
      const result = limitedUnionFind.union('C', 'D');
      expect(result).toBe(false);

      expect(limitedUnionFind.getClusterSize('A')).toBe(3);
      expect(limitedUnionFind.connected('C', 'D')).toBe(false);
    });

    it('should allow unions within size limit', () => {
      const limitedUnionFind = new UnionFind({ maxClusterSize: 5 });

      limitedUnionFind.union('A', 'B');
      limitedUnionFind.union('B', 'C');
      limitedUnionFind.union('C', 'D');

      expect(limitedUnionFind.getClusterSize('A')).toBe(4);
      expect(limitedUnionFind.connected('A', 'D')).toBe(true);
    });

    it('should use default maxClusterSize of 10', () => {
      // Create 10 connected elements
      for (let i = 0; i < 10; i++) {
        unionFind.union('elem0', `elem${i}`);
      }

      expect(unionFind.getClusterSize('elem0')).toBe(10);

      // 11th should fail
      const result = unionFind.union('elem0', 'elem10');
      expect(result).toBe(false);
    });
  });

  describe('Cluster Retrieval', () => {
    it('should return all members of a cluster', () => {
      unionFind.union('A', 'B');
      unionFind.union('B', 'C');

      const members = unionFind.getClusterMembers('A');
      expect(members).toHaveLength(3);
      expect(members).toContain('A');
      expect(members).toContain('B');
      expect(members).toContain('C');
    });

    it('should return empty array for non-existent element', () => {
      const members = unionFind.getClusterMembers('X');
      expect(members).toEqual([]);
    });

    it('should return all clusters', () => {
      unionFind.union('A', 'B');
      unionFind.union('C', 'D');
      unionFind.add('E'); // Singleton

      const clusters = unionFind.getAllClusters();
      expect(clusters).toHaveLength(3);

      // Find the cluster containing A,B
      const clusterAB = clusters.find(
        (c) => c.includes('A') && c.includes('B')
      );
      expect(clusterAB).toHaveLength(2);

      // Find the cluster containing C,D
      const clusterCD = clusters.find(
        (c) => c.includes('C') && c.includes('D')
      );
      expect(clusterCD).toHaveLength(2);

      // Find singleton E
      const clusterE = clusters.find((c) => c.includes('E'));
      expect(clusterE).toHaveLength(1);
    });

    it('should get cluster size', () => {
      unionFind.union('A', 'B');
      unionFind.union('B', 'C');
      unionFind.union('C', 'D');

      expect(unionFind.getClusterSize('A')).toBe(4);
      expect(unionFind.getClusterSize('B')).toBe(4);
      expect(unionFind.getClusterSize('D')).toBe(4);
    });

    it('should return 0 for non-existent element size', () => {
      expect(unionFind.getClusterSize('X')).toBe(0);
    });
  });

  describe('Connectivity Checks', () => {
    it('should check if two elements are connected', () => {
      unionFind.union('A', 'B');

      expect(unionFind.connected('A', 'B')).toBe(true);
      expect(unionFind.connected('B', 'A')).toBe(true);
    });

    it('should return false for unconnected elements', () => {
      unionFind.add('A');
      unionFind.add('B');

      expect(unionFind.connected('A', 'B')).toBe(false);
    });

    it('should return false when either element does not exist', () => {
      unionFind.add('A');

      expect(unionFind.connected('A', 'X')).toBe(false);
      expect(unionFind.connected('X', 'A')).toBe(false);
      expect(unionFind.connected('X', 'Y')).toBe(false);
    });

    it('should return true for same element', () => {
      unionFind.add('A');
      expect(unionFind.connected('A', 'A')).toBe(true);
    });
  });

  describe('Path Compression', () => {
    it('should flatten paths for efficiency', () => {
      // Create a long chain
      unionFind.union('A', 'B');
      unionFind.union('B', 'C');
      unionFind.union('C', 'D');
      unionFind.union('D', 'E');

      // Access deepest element to trigger path compression
      const root = unionFind.find('E');

      // All should now point directly to root
      expect(unionFind.find('A')).toBe(root);
      expect(unionFind.find('B')).toBe(root);
      expect(unionFind.find('C')).toBe(root);
      expect(unionFind.find('D')).toBe(root);
      expect(unionFind.find('E')).toBe(root);
    });
  });

  describe('Bulk Operations', () => {
    it('should add multiple elements at once', () => {
      unionFind.addAll(['A', 'B', 'C', 'D']);

      expect(unionFind.has('A')).toBe(true);
      expect(unionFind.has('B')).toBe(true);
      expect(unionFind.has('C')).toBe(true);
      expect(unionFind.has('D')).toBe(true);
      expect(unionFind.getClusterCount()).toBe(4);
    });

    it('should perform bulk unions from pairs', () => {
      const pairs: [string, string][] = [
        ['A', 'B'],
        ['B', 'C'],
        ['D', 'E'],
      ];

      unionFind.unionAll(pairs);

      expect(unionFind.connected('A', 'C')).toBe(true);
      expect(unionFind.connected('D', 'E')).toBe(true);
      expect(unionFind.connected('A', 'D')).toBe(false);
      expect(unionFind.getClusterCount()).toBe(2);
    });

    it('should return union results for bulk operations', () => {
      unionFind.union('A', 'B'); // Already connected

      const pairs: [string, string][] = [
        ['A', 'B'], // Already connected - false
        ['B', 'C'], // New merge - true
        ['C', 'D'], // New merge - true
      ];

      const results = unionFind.unionAll(pairs);
      expect(results).toEqual([false, true, true]);
    });
  });

  describe('Clear and Reset', () => {
    it('should clear all data', () => {
      unionFind.union('A', 'B');
      unionFind.union('C', 'D');

      unionFind.clear();

      expect(unionFind.getClusterCount()).toBe(0);
      expect(unionFind.has('A')).toBe(false);
      expect(unionFind.getAllClusters()).toEqual([]);
    });
  });

  describe('Statistics', () => {
    it('should report statistics', () => {
      unionFind.union('A', 'B');
      unionFind.union('B', 'C');
      unionFind.union('D', 'E');
      unionFind.add('F'); // Singleton

      const stats = unionFind.getStats();

      expect(stats.totalElements).toBe(6);
      expect(stats.clusterCount).toBe(3);
      expect(stats.largestCluster).toBe(3);
      expect(stats.averageClusterSize).toBeCloseTo(2, 1);
      expect(stats.singletons).toBe(1);
    });

    it('should handle empty structure stats', () => {
      const stats = unionFind.getStats();

      expect(stats.totalElements).toBe(0);
      expect(stats.clusterCount).toBe(0);
      expect(stats.largestCluster).toBe(0);
      expect(stats.averageClusterSize).toBe(0);
      expect(stats.singletons).toBe(0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty string as valid element', () => {
      unionFind.add('');
      expect(unionFind.has('')).toBe(true);
    });

    it('should handle numeric-like string IDs', () => {
      unionFind.union('123', '456');
      expect(unionFind.connected('123', '456')).toBe(true);
    });

    it('should handle special characters in IDs', () => {
      unionFind.union('uuid-123-abc', 'uuid-456-def');
      expect(unionFind.connected('uuid-123-abc', 'uuid-456-def')).toBe(true);
    });

    it('should handle large number of elements efficiently', () => {
      const count = 1000;

      // Create a chain of 1000 elements (without size limit for this test)
      const unlimitedUnionFind = new UnionFind({ maxClusterSize: count + 1 });

      for (let i = 0; i < count - 1; i++) {
        unlimitedUnionFind.union(`elem${i}`, `elem${i + 1}`);
      }

      expect(unlimitedUnionFind.getClusterCount()).toBe(1);
      expect(unlimitedUnionFind.getClusterSize('elem0')).toBe(count);
      expect(unlimitedUnionFind.connected('elem0', `elem${count - 1}`)).toBe(
        true
      );
    });
  });
});
