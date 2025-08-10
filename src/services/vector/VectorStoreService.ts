import { app } from 'electron';
import { logger } from '../../utils/logger';
import path from 'path';
import os from 'os';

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

      this.lancedb = require('lancedb');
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
      const exists = await this.db.hasTable(this.collectionName);
      this.table = exists
        ? await this.db.openTable(this.collectionName)
        : await this.db.createTable(this.collectionName, []);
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
        await this.table.mergeInsert(
          [
            {
              contact_id: contactId,
              model_id: this.modelId,
              dim: this.dim,
              vector: Array.from(vector),
            },
          ],
          ['contact_id']
        );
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
        await this.table.deleteWhere(`contact_id = '${contactId}'`);
      } catch (e) {
        logger.warn('LanceDB delete failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  /**
   * Returns topK neighbor IDs with cosine similarity.
   */
  async search(
    vector: Float32Array,
    topK = 50
  ): Promise<Array<{ id: string; score: number }>> {
    if (this.table && this.table.vectorSearch) {
      try {
        const rows = await this.table
          .vectorSearch(Array.from(vector))
          .metric('cosine')
          .limit(topK)
          .select(['contact_id', 'score'])
          .toArray();
        return rows.map((r: any) => ({ id: r.contact_id, score: r.score }));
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
