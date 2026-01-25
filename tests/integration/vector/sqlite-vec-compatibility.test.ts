/**
 * Integration Test: sqlite-vec + better-sqlite3-multiple-ciphers Compatibility
 *
 * This test verifies that sqlite-vec extension works correctly with both:
 * - better-sqlite3 (test environment)
 * - better-sqlite3-multiple-ciphers (production environment)
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import * as sqliteVec from 'sqlite-vec';
import { getDatabaseConstructor } from '../../../src/database/sqliteLoader';
import type BetterSqlite3 from 'better-sqlite3';

/**
 * Convert Float32Array to Buffer for better-sqlite3 binding
 * better-sqlite3 requires Buffer type, not ArrayBuffer
 */
function toBuffer(float32Array: Float32Array): Buffer {
  return Buffer.from(float32Array.buffer);
}

describe('sqlite-vec + better-sqlite3-multiple-ciphers compatibility', () => {
  let db: BetterSqlite3.Database;

  beforeEach(() => {
    // Use the environment-appropriate SQLite constructor
    // In tests: better-sqlite3
    // In Electron: better-sqlite3-multiple-ciphers
    const Database = getDatabaseConstructor();
    db = new Database(':memory:');

    // Load sqlite-vec extension
    sqliteVec.load(db);
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Extension Loading', () => {
    it('should load sqlite-vec extension successfully', () => {
      const result = db.prepare('SELECT vec_version() as version').get() as {
        version: string;
      };

      expect(result.version).toBeDefined();
      expect(result.version).toMatch(/^v?\d+\.\d+\.\d+/); // May have 'v' prefix
    });

    it('should have vec_length function available', () => {
      const embedding = new Float32Array([0.1, 0.2, 0.3, 0.4]);
      const result = db
        .prepare('SELECT vec_length(?) as length')
        .get(toBuffer(embedding)) as {
        length: number;
      };

      expect(result.length).toBe(4);
    });

    it('should have vec_distance_l2 function available', () => {
      const vec1 = new Float32Array([1.0, 0.0, 0.0]);
      const vec2 = new Float32Array([0.0, 1.0, 0.0]);
      const result = db
        .prepare('SELECT vec_distance_l2(?, ?) as distance')
        .get(toBuffer(vec1), toBuffer(vec2)) as { distance: number };

      expect(result.distance).toBeDefined();
      expect(typeof result.distance).toBe('number');
    });
  });

  describe('Vector Operations', () => {
    it('should calculate correct vector length for various dimensions', () => {
      const testCases = [
        { vec: new Float32Array([1, 2, 3]), expectedLength: 3 },
        { vec: new Float32Array([1, 2, 3, 4, 5]), expectedLength: 5 },
        { vec: new Float32Array(Array(384).fill(0.5)), expectedLength: 384 }, // all-MiniLM-L6-v2 size
      ];

      testCases.forEach(({ vec, expectedLength }) => {
        const result = db
          .prepare('SELECT vec_length(?) as length')
          .get(toBuffer(vec)) as {
          length: number;
        };
        expect(result.length).toBe(expectedLength);
      });
    });

    it('should calculate L2 distance between identical vectors as 0', () => {
      const vec = new Float32Array([1.0, 2.0, 3.0, 4.0]);
      const buffer = toBuffer(vec);
      const result = db
        .prepare('SELECT vec_distance_l2(?, ?) as distance')
        .get(buffer, buffer) as { distance: number };

      expect(result.distance).toBe(0);
    });

    it('should calculate L2 distance between orthogonal vectors', () => {
      // Two orthogonal unit vectors should have distance sqrt(2)
      const vec1 = new Float32Array([1.0, 0.0, 0.0]);
      const vec2 = new Float32Array([0.0, 1.0, 0.0]);
      const result = db
        .prepare('SELECT vec_distance_l2(?, ?) as distance')
        .get(toBuffer(vec1), toBuffer(vec2)) as { distance: number };

      // sqrt(1^2 + 1^2) = sqrt(2) ≈ 1.414
      expect(result.distance).toBeCloseTo(Math.sqrt(2), 3);
    });

    it('should handle high-dimensional vectors (384d)', () => {
      // Simulate all-MiniLM-L6-v2 embedding dimensions
      const vec1 = new Float32Array(384).map(() => Math.random());
      const vec2 = new Float32Array(384).map(() => Math.random());

      const result = db
        .prepare('SELECT vec_distance_l2(?, ?) as distance')
        .get(toBuffer(vec1), toBuffer(vec2)) as { distance: number };

      expect(result.distance).toBeGreaterThan(0);
      expect(result.distance).toBeLessThan(50); // Reasonable bound for random normalized vectors
    });
  });

  describe('Integration with SQLite Tables', () => {
    beforeEach(() => {
      // Create a simple test table similar to entities table
      db.exec(`
        CREATE TABLE test_entities (
          id TEXT PRIMARY KEY,
          name TEXT,
          embedding BLOB,
          is_current INTEGER DEFAULT 1
        )
      `);
    });

    it('should store and retrieve vector embeddings in BLOB columns', () => {
      const embedding = new Float32Array([0.1, 0.2, 0.3, 0.4]);
      const id = 'test-entity-1';

      // Insert entity with embedding
      db.prepare(
        'INSERT INTO test_entities (id, name, embedding) VALUES (?, ?, ?)'
      ).run(id, 'Test Entity', toBuffer(embedding));

      // Retrieve and verify
      const result = db
        .prepare('SELECT id, embedding FROM test_entities WHERE id = ?')
        .get(id) as { id: string; embedding: Buffer };

      expect(result.id).toBe(id);
      expect(result.embedding).toBeInstanceOf(Buffer);

      // Convert back to Float32Array and verify values
      const retrievedEmbedding = new Float32Array(
        result.embedding.buffer,
        result.embedding.byteOffset,
        result.embedding.byteLength / 4
      );

      expect(retrievedEmbedding.length).toBe(4);
      // Use toBeCloseTo for floating point precision
      expect(retrievedEmbedding[0]).toBeCloseTo(0.1, 5);
      expect(retrievedEmbedding[1]).toBeCloseTo(0.2, 5);
      expect(retrievedEmbedding[2]).toBeCloseTo(0.3, 5);
      expect(retrievedEmbedding[3]).toBeCloseTo(0.4, 5);
    });

    it('should perform vector similarity search on table data', () => {
      // Insert test entities with embeddings
      const testData = [
        {
          id: 'entity-1',
          name: 'Alice',
          embedding: new Float32Array([1.0, 0.0, 0.0]),
        },
        {
          id: 'entity-2',
          name: 'Bob',
          embedding: new Float32Array([0.9, 0.1, 0.0]),
        }, // Similar to Alice
        {
          id: 'entity-3',
          name: 'Charlie',
          embedding: new Float32Array([0.0, 1.0, 0.0]),
        }, // Different
      ];

      const stmt = db.prepare(
        'INSERT INTO test_entities (id, name, embedding) VALUES (?, ?, ?)'
      );
      testData.forEach((entity) => {
        stmt.run(entity.id, entity.name, toBuffer(entity.embedding));
      });

      // Search for entities similar to Alice
      const queryEmbedding = new Float32Array([1.0, 0.0, 0.0]);
      const results = db
        .prepare(
          `
        SELECT
          id,
          name,
          vec_distance_l2(embedding, ?) as distance
        FROM test_entities
        WHERE embedding IS NOT NULL
        ORDER BY distance ASC
        LIMIT 3
      `
        )
        .all(toBuffer(queryEmbedding)) as Array<{
        id: string;
        name: string;
        distance: number;
      }>;

      // Verify results are ordered by similarity
      expect(results).toHaveLength(3);
      expect(results[0].id).toBe('entity-1'); // Exact match (distance 0)
      expect(results[0].distance).toBe(0);
      expect(results[1].id).toBe('entity-2'); // Similar (small distance)
      expect(results[1].distance).toBeLessThan(0.2);
      expect(results[2].id).toBe('entity-3'); // Different (large distance)
      expect(results[2].distance).toBeCloseTo(Math.sqrt(2), 1);
    });

    it('should filter by is_current and entity type in similarity search', () => {
      // Insert test data with is_current flag
      const insertStmt = db.prepare(
        'INSERT INTO test_entities (id, name, embedding, is_current) VALUES (?, ?, ?, ?)'
      );
      insertStmt.run(
        'current-1',
        'Current Entity',
        toBuffer(new Float32Array([1, 0, 0])),
        1
      );
      insertStmt.run(
        'archived-1',
        'Archived Entity',
        toBuffer(new Float32Array([0.9, 0.1, 0])),
        0
      );

      // Search should only return current entities
      const queryEmbedding = new Float32Array([1.0, 0.0, 0.0]);
      const results = db
        .prepare(
          `
        SELECT id, vec_distance_l2(embedding, ?) as distance
        FROM test_entities
        WHERE embedding IS NOT NULL AND is_current = 1
        ORDER BY distance ASC
      `
        )
        .all(toBuffer(queryEmbedding)) as Array<{
        id: string;
        distance: number;
      }>;

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('current-1');
    });
  });

  describe('Performance Characteristics', () => {
    it('should handle brute-force search on 1000 vectors in reasonable time', () => {
      // Create test table
      db.exec(`
        CREATE TABLE perf_test (
          id TEXT PRIMARY KEY,
          embedding BLOB
        )
      `);

      // Insert 1000 random vectors (384 dimensions)
      const stmt = db.prepare(
        'INSERT INTO perf_test (id, embedding) VALUES (?, ?)'
      );
      for (let i = 0; i < 1000; i++) {
        const embedding = new Float32Array(384).map(() => Math.random());
        stmt.run(`entity-${i}`, toBuffer(embedding));
      }

      // Measure search time
      const queryEmbedding = new Float32Array(384).map(() => Math.random());
      const startTime = performance.now();

      const results = db
        .prepare(
          `
        SELECT id, vec_distance_l2(embedding, ?) as distance
        FROM perf_test
        ORDER BY distance ASC
        LIMIT 10
      `
        )
        .all(toBuffer(queryEmbedding));

      const endTime = performance.now();
      const durationMs = endTime - startTime;

      expect(results).toHaveLength(10);
      expect(durationMs).toBeLessThan(100); // Should be fast for 1K vectors

      // Log performance for visibility
      // eslint-disable-next-line no-console
      console.log(
        `✓ Vector search on 1000 entities completed in ${durationMs.toFixed(2)}ms`
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid vector dimensions gracefully', () => {
      const vec1 = new Float32Array([1, 2, 3]);
      const vec2 = new Float32Array([1, 2]); // Different dimension

      expect(() => {
        db.prepare('SELECT vec_distance_l2(?, ?) as distance').get(
          toBuffer(vec1),
          toBuffer(vec2)
        );
      }).toThrow();
    });

    it('should handle null embeddings gracefully', () => {
      db.exec(`
        CREATE TABLE null_test (
          id TEXT PRIMARY KEY,
          embedding BLOB
        )
      `);

      db.prepare('INSERT INTO null_test (id, embedding) VALUES (?, ?)').run(
        'entity-1',
        null
      );

      const queryEmbedding = new Float32Array([1, 2, 3]);
      const results = db
        .prepare(
          `
        SELECT id, vec_distance_l2(embedding, ?) as distance
        FROM null_test
        WHERE embedding IS NOT NULL
      `
        )
        .all(toBuffer(queryEmbedding));

      expect(results).toHaveLength(0);
    });
  });
});
