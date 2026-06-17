/**
 * Property-based tests for UnionFind (fast-check)
 *
 * Model-based verification: random operation sequences are applied both
 * to the production UnionFind (path compression + union by rank) and to a
 * deliberately naive disjoint-set model. Whatever sequence is generated,
 * the two must agree on connectivity, cluster sizes, counts, and union
 * accept/reject decisions (including the maxClusterSize rejection path).
 *
 * House rule: properties use plain `it()` + `fc.assert(fc.property(...))`
 * (NOT @fast-check/vitest's `test.prop`) — Stryker's vitest-runner cannot
 * re-select test.prop-wrapped tests during the mutation phase.
 *
 * @see FR-034: Transitive duplicate clustering using Union-Find
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { UnionFind } from '../../../../../../../src/services/kg/workflows/deduplication/clustering/UnionFind';

/**
 * Naive reference model: clusters held as disjoint Sets, every operation
 * is O(n). Trivially correct by inspection — used as the oracle.
 */
class NaiveDisjointSets {
  private clusters: Array<Set<string>> = [];

  constructor(private readonly maxClusterSize: number) {}

  private clusterOf(element: string): Set<string> | undefined {
    return this.clusters.find((cluster) => cluster.has(element));
  }

  add(element: string): void {
    if (!this.clusterOf(element)) {
      this.clusters.push(new Set([element]));
    }
  }

  union(a: string, b: string): boolean {
    this.add(a);
    this.add(b);
    const clusterA = this.clusterOf(a)!;
    const clusterB = this.clusterOf(b)!;
    if (clusterA === clusterB) return false;
    if (clusterA.size + clusterB.size > this.maxClusterSize) return false;
    for (const element of clusterB) clusterA.add(element);
    this.clusters = this.clusters.filter((cluster) => cluster !== clusterB);
    return true;
  }

  connected(a: string, b: string): boolean {
    const clusterA = this.clusterOf(a);
    return clusterA !== undefined && clusterA === this.clusterOf(b);
  }

  size(element: string): number {
    return this.clusterOf(element)?.size ?? 0;
  }

  count(): number {
    return this.clusters.length;
  }

  elements(): string[] {
    return this.clusters.flatMap((cluster) => [...cluster]);
  }
}

const elementId = fc.integer({ min: 0, max: 14 }).map((n) => `e${n}`);

type Operation =
  | { kind: 'add'; a: string }
  | { kind: 'union'; a: string; b: string };

const operation: fc.Arbitrary<Operation> = fc.oneof(
  fc.record({ kind: fc.constant('add' as const), a: elementId }),
  fc.record({
    kind: fc.constant('union' as const),
    a: elementId,
    b: elementId,
  })
);

const applyOperation = (uf: UnionFind, op: Operation): void => {
  if (op.kind === 'add') {
    uf.add(op.a);
  } else {
    uf.union(op.a, op.b);
  }
};

describe('UnionFind properties', () => {
  it('agrees with a naive disjoint-set model on any operation sequence', () => {
    fc.assert(
      fc.property(
        fc.array(operation, { maxLength: 60 }),
        fc.integer({ min: 2, max: 12 }),
        (ops, maxClusterSize) => {
          const uf = new UnionFind({ maxClusterSize });
          const model = new NaiveDisjointSets(maxClusterSize);

          for (const op of ops) {
            if (op.kind === 'add') {
              uf.add(op.a);
              model.add(op.a);
            } else {
              // Union accept/reject decisions must match exactly,
              // including rejections caused by the maxClusterSize cap.
              expect(uf.union(op.a, op.b)).toBe(model.union(op.a, op.b));
            }
          }

          const elements = model.elements();
          for (const a of elements) {
            for (const b of elements) {
              expect(uf.connected(a, b)).toBe(model.connected(a, b));
            }
            expect(uf.getClusterSize(a)).toBe(model.size(a));
          }
          expect(uf.getClusterCount()).toBe(model.count());
        }
      )
    );
  });

  it('find is idempotent and the root stays inside the cluster', () => {
    fc.assert(
      fc.property(fc.array(operation, { maxLength: 40 }), (ops) => {
        const uf = new UnionFind({ maxClusterSize: 50 });
        for (const op of ops) applyOperation(uf, op);

        for (const op of ops) {
          const root = uf.find(op.a);
          expect(root).toBeDefined();
          expect(uf.find(root!)).toBe(root);
          expect(uf.connected(op.a, root!)).toBe(true);
        }
      })
    );
  });

  it('never exceeds maxClusterSize and reports internally consistent stats', () => {
    fc.assert(
      fc.property(
        fc.array(operation, { maxLength: 60 }),
        fc.integer({ min: 1, max: 8 }),
        (ops, maxClusterSize) => {
          const uf = new UnionFind({ maxClusterSize });
          for (const op of ops) applyOperation(uf, op);

          const clusters = uf.getAllClusters();
          for (const cluster of clusters) {
            expect(cluster.length).toBeLessThanOrEqual(maxClusterSize);
          }

          const stats = uf.getStats();
          expect(stats.clusterCount).toBe(clusters.length);
          expect(stats.totalElements).toBe(
            clusters.reduce((sum, cluster) => sum + cluster.length, 0)
          );
          expect(stats.largestCluster).toBe(
            clusters.length === 0
              ? 0
              : Math.max(...clusters.map((cluster) => cluster.length))
          );
          expect(stats.singletons).toBe(
            clusters.filter((cluster) => cluster.length === 1).length
          );
        }
      )
    );
  });
});
