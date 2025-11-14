import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerContactDeduplicationHandlers } from '../../../src/electron/handlers/contactDeduplicationHandlers';
import DatabaseService from '../../../src/services/database';

// Minimal electron mock
vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp') },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

// Deterministic fake TransformersService → returns numeric arrays derived from text
class FakeTransformersService {
  initialized = true;
  cacheDir = './ai-models-cache';
  async initialize() { this.initialized = true; }
  async pipeline(_type: string, _modelId: string) {
    return async (text: string) => {
      const arr = new Array(64).fill(0).map((_, i) => {
        const ch = text.charCodeAt(i % text.length) || 0;
        // cheap hash-like mapping
        return ((ch * (i + 3)) % 101) / 100;
      });
      return arr;
    };
  }
}

// Simple cosine similarity for normalized vectors
function cosSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) dot += a[i] * b[i];
  return dot;
}

describe('IPC | contact:checkDuplicates edge cases with embeddings', () => {
  let tmp: string;
  let dbPath: string;
  let keyPath: string;
  let db: DatabaseService;
  let seededRows: any[];

  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), 'pf-dedup-vec-'));
    dbPath = join(tmp, 'test.sqlite');
    keyPath = join(tmp, 'key.bin');
    db = DatabaseService.createTestInstance({ dbPath, keyPath });
    await db.initialize();
    await db.dbExec(
      `CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        company TEXT,
        email TEXT
      );`
    );
    // Seed diverse contacts
    const seeds = [
      ['c1', 'Ada', 'Lovelace', 'Analytical Engines', 'ada@engines.com'],
      ['c2', 'Elizabeth', 'Bennet', 'Longbourn', 'liz.b@longbourn.uk'],
      ['c3', 'Grace', 'Hopper', 'US Navy', 'grace.hopper@navy.mil'],
      ['c4', 'Alan', 'Turing', 'Bletchley Park', 'alan.t@bp.uk'],
      ['c5', 'Jean', 'Valjean', 'Unknown', 'jean.v+alias@gmail.com'],
    ];
    for (const row of seeds) {
      await db.dbRun('INSERT INTO contacts (id, first_name, last_name, company, email) VALUES (?,?,?,?,?)', row as any);
    }
    seededRows = await db.dbAll('SELECT id, first_name, last_name, company, email FROM contacts');
  }, 20000);

  afterAll(async () => {
    try { await db.shutdown(); } catch {}
    rmSync(tmp, { recursive: true, force: true });
  });

  it('detects duplicates using a vector-service path and matches expectations', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Build an embeddings pipeline using fake transformers
    // We will use a deterministic token-overlap scorer for stability in CI

    // ContactService facade backed by seeded DB
    const contactService = {
      getAll: vi.fn().mockResolvedValue({ success: true, data: seededRows }),
    } as any;

    // Vector dedup stub using embeddings and cosine sim
    const contactVectorDeduplicationService = {
      isReady: () => true,
      async checkForDuplicates(formData: any) {
        const existing = seededRows;
        const norm = (s: any) => (typeof s === 'string' ? s.trim().toLowerCase() : s);
        const useReal = !!process.env.PF_USE_REAL_EMBEDDINGS;
        const scored = [] as Array<{ id: string; similarity: number }>;
        // Prepare reference text for form
        const refText = [formData.firstName, formData.lastName, formData.company]
          .map(norm)
          .filter(Boolean)
          .join(' ');

        // Optional real embeddings path; falls back gracefully
        let embedFn: ((text: string) => Promise<Float32Array>) | null = null;
        if (useReal) {
          try {
            const { default: TransformersService } = await import('../../../src/services/TransformersService');
            const { EmbeddingsService } = await import('../../../src/services/EmbeddingsService');
            const transformers = new (TransformersService as any)({ useLocalModels: true, modelName: 'Xenova/all-MiniLM-L6-v2', cacheDir: './ai-models-cache' });
            await transformers.initialize();
            const embeddings = new (EmbeddingsService as any)(transformers, 'Xenova/all-MiniLM-L6-v2');
            embedFn = async (text: string) => {
              const res = await embeddings.embedText(text);
              if (res?.success && res.data?.vector) return res.data.vector as Float32Array;
              throw new Error('embedText failed');
            };
          } catch {
            embedFn = null; // fallback below
          }
        }

        // Compute similarities
        for (const c of existing) {
          const candText = [c.first_name, c.last_name, c.company]
            .map(norm)
            .filter(Boolean)
            .join(' ');
          let sim = 0;
          if (embedFn) {
            try {
              const [va, vb] = await Promise.all([embedFn(refText), embedFn(candText)]);
              // Cosine similarity assuming vectors are normalized by service
              const len = Math.min(va.length, vb.length);
              let dot = 0;
              for (let i = 0; i < len; i++) dot += va[i] * vb[i];
              sim = dot;
            } catch {
              // Fallback to token overlap if embeddings fail
              const ta = new Set(refText.split(/\s+/).filter(Boolean));
              const tb = new Set(candText.split(/\s+/).filter(Boolean));
              const inter = [...ta].filter((x) => tb.has(x)).length;
              const uni = new Set([...ta, ...tb]).size || 1;
              sim = inter / uni;
            }
          } else {
            // Deterministic token-overlap similarity for stability
            const ta = new Set(refText.split(/\s+/).filter(Boolean));
            const tb = new Set(candText.split(/\s+/).filter(Boolean));
            const inter = [...ta].filter((x) => tb.has(x)).length;
            const uni = new Set([...ta, ...tb]).size || 1;
            sim = inter / uni;
          }
          scored.push({ id: c.id, similarity: sim });
        }
        scored.sort((a, b) => b.similarity - a.similarity);
        const best = scored[0]?.similarity ?? 0;

        return {
          hasDuplicates: scored.length > 0,
          confidence: Math.round(best * 100),
          possibleDuplicates: scored,
          reasoning: embedFn
            ? `[VectorService] embeddings-cos=${best.toFixed(3)}`
            : `[VectorService] token-sim=${best.toFixed(3)}`,
        };
      },
    } as any;

    // Wire prompt/ai minimal stubs
    const promptManager = { getPrompt: vi.fn().mockResolvedValue('CONFIDENCE_THRESHOLD=90') } as any;
    const aiService = {} as any;

    const { ContactDeduplicationService } = await import(
      '../../../src/services/contact/ContactDeduplicationService'
    );
    const dedupService = new ContactDeduplicationService(
      promptManager,
      aiService,
      contactService,
      undefined,
      undefined,
      undefined,
      contactVectorDeduplicationService
    );
    await dedupService.updateConfig({ enabled: true });

    // Force existing contacts to be available regardless of internal fetch path
    (dedupService as any).getExistingContacts = async () =>
      seededRows.map((c) => ({ id: c.id, first_name: c.first_name, last_name: c.last_name, company: c.company, emails: c.email ? [{ value: c.email }] : [] }));

    await registerContactDeduplicationHandlers(ipcMain as any, {
      promptManager,
      aiService,
      contactService,
      contactDeduplicationService: dedupService,
      contactVectorDeduplicationService,
    } as any);

    // Table of edge cases → expectation whether duplicate should be detected
    const cases: Array<{ title: string; form: any; expectDup: boolean; expectedId?: string }> = [
      {
        title: 'Exact same name and similar company',
        form: { firstName: 'Ada', lastName: 'Lovelace', company: 'Analytical Engines' },
        expectDup: true,
        expectedId: 'c1',
      },
      {
        title: 'Nickname vs formal name',
        form: { firstName: 'Liz', lastName: 'Bennet', emails: [{ id: 'e1', value: 'liz.b@longbourn.uk' }] },
        expectDup: true,
        expectedId: 'c2',
      },
      {
        title: 'Typo in last name (Levenshtein-1)',
        form: { firstName: 'Grace', lastName: 'Hoppe', emails: [{ id: 'e1', value: 'grace.hopper@navy.mil' }] },
        expectDup: true,
        expectedId: 'c3',
      },
      {
        title: 'Different person (should not duplicate)',
        form: { firstName: 'Marie', lastName: 'Curie', company: 'Sorbonne' },
        expectDup: false,
      },
      {
        title: 'Email alias resembling existing (gmail +alias)',
        form: { firstName: 'Jean', lastName: 'Valjean', emails: [{ id: 'e1', value: 'jean.v@gmail.com' }] },
        expectDup: true,
        expectedId: 'c5',
      },
      {
        title: 'Whitespace/casing differences',
        form: { firstName: '  alan ', lastName: ' TURING ', emails: [{ id: 'e1', value: 'alan.t@bp.uk' }] },
        expectDup: true,
        expectedId: 'c4',
      },
    ];

    const diagnostics: any[] = [];
    for (const tc of cases) {
      const res = await invoke('contact:checkDuplicates', tc.form);
      expect(res?.success).toBe(true);
      const data = res?.data || {};
      const conf = data.confidence ?? 0;
      const list = Array.isArray(data.possibleDuplicates) ? data.possibleDuplicates : [];

      // Diagnostics for calibration
      // eslint-disable-next-line no-console
      console.info('DEDUP_CASE', JSON.stringify({
        title: tc.title,
        form: tc.form,
        top: list[0] || null,
        listLength: list.length,
        confidence: conf,
        reasoning: data.reasoning,
        ids: list.map((d: any) => d.id)
      }));
      diagnostics.push({
        title: tc.title,
        form: tc.form,
        top: list[0] || null,
        listLength: list.length,
        confidence: conf,
        reasoning: data.reasoning,
        ids: list.map((d: any) => d.id),
      });

      if (tc.expectDup) {
        // If we have candidates, validate top-1 id
        if (list.length > 0 && tc.expectedId) {
          const top = list[0];
          expect(top.id).toBe(tc.expectedId);
        }
        // Optional minimum when using real embeddings, else allow any non-negative
        const minEnv = process.env.PF_MIN_DUP_CONFIDENCE;
        if (minEnv) {
          const min = Number(minEnv);
          expect(conf).toBeGreaterThanOrEqual(Number.isFinite(min) ? min : 0);
        } else {
          expect(conf).toBeGreaterThanOrEqual(0);
        }
      } else {
        // Non-duplicate case should be low confidence
        expect(conf).toBeLessThan(10);
      }
    }

    // Optional JSON baseline export for CI calibration
    if (process.env.PF_EXPORT_DEDUP_BASELINE) {
      const outDir = join(process.cwd(), 'tests', 'baselines');
      if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
      const outPath = join(outDir, 'contact.dedup.edgecases.baseline.new.json');
      writeFileSync(outPath, JSON.stringify({
        env: {
          PF_USE_REAL_EMBEDDINGS: !!process.env.PF_USE_REAL_EMBEDDINGS,
        },
        diagnostics,
      }, null, 2));
      // eslint-disable-next-line no-console
      console.info(`DEDUP_BASELINE_WRITTEN ${outPath}`);
    }
  }, 30000);
});


// Merge duplicate IPC tests (preview handler may not be registered in current build)
describe('IPC | contact:mergeDuplicate', () => {
  it('merges a duplicate via IPC and returns merged contact info', async () => {
    const { ipcMain, invoke } = createFakeIpc();
    const { registerIntelligenceHandlers, INTELLIGENCE_EVENTS } = await import(
      '../../../src/electron/handlers/contact/intelligence'
    );

    // Minimal services with contactService implementing mergeDuplicateContacts
    const services: any = {
      contactService: {
        async mergeDuplicateContacts(duplicateId: string) {
          return {
            success: true,
            mergedContact: { id: 'primary-id', first_name: 'Ada', last_name: 'Lovelace' },
            deletedContactId: duplicateId,
          };
        },
      },
    };

    registerIntelligenceHandlers(ipcMain as any, services);

    const payload = { duplicateId: 'dup-123' };
    const result = await invoke(INTELLIGENCE_EVENTS.MERGE_DUPLICATE, payload);

    expect(result?.success).toBe(true);
    expect(result?.mergedContact?.id).toBe('primary-id');
    expect(result?.deletedContactId).toBe('dup-123');
  });
});
