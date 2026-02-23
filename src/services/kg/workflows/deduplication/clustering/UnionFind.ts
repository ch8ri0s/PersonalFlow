// SPDX-License-Identifier: EUPL-1.2
/**
 * Union-Find (Disjoint Set Union) Data Structure
 *
 * Implements transitive closure clustering for deduplication.
 * Uses path compression and union by rank for efficient operations.
 *
 * Time Complexity:
 * - find: O(α(n)) where α is the inverse Ackermann function (effectively O(1))
 * - union: O(α(n))
 * - connected: O(α(n))
 *
 * @module deduplication/clustering
 * @see FR-034: Transitive duplicate clustering using Union-Find
 */

import { DEFAULT_DEDUP_CONFIG } from '../config';

/**
 * Configuration options for UnionFind
 */
export interface UnionFindOptions {
  /**
   * Maximum size allowed for any cluster.
   * Unions that would exceed this limit are rejected.
   *
   * @default 10 (from DEFAULT_DEDUP_CONFIG.clustering.maxClusterSize)
   */
  maxClusterSize?: number;
}

/**
 * Statistics about the UnionFind structure
 */
export interface UnionFindStats {
  /** Total number of elements */
  totalElements: number;
  /** Number of distinct clusters */
  clusterCount: number;
  /** Size of the largest cluster */
  largestCluster: number;
  /** Average cluster size */
  averageClusterSize: number;
  /** Number of singleton clusters (size 1) */
  singletons: number;
}

/**
 * Union-Find data structure for clustering duplicate entities
 *
 * Supports transitive closure: if A matches B and B matches C,
 * then A, B, and C are in the same cluster.
 *
 * @example
 * ```typescript
 * const uf = new UnionFind();
 * uf.union('contact-1', 'contact-2');
 * uf.union('contact-2', 'contact-3');
 *
 * // All three are now in the same cluster
 * uf.connected('contact-1', 'contact-3'); // true
 * uf.getClusterMembers('contact-1'); // ['contact-1', 'contact-2', 'contact-3']
 * ```
 */
export class UnionFind {
  /** Maps element to its parent (or itself if root) */
  private parent: Map<string, string>;

  /** Maps root element to its rank (tree height) for union by rank */
  private rank: Map<string, number>;

  /** Maps root element to its cluster size */
  private size: Map<string, number>;

  /** Maximum allowed cluster size */
  private readonly maxClusterSize: number;

  /**
   * Creates a new UnionFind instance
   *
   * @param options - Configuration options
   */
  constructor(options: UnionFindOptions = {}) {
    this.parent = new Map();
    this.rank = new Map();
    this.size = new Map();
    this.maxClusterSize =
      options.maxClusterSize ?? DEFAULT_DEDUP_CONFIG.clustering.maxClusterSize;
  }

  /**
   * Adds a new element as its own cluster (singleton)
   *
   * @param element - Element ID to add
   * @returns true if added, false if already exists
   */
  add(element: string): boolean {
    if (this.parent.has(element)) {
      return false;
    }

    this.parent.set(element, element);
    this.rank.set(element, 0);
    this.size.set(element, 1);
    return true;
  }

  /**
   * Adds multiple elements at once
   *
   * @param elements - Array of element IDs to add
   */
  addAll(elements: string[]): void {
    for (const element of elements) {
      this.add(element);
    }
  }

  /**
   * Checks if an element exists in the structure
   *
   * @param element - Element ID to check
   * @returns true if element exists
   */
  has(element: string): boolean {
    return this.parent.has(element);
  }

  /**
   * Finds the root (representative) of an element's cluster
   *
   * Uses path compression: all nodes along the path are attached
   * directly to the root, flattening the tree for future lookups.
   *
   * @param element - Element ID to find root for
   * @returns Root element ID, or undefined if element doesn't exist
   */
  find(element: string): string | undefined {
    if (!this.parent.has(element)) {
      return undefined;
    }

    // Path compression: make every node point directly to root
    const root = this.findRoot(element);

    // Compress path for all nodes we visited
    let current = element;
    while (current !== root) {
      const next = this.parent.get(current)!;
      this.parent.set(current, root);
      current = next;
    }

    return root;
  }

  /**
   * Helper to find root without path compression
   */
  private findRoot(element: string): string {
    let current = element;
    while (this.parent.get(current) !== current) {
      current = this.parent.get(current)!;
    }
    return current;
  }

  /**
   * Merges two elements into the same cluster
   *
   * Uses union by rank: the shorter tree is attached under the taller one
   * to keep trees balanced.
   *
   * @param element1 - First element ID
   * @param element2 - Second element ID
   * @returns true if elements were merged, false if already in same cluster
   *          or if merge would exceed maxClusterSize
   */
  union(element1: string, element2: string): boolean {
    // Auto-add elements if they don't exist
    this.add(element1);
    this.add(element2);

    const root1 = this.find(element1)!;
    const root2 = this.find(element2)!;

    // Already in same cluster
    if (root1 === root2) {
      return false;
    }

    // Check if merge would exceed size limit
    const newSize = this.size.get(root1)! + this.size.get(root2)!;
    if (newSize > this.maxClusterSize) {
      return false;
    }

    // Union by rank: attach smaller tree under larger
    const rank1 = this.rank.get(root1)!;
    const rank2 = this.rank.get(root2)!;

    if (rank1 < rank2) {
      this.parent.set(root1, root2);
      this.size.set(root2, newSize);
    } else if (rank1 > rank2) {
      this.parent.set(root2, root1);
      this.size.set(root1, newSize);
    } else {
      // Same rank: arbitrary choice, increment rank of new root
      this.parent.set(root2, root1);
      this.rank.set(root1, rank1 + 1);
      this.size.set(root1, newSize);
    }

    return true;
  }

  /**
   * Performs multiple unions from pairs
   *
   * @param pairs - Array of [element1, element2] pairs to union
   * @returns Array of results for each union (true if merged, false otherwise)
   */
  unionAll(pairs: [string, string][]): boolean[] {
    return pairs.map(([e1, e2]) => this.union(e1, e2));
  }

  /**
   * Checks if two elements are in the same cluster
   *
   * @param element1 - First element ID
   * @param element2 - Second element ID
   * @returns true if connected, false if not connected or either doesn't exist
   */
  connected(element1: string, element2: string): boolean {
    const root1 = this.find(element1);
    const root2 = this.find(element2);

    if (root1 === undefined || root2 === undefined) {
      return false;
    }

    return root1 === root2;
  }

  /**
   * Gets all members of the cluster containing an element
   *
   * @param element - Any element in the cluster
   * @returns Array of all element IDs in the same cluster, or empty array if element doesn't exist
   */
  getClusterMembers(element: string): string[] {
    const root = this.find(element);
    if (root === undefined) {
      return [];
    }

    const members: string[] = [];
    for (const [elem] of this.parent) {
      if (this.find(elem) === root) {
        members.push(elem);
      }
    }

    return members;
  }

  /**
   * Gets the size of the cluster containing an element
   *
   * @param element - Any element in the cluster
   * @returns Cluster size, or 0 if element doesn't exist
   */
  getClusterSize(element: string): number {
    const root = this.find(element);
    if (root === undefined) {
      return 0;
    }
    return this.size.get(root) ?? 0;
  }

  /**
   * Gets the number of distinct clusters
   *
   * @returns Number of clusters (including singletons)
   */
  getClusterCount(): number {
    const roots = new Set<string>();
    for (const [element] of this.parent) {
      roots.add(this.find(element)!);
    }
    return roots.size;
  }

  /**
   * Gets all clusters as arrays of member IDs
   *
   * @returns Array of clusters, each cluster is an array of element IDs
   */
  getAllClusters(): string[][] {
    const clusterMap = new Map<string, string[]>();

    for (const [element] of this.parent) {
      const root = this.find(element)!;
      if (!clusterMap.has(root)) {
        clusterMap.set(root, []);
      }
      clusterMap.get(root)!.push(element);
    }

    return Array.from(clusterMap.values());
  }

  /**
   * Gets statistics about the structure
   *
   * @returns Statistics object
   */
  getStats(): UnionFindStats {
    const clusters = this.getAllClusters();
    const clusterSizes = clusters.map((c) => c.length);

    if (clusters.length === 0) {
      return {
        totalElements: 0,
        clusterCount: 0,
        largestCluster: 0,
        averageClusterSize: 0,
        singletons: 0,
      };
    }

    const totalElements = clusterSizes.reduce((a, b) => a + b, 0);
    const largestCluster = Math.max(...clusterSizes);
    const singletons = clusterSizes.filter((s) => s === 1).length;

    return {
      totalElements,
      clusterCount: clusters.length,
      largestCluster,
      averageClusterSize: totalElements / clusters.length,
      singletons,
    };
  }

  /**
   * Clears all data from the structure
   */
  clear(): void {
    this.parent.clear();
    this.rank.clear();
    this.size.clear();
  }
}
