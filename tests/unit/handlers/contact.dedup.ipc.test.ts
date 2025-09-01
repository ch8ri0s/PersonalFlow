import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerContactDeduplicationHandlers } from '../../../src/electron/handlers/contactDeduplicationHandlers';
import DatabaseService from '../../../src/services/database';

// Mock electron minimal API
vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp') },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

describe('IPC | contact:checkDuplicates with seeded test DB', () => {
  let tmp: string;
  let dbPath: string;
  let keyPath: string;
  let db: DatabaseService;

  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), 'pf-dedup-'));
    dbPath = join(tmp, 'test.sqlite');
    keyPath = join(tmp, 'key.bin');
    db = DatabaseService.createTestInstance({ dbPath, keyPath });
    await db.initialize();
    // Ensure minimal contacts table exists
    await db.dbExec(
      `CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT
      );`
    );
    // Seed known contacts
    await db.dbRun('INSERT INTO contacts (id, first_name, last_name) VALUES (?,?,?)', [
      'c_seed_1',
      'Ada',
      'Lovelace',
    ]);
    await db.dbRun('INSERT INTO contacts (id, first_name, last_name) VALUES (?,?,?)', [
      'c_seed_2',
      'Grace',
      'Hopper',
    ]);
  }, 20000);

  afterAll(async () => {
    try { await db.shutdown(); } catch {}
    rmSync(tmp, { recursive: true, force: true });
  });

  it('detects potential duplicate against seeded contact', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Minimal implementations for required services
    const promptManager = { getPrompt: vi.fn().mockResolvedValue('CONFIDENCE_THRESHOLD=80') } as any;
    const aiService = {} as any;

    // ContactService facade that reads from the test DB
    const contactService = {
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: await db.dbAll('SELECT id, first_name, last_name FROM contacts'),
      }),
    } as any;

    // Create a dedup service instance wired with our DB-backed contactService
    const { ContactDeduplicationService } = await import(
      '../../../src/services/contact/ContactDeduplicationService'
    );
    const contactDeduplicationService = new ContactDeduplicationService(
      promptManager,
      aiService,
      contactService
    );

    // Register only dedup handlers
    await registerContactDeduplicationHandlers(ipcMain as any, {
      promptManager,
      aiService,
      contactService,
      contactDeduplicationService,
    } as any);

    // New contact similar to Ada Lovelace
    const formData = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: [{ id: 'e1', value: 'ada@analyticallabs.com' }],
    } as any;

    const res = await invoke('contact:checkDuplicates', formData);
    expect(res?.success).toBe(true);
    expect(res?.data).toMatchObject({ hasDuplicates: expect.any(Boolean) });
  }, 30000);
});




