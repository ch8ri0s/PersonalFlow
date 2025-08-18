import { app } from 'electron';
import path from 'path';
import os from 'os';

// Import logger with try-catch to handle potential import issues
let logger: any;
try {
  logger = require('../../utils/logger').logger;
} catch (e) {
  // Fallback logger for initialization issues
  logger = {
    info: console.log,
    warn: console.warn,
    error: console.error,
    debug: console.log
  };
}

/**
 * Minimal LanceDB-backed vector store wrapper (local only).
 * Falls back to in-memory if LanceDB is not available.
 */
export class VectorStoreService {
  private lancedb: any | null = null;
  private db: any | null = null;
  private table: any | null = null;
  private memoryIndex: Map<string, Float32Array> = new Map();
  private dim = 0;
  private modelId = '';

  constructor(private collectionName: string = 'contacts_vectors') {}

  async initialize(modelId: string, dim: number): Promise<void> {
    this.modelId = modelId;
    this.dim = dim;
    try {
      // Lazy require to avoid hard dependency on CI/test

      this.lancedb = require('@lancedb/lancedb');
      // Store vectors alongside the SQLite database in Application Support
      let baseDir: string;
      try {
        const { paths } = require('../../electron/appSetup');
        const dbPath: string = paths?.dbPath
          ? paths.dbPath
          : path.join(app.getPath('userData'), 'database.db');
        baseDir = path.dirname(dbPath);
      } catch (_e) {
        const appName = 'personalflow';
        baseDir = path.join(
          os.homedir(),
          'Library',
          'Application Support',
          appName
        );
      }
      const vectorsDir = path.join(baseDir, 'vectors');
      this.db = await this.lancedb.connect(vectorsDir);
      
      // Try to open existing table, create if it doesn't exist
      try {
        this.table = await this.db.openTable(this.collectionName);
      } catch (e) {
        // Table doesn't exist, create it with proper schema
        const schema = [
          {
            contact_id: 'example_id',
            model_id: this.modelId,
            dim: this.dim,
            vector: new Array(this.dim).fill(0)
          }
        ];
        this.table = await this.db.createTable(this.collectionName, schema);
      }
      logger.info('VectorStoreService initialized with LanceDB');
    } catch (e) {
      this.lancedb = null;
      this.db = null;
      this.table = null;
      logger.warn('LanceDB not available, using in-memory vector index only', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  isReady(): boolean {
    return !!(this.table || this.memoryIndex);
  }

  async upsert(contactId: string, vector: Float32Array): Promise<void> {
    if (vector.length !== this.dim) this.dim = vector.length;
    this.memoryIndex.set(contactId, vector);
    if (this.table) {
      try {
        // Use the newer LanceDB API format
        await this.table.add([
          {
            contact_id: contactId,
            model_id: this.modelId,
            dim: this.dim,
            vector: Array.from(vector),
          },
        ]);
      } catch (e) {
        logger.warn('LanceDB upsert failed, continuing with memory index', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  async remove(contactId: string): Promise<void> {
    this.memoryIndex.delete(contactId);
    if (this.table) {
      try {
        await this.table.delete(`contact_id = '${contactId}'`);
      } catch (e) {
        logger.warn('LanceDB delete failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  /**
   * Check if a contact already has an embedding stored
   */
  async hasEmbedding(contactId: string): Promise<boolean> {
    // Check memory index first
    if (this.memoryIndex.has(contactId)) {
      return true;
    }

    // Check LanceDB if available
    if (this.table) {
      try {
        const query = this.table.query();
        const rows = await query
          .where(`contact_id = '${contactId}'`)
          .limit(1)
          .toArray();
        return rows.length > 0;
      } catch (e) {
        logger.warn('LanceDB hasEmbedding check failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return false;
  }

  /**
   * Get all contact IDs that have embeddings
   */
  async getEmbeddedContactIds(): Promise<string[]> {
    const ids = new Set<string>();

    // Add from memory index
    for (const contactId of this.memoryIndex.keys()) {
      ids.add(contactId);
    }

    // Add from LanceDB if available
    if (this.table) {
      try {
        // Use a simple scan query to get all contact IDs without vector search
        const query = this.table.query();
        const rows = await query
          .select(['contact_id'])
          .toArray();
        for (const row of rows) {
          if (row.contact_id) {
            ids.add(row.contact_id);
          }
        }
      } catch (e) {
        logger.warn('LanceDB getEmbeddedContactIds failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return Array.from(ids);
  }

  /**
   * Returns topK neighbor IDs with cosine similarity.
   */
  async search(
    vector: Float32Array,
    topK = 50
  ): Promise<Array<{ id: string; score: number }>> {
    if (this.table) {
      try {
        const rows = await this.table
          .vectorSearch(Array.from(vector))
          .distanceType('cosine')
          .limit(topK)
          .select(['contact_id', '_distance'])
          .toArray();
        return rows.map((r: any) => ({ id: r.contact_id, score: 1 - r._distance }));
      } catch (e) {
        logger.warn('LanceDB search failed, falling back to memory', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    // Memory fallback
    const res: Array<{ id: string; score: number }> = [];
    for (const [id, v] of this.memoryIndex.entries()) {
      res.push({ id, score: cosine(vector, v) });
    }
    res.sort((a, b) => b.score - a.score);
    return res.slice(0, topK);
  }
}

function cosine(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb) || 1;
  return dot / denom;
}

export default VectorStoreService;
