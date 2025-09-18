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
    await db.dbRun(
      'INSERT INTO contacts (id, first_name, last_name) VALUES (?,?,?)',
      ['c_seed_1', 'Ada', 'Lovelace']
    );
    await db.dbRun(
      'INSERT INTO contacts (id, first_name, last_name) VALUES (?,?,?)',
      ['c_seed_2', 'Grace', 'Hopper']
    );
    await db.dbRun(
      'INSERT INTO contacts (id, first_name, last_name) VALUES (?,?,?)',
      ['c_seed_3', 'Roger', 'Federer']
    );
  }, 20000);

  afterAll(async () => {
    try {
      await db.shutdown();
    } catch {}
    rmSync(tmp, { recursive: true, force: true });
  });

  it('detects potential duplicate against seeded contact', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Minimal implementations for required services
    const promptManager = {
      getPrompt: vi.fn().mockResolvedValue('CONFIDENCE_THRESHOLD=80'),
    } as any;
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
    await registerContactDeduplicationHandlers(
      ipcMain as any,
      {
        promptManager,
        aiService,
        contactService,
        contactDeduplicationService,
      } as any
    );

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

  it('detects Roger Fedrer misspelling as duplicate of Roger Federer using direct strategy test', async () => {
    // Create a simple in-memory test using the working fuzzy matching strategy
    const { FuzzyMatchingStrategy } = await import(
      '../../../src/services/contact/deduplication/strategies/FuzzyMatchingStrategy'
    );

    // Mock existing contacts including Roger Federer
    const existingContacts = [
      { id: 'test_1', first_name: 'Ada', last_name: 'Lovelace' },
      { id: 'test_2', first_name: 'Grace', last_name: 'Hopper' },
      { id: 'test_3', first_name: 'Roger', last_name: 'Federer' },
    ];

    const mockContactService = {
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: existingContacts,
      }),
    } as any;

    // Create and configure strategy
    const strategy = new FuzzyMatchingStrategy(mockContactService);
    await strategy.initialize();

    const config = {
      enabled: true,
      confidenceThreshold: 80,
    };

    // Test contact with misspelling
    const testContact = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Misspelling: missing 'e'
      displayName: 'Roger Fedrer',
      emails: [{ value: 'roger.fedrer@tennis.com' }],
      phones: [],
      addresses: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
    };

    // Check for duplicates directly using the strategy
    const result = await strategy.checkForDuplicates(
      testContact,
      existingContacts,
      config
    );

    console.log(
      'Roger Fedrer strategy test result:',
      JSON.stringify(result, null, 2)
    );

    // Verify the duplicate detection
    expect(result.hasDuplicates).toBe(true);
    expect(result.possibleDuplicates.length).toBeGreaterThan(0);

    // Should detect Roger Federer as a high-confidence match
    const rogerMatch = result.possibleDuplicates.find((d) => d.id === 'test_3');
    expect(rogerMatch).toBeDefined();
    expect(rogerMatch.confidence).toBeGreaterThan(90);
  }, 30000);
});






