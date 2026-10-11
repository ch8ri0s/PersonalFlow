// SPDX-License-Identifier: EUPL-1.2
/**
 * Union-Find data structure for efficient clustering
 *
 * This data structure supports two operations:
 * - union(a, b): Merge sets containing a and b
 * - find(a): Find the root/representative of set containing a
 *
 * With path compression and union by rank, both operations are O(α(n))
 * where α is the inverse Ackermann function (effectively constant).
 *
 * Extracted (Story 52.2, Phase A) from ClusteringService's private class of
 * the same name — no behavior change, just a reusable module so
 * AggregateRecomputeService can build clusters from aggregation rules too.
 */
export class UnionFind {
  private readonly parent: Map<string, string> = new Map();
  private readonly rank: Map<string, number> = new Map();

  /**
   * Find the root of the set containing element x
   * Uses path compression for optimization
   */
  find(x: string): string {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
      return x;
    }

    const parent = this.parent.get(x)!;

    // If x is its own parent, it's the root
    if (parent === x) {
      return x;
    }

    // Path compression: recursively find root and point x directly to it
    const root = this.find(parent);
    this.parent.set(x, root);
    return root;
  }

  /**
   * Union sets containing x and y
   * Uses union by rank for balanced trees
   */
  union(x: string, y: string): void {
    const rootX = this.find(x);
    const rootY = this.find(y);

    if (rootX === rootY) {
      return; // Already in same set
    }

    // Union by rank: attach smaller tree under larger tree
    const rankX = this.rank.get(rootX) || 0;
    const rankY = this.rank.get(rootY) || 0;

    if (rankX < rankY) {
      this.parent.set(rootX, rootY);
    } else if (rankX > rankY) {
      this.parent.set(rootY, rootX);
    } else {
      this.parent.set(rootY, rootX);
      this.rank.set(rootX, rankX + 1);
    }
  }

  /**
   * Get all unique roots (cluster representatives)
   */
  getRoots(): Set<string> {
    const roots = new Set<string>();
    for (const id of Array.from(this.parent.keys())) {
      roots.add(this.find(id));
    }
    return roots;
  }

  /**
   * Get all elements in the same set as x
   */
  getSet(root: string): Set<string> {
    const set = new Set<string>();
    for (const id of Array.from(this.parent.keys())) {
      if (this.find(id) === root) {
        set.add(id);
      }
    }
    return set;
  }
}
