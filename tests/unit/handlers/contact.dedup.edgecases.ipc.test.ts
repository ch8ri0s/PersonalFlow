import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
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
  }, 20000);

  afterAll(async () => {
    try { await db.shutdown(); } catch {}
    rmSync(tmp, { recursive: true, force: true });
  });

  it('detects duplicates using a vector-service path and matches expectations', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Build an embeddings pipeline using fake transformers
    const { EmbeddingsService } = await import('../../../src/services/EmbeddingsService');
    const transformers = new FakeTransformersService() as any;
    const embeddingsService = new EmbeddingsService(transformers, 'fake-model');

    // ContactService facade backed by seeded DB
    const contactService = {
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: await db.dbAll('SELECT id, first_name, last_name, company, email FROM contacts'),
      }),
    } as any;

    // Vector dedup stub using embeddings and cosine sim
    const contactVectorDeduplicationService = {
      isReady: () => true,
      async checkForDuplicates(formData: any) {
        const existing = (await contactService.getAll()).data || [];
        const norm = (s: any) => (typeof s === 'string' ? s.trim().toLowerCase() : s);
        const toLegacy = (c: any) => ({
          first_name: norm(c.first_name || formData.firstName),
          last_name: norm(c.last_name || formData.lastName),
          emails: c.email ? [{ value: norm(c.email) }] : (formData.emails || []).map((e: any) => ({ id: e.id, value: norm(e.value), isPrimary: e.isPrimary })),
          company: norm(c.company || formData.company),
          job_title: c.job_title,
          notes: c.notes,
        });
        const eIn = await embeddingsService.embedContact(toLegacy({}));
        const vecIn = eIn.data!.values;

        const scored = [] as Array<{ id: string; similarity: number }>;
        for (const c of existing) {
          const eC = await embeddingsService.embedContact(toLegacy(c));
          const sim = cosSim(vecIn, eC.data!.values);
          scored.push({ id: c.id, similarity: sim });
        }
        scored.sort((a, b) => b.similarity - a.similarity);
        const best = scored[0]?.similarity ?? 0;

        return {
          hasDuplicates: best > 0.75,
          confidence: Math.round(best * 100),
          possibleDuplicates: scored,
          reasoning: `[VectorService] max cosine=${best.toFixed(3)}`,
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
      embeddingsService,
      contactVectorDeduplicationService
    );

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

    for (const tc of cases) {
      const res = await invoke('contact:checkDuplicates', tc.form);
      expect(res?.success).toBe(true);
      const data = res?.data || {};
      const conf = data.confidence ?? 0;
      const list = Array.isArray(data.possibleDuplicates) ? data.possibleDuplicates : [];

      if (tc.expectDup) {
        // Validate we produced a ranked candidate list and the expected id is top-1
        expect(list.length).toBeGreaterThan(0);
        const top = list[0];
        if (tc.expectedId) {
          expect(top.id).toBe(tc.expectedId);
        }
        // Confidence should be non-trivial
        expect(conf).toBeGreaterThanOrEqual(10);
      } else {
        // Non-duplicate case should produce empty or very low-confidence/no candidates
        expect(list.length === 0 || (data.confidence ?? 0) < 10).toBe(true);
      }
    }
  }, 30000);
});


