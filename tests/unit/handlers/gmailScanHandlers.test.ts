/**
 * Tests for Gmail Scan Handlers (Story 5.2)
 *
 * Tests the scan-related IPC handlers:
 * - gmail:scan:start
 * - gmail:scan:progress
 * - gmail:scan:cancel
 * - gmail:scan:status
 * - gmail:scan:createSuggestions
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('Gmail Scan Handler Logic', () => {
  let mockScanService: any;
  let mockSuggestionRepo: any;
  let mockMainWindow: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockScanService = {
      startScan: vi.fn().mockResolvedValue({
        success: true,
        data: { status: 'scanning' },
      }),
      getProgress: vi.fn().mockReturnValue({
        success: true,
        data: {
          status: 'scanning',
          total_emails: 500,
          scanned_emails: 250,
          discovered_contacts: 12,
        },
      }),
      cancelScan: vi.fn().mockReturnValue({
        success: true,
        data: { status: 'cancelled' },
      }),
      getDiscoveredContacts: vi.fn().mockReturnValue({
        success: true,
        data: [
          {
            email: 'alice@example.com',
            name: 'Alice Smith',
            first_seen_at: '2024-01-01',
            last_seen_at: '2024-06-01',
            occurrence_count: 5,
          },
          {
            email: 'bob@example.com',
            name: 'Bob Jones',
            first_seen_at: '2024-02-01',
            last_seen_at: '2024-05-01',
            occurrence_count: 15,
          },
        ],
      }),
      onProgress: vi.fn(),
    };

    mockSuggestionRepo = {
      create: vi.fn().mockResolvedValue({ id: 'sug-1' }),
      findWithOptions: vi.fn().mockResolvedValue([]),
    };

    mockMainWindow = {
      isDestroyed: vi.fn().mockReturnValue(false),
      webContents: {
        send: vi.fn(),
      },
    };
  });

  // --- gmail:scan:start ---

  describe('gmail:scan:start', () => {
    async function simulateScanStart(
      services: { gmailScanService?: any },
      params: { incremental?: boolean; max_emails?: number } = {},
      mainWindow: any = mockMainWindow,
    ) {
      const { gmailScanService } = services;

      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        gmailScanService.onProgress((progress: any) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('gmail:scan:progress', progress);
          }
        });
      }

      return await gmailScanService.startScan({
        incremental: params.incremental,
        max_emails: params.max_emails,
      });
    }

    it('starts scan successfully', async () => {
      const result = await simulateScanStart(
        { gmailScanService: mockScanService },
        { incremental: false },
      );

      expect(result.success).toBe(true);
      expect(mockScanService.startScan).toHaveBeenCalledWith({
        incremental: false,
        max_emails: undefined,
      });
    });

    it('sets up progress callback to main window', async () => {
      await simulateScanStart({ gmailScanService: mockScanService });

      expect(mockScanService.onProgress).toHaveBeenCalledWith(expect.any(Function));

      // Invoke the callback to verify it sends to main window
      const progressCb = mockScanService.onProgress.mock.calls[0][0];
      const fakeProgress = { status: 'scanning', scanned_emails: 100 };
      progressCb(fakeProgress);

      expect(mockMainWindow.webContents.send).toHaveBeenCalledWith(
        'gmail:scan:progress',
        fakeProgress,
      );
    });

    it('does not send progress if window is destroyed', async () => {
      await simulateScanStart({ gmailScanService: mockScanService });

      const progressCb = mockScanService.onProgress.mock.calls[0][0];
      mockMainWindow.isDestroyed.mockReturnValue(true);
      progressCb({ status: 'scanning' });

      expect(mockMainWindow.webContents.send).not.toHaveBeenCalled();
    });

    it('returns error when scan service unavailable', async () => {
      const result = await simulateScanStart({ gmailScanService: null });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail scan service not available');
    });

    it('passes incremental and max_emails params', async () => {
      await simulateScanStart(
        { gmailScanService: mockScanService },
        { incremental: true, max_emails: 1000 },
      );

      expect(mockScanService.startScan).toHaveBeenCalledWith({
        incremental: true,
        max_emails: 1000,
      });
    });
  });

  // --- gmail:scan:progress ---

  describe('gmail:scan:progress', () => {
    async function simulateGetProgress(services: { gmailScanService?: any }) {
      const { gmailScanService } = services;

      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }

      return gmailScanService.getProgress();
    }

    it('returns scan progress successfully', async () => {
      const result = await simulateGetProgress({
        gmailScanService: mockScanService,
      });

      expect(result.success).toBe(true);
      expect(result.data.scanned_emails).toBe(250);
      expect(result.data.total_emails).toBe(500);
    });

    it('returns error when service unavailable', async () => {
      const result = await simulateGetProgress({ gmailScanService: null });

      expect(result.success).toBe(false);
    });
  });

  // --- gmail:scan:cancel ---

  describe('gmail:scan:cancel', () => {
    async function simulateCancelScan(services: { gmailScanService?: any }) {
      const { gmailScanService } = services;

      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }

      return gmailScanService.cancelScan();
    }

    it('cancels scan successfully', async () => {
      const result = await simulateCancelScan({
        gmailScanService: mockScanService,
      });

      expect(result.success).toBe(true);
      expect(mockScanService.cancelScan).toHaveBeenCalled();
    });

    it('returns error when service unavailable', async () => {
      const result = await simulateCancelScan({ gmailScanService: null });

      expect(result.success).toBe(false);
    });
  });

  // --- gmail:scan:status ---

  describe('gmail:scan:status', () => {
    const DEFAULT_SCAN_STATUS = {
      status: 'idle' as const,
      total_emails: 0,
      scanned_emails: 0,
      discovered_contacts: 0,
    };

    async function simulateGetStatus(services: { gmailScanService?: any }) {
      const { gmailScanService } = services;

      if (!gmailScanService) {
        return { success: true, data: DEFAULT_SCAN_STATUS };
      }

      return gmailScanService.getProgress();
    }

    it('returns progress when service available', async () => {
      const result = await simulateGetStatus({
        gmailScanService: mockScanService,
      });

      expect(result.success).toBe(true);
      expect(result.data.status).toBe('scanning');
    });

    it('returns default idle status when service unavailable', async () => {
      const result = await simulateGetStatus({ gmailScanService: null });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(DEFAULT_SCAN_STATUS);
      expect(result.data.status).toBe('idle');
    });
  });

  // --- gmail:scan:createSuggestions ---

  describe('gmail:scan:createSuggestions', () => {
    async function simulateCreateSuggestions(services: {
      gmailScanService?: any;
      suggestionRepository?: any;
    }) {
      const { gmailScanService, suggestionRepository: suggestionRepo } = services;

      if (!gmailScanService || !suggestionRepo) {
        return { success: false, error: 'Required services not available' };
      }

      const contactsResult = gmailScanService.getDiscoveredContacts();
      if (!contactsResult.success || !contactsResult.data) {
        return { success: false, error: 'No discovered contacts available' };
      }

      const contacts = contactsResult.data;
      let created = 0;
      let skippedDuplicates = 0;
      const CONFIDENCE_NORMALIZATION_FACTOR = 10;

      // Guard: load existing pending suggestions
      const existingPending = new Set<string>();
      try {
        const pending = await suggestionRepo.findWithOptions({
          status: 'pending',
          suggestionType: 'contact',
          sourceContext: 'gmail_scan',
          limit: 10000,
        });
        for (const s of pending) {
          const email = (s.payload as any)?.email;
          if (email && typeof email === 'string') {
            existingPending.add(email.toLowerCase());
          }
        }
      } catch {
        // Non-fatal
      }

      const filteredContacts = contacts.filter((c: any) => {
        if (existingPending.has(c.email.toLowerCase())) {
          skippedDuplicates++;
          return false;
        }
        return true;
      });

      const results = await Promise.allSettled(
        filteredContacts.map((contact: any) =>
          suggestionRepo.create({
            suggestionType: 'contact',
            payload: {
              email: contact.email,
              name: contact.name || null,
              first_seen_at: contact.first_seen_at,
              last_seen_at: contact.last_seen_at,
              occurrence_count: contact.occurrence_count,
            },
            confidence: Math.min(
              contact.occurrence_count / CONFIDENCE_NORMALIZATION_FACTOR,
              1.0,
            ),
            sourceContext: 'gmail_scan',
          }),
        ),
      );

      for (const result of results) {
        if (result.status === 'fulfilled') created++;
      }

      return {
        success: true,
        data: {
          total_discovered: contacts.length,
          suggestions_created: created,
          duplicates_skipped: skippedDuplicates,
        },
      };
    }

    it('creates suggestions from discovered contacts', async () => {
      const result = await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: mockSuggestionRepo,
      });

      expect(result.success).toBe(true);
      expect(result.data.total_discovered).toBe(2);
      expect(result.data.suggestions_created).toBe(2);
      expect(mockSuggestionRepo.create).toHaveBeenCalledTimes(2);
    });

    it('calculates confidence correctly (capped at 1.0)', async () => {
      await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: mockSuggestionRepo,
      });

      // alice: 5/10 = 0.5
      expect(mockSuggestionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          confidence: 0.5,
          payload: expect.objectContaining({ email: 'alice@example.com' }),
        }),
      );

      // bob: 15/10 = 1.5, capped at 1.0
      expect(mockSuggestionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          confidence: 1.0,
          payload: expect.objectContaining({ email: 'bob@example.com' }),
        }),
      );
    });

    it('returns error when scan service unavailable', async () => {
      const result = await simulateCreateSuggestions({
        gmailScanService: null,
        suggestionRepository: mockSuggestionRepo,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('returns error when suggestion repo unavailable', async () => {
      const result = await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: null,
      });

      expect(result.success).toBe(false);
    });

    it('returns error when no contacts discovered', async () => {
      mockScanService.getDiscoveredContacts.mockReturnValue({
        success: false,
        data: null,
      });

      const result = await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: mockSuggestionRepo,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No discovered contacts available');
    });

    it('skips contacts that already have pending suggestions (duplicate guard)', async () => {
      mockSuggestionRepo.findWithOptions.mockResolvedValue([
        { payload: { email: 'alice@example.com' } },
      ]);

      const result = await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: mockSuggestionRepo,
      });

      expect(result.success).toBe(true);
      expect(result.data.suggestions_created).toBe(1);
      expect(result.data.duplicates_skipped).toBe(1);
      // Only bob should have been created
      expect(mockSuggestionRepo.create).toHaveBeenCalledTimes(1);
      expect(mockSuggestionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ email: 'bob@example.com' }),
        }),
      );
    });

    it('handles findWithOptions failure gracefully (proceeds without dedup)', async () => {
      mockSuggestionRepo.findWithOptions.mockRejectedValue(new Error('DB error'));

      const result = await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: mockSuggestionRepo,
      });

      expect(result.success).toBe(true);
      expect(result.data.suggestions_created).toBe(2);
      expect(result.data.duplicates_skipped).toBe(0);
    });

    it('handles partial create failures', async () => {
      mockSuggestionRepo.create
        .mockResolvedValueOnce({ id: 'sug-1' })
        .mockRejectedValueOnce(new Error('Constraint violation'));

      const result = await simulateCreateSuggestions({
        gmailScanService: mockScanService,
        suggestionRepository: mockSuggestionRepo,
      });

      expect(result.success).toBe(true);
      expect(result.data.suggestions_created).toBe(1);
      expect(result.data.total_discovered).toBe(2);
    });
  });
});
