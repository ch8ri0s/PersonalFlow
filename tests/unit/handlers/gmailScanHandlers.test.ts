/**
 * Tests for Gmail Scan Handlers (Story 5.2)
 *
 * Tests the actual scan-related IPC handlers from gmailScanSuggestions.ts:
 * - gmail:scan:start
 * - gmail:scan:progress
 * - gmail:scan:cancel
 * - gmail:scan:status
 * - gmail:scan:createSuggestions
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  registerGmailScanHandlers,
  createSuggestionsFromScan,
} from '../../../src/plugins/gmail/handlers/gmailScanSuggestions';
import type { GmailHandlerServices } from '../../../src/plugins/gmail/handlers/handler-services.types';

// Mock dependencies
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../src/electron/windowManager', () => ({
  getMainWindow: vi.fn(() => ({
    isDestroyed: vi.fn().mockReturnValue(false),
    webContents: { send: vi.fn() },
  })),
}));

const { mockProcessDiscoveredContacts } = vi.hoisted(() => ({
  mockProcessDiscoveredContacts: vi.fn().mockResolvedValue({
    success: true,
    data: {
      total_discovered: 2,
      suggestions_created: 2,
      duplicates_skipped: 0,
      noise_filtered: 0,
    },
  }),
}));
vi.mock(
  '../../../src/services/kg/integrations/ContactSuggestionPipeline',
  () => {
    const MockClass = vi.fn().mockImplementation(function (this: any) {
      this.processDiscoveredContacts = mockProcessDiscoveredContacts;
    });
    return { ContactSuggestionPipeline: MockClass };
  }
);

describe('Gmail Scan Handlers - Factory Pattern', () => {
  let registeredHandlers: Map<string, any>;
  let mockServices: GmailHandlerServices;
  let mockScanService: any;
  let mockSuggestionRepo: any;

  beforeEach(() => {
    vi.clearAllMocks();

    registeredHandlers = new Map();

    const factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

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
          duplicates_skipped: 0,
          started_at: '2024-01-01T00:00:00Z',
        },
      }),
      cancelScan: vi.fn().mockResolvedValue({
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
      setDuplicateDetectionDeps: vi.fn(),
      getLastScanTimestamp: vi.fn().mockResolvedValue(null),
    };

    mockSuggestionRepo = {
      create: vi.fn().mockResolvedValue({ id: 'sug-1' }),
      findWithOptions: vi.fn().mockResolvedValue([]),
    };

    mockServices = {
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
    } as any;

    registerGmailScanHandlers(factory, mockServices);
  });

  function getHandler(channel: string) {
    const config = registeredHandlers.get(channel);
    if (!config) throw new Error(`Handler not registered: ${channel}`);
    return config.handler;
  }

  describe('handler registration', () => {
    it('registers all expected channels', () => {
      expect(registeredHandlers.has('gmail:scan:start')).toBe(true);
      expect(registeredHandlers.has('gmail:scan:progress')).toBe(true);
      expect(registeredHandlers.has('gmail:scan:cancel')).toBe(true);
      expect(registeredHandlers.has('gmail:scan:status')).toBe(true);
      expect(registeredHandlers.has('gmail:scan:createSuggestions')).toBe(true);
      expect(registeredHandlers.has('gmail:refresh')).toBe(true);
      expect(registeredHandlers.has('gmail:scan:last-timestamp')).toBe(true);
    });
  });

  // --- gmail:scan:start ---

  describe('gmail:scan:start', () => {
    it('starts scan successfully', async () => {
      const handler = getHandler('gmail:scan:start');
      const result = await handler({ incremental: false });

      expect(result.success).toBe(true);
      expect(mockScanService.startScan).toHaveBeenCalledWith({
        incremental: false,
        max_emails: undefined,
      });
    });

    it('sets up progress callback', async () => {
      const handler = getHandler('gmail:scan:start');
      await handler({ incremental: false });

      expect(mockScanService.onProgress).toHaveBeenCalledWith(
        expect.any(Function)
      );
    });

    it('returns error when scan service unavailable', async () => {
      (mockServices as any).gmailScanService = null;
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerGmailScanHandlers(factory, mockServices);

      const handler = getHandler('gmail:scan:start');
      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail scan service not available');
    });

    it('passes incremental and max_emails params', async () => {
      const handler = getHandler('gmail:scan:start');
      await handler({ incremental: true, max_emails: 1000 });

      expect(mockScanService.startScan).toHaveBeenCalledWith({
        incremental: true,
        max_emails: 1000,
      });
    });
  });

  // --- gmail:scan:progress ---

  describe('gmail:scan:progress', () => {
    it('returns scan progress successfully', async () => {
      const handler = getHandler('gmail:scan:progress');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.scanned_emails).toBe(250);
      expect(result.data.total_emails).toBe(500);
    });

    it('returns error when service unavailable', async () => {
      (mockServices as any).gmailScanService = null;
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerGmailScanHandlers(factory, mockServices);

      const handler = getHandler('gmail:scan:progress');
      const result = await handler({});

      expect(result.success).toBe(false);
    });
  });

  // --- gmail:scan:cancel ---

  describe('gmail:scan:cancel', () => {
    it('cancels scan successfully', async () => {
      const handler = getHandler('gmail:scan:cancel');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(mockScanService.cancelScan).toHaveBeenCalled();
    });

    it('returns error when service unavailable', async () => {
      (mockServices as any).gmailScanService = null;
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerGmailScanHandlers(factory, mockServices);

      const handler = getHandler('gmail:scan:cancel');
      const result = await handler({});

      expect(result.success).toBe(false);
    });
  });

  // --- gmail:scan:status ---

  describe('gmail:scan:status', () => {
    it('returns progress when service available', async () => {
      const handler = getHandler('gmail:scan:status');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.status).toBe('scanning');
    });

    it('returns default idle status when service unavailable', async () => {
      (mockServices as any).gmailScanService = null;
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerGmailScanHandlers(factory, mockServices);

      const handler = getHandler('gmail:scan:status');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.status).toBe('idle');
      expect(result.data.total_emails).toBe(0);
    });
  });

  // --- gmail:scan:createSuggestions ---

  describe('gmail:scan:createSuggestions', () => {
    it('creates suggestions from discovered contacts via pipeline', async () => {
      const handler = getHandler('gmail:scan:createSuggestions');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.total_discovered).toBe(2);
      expect(result.data.suggestions_created).toBe(2);
    });

    it('returns error when scan service unavailable', async () => {
      (mockServices as any).gmailScanService = null;
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerGmailScanHandlers(factory, mockServices);

      const handler = getHandler('gmail:scan:createSuggestions');
      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('returns error when suggestion repo unavailable', async () => {
      (mockServices as any).suggestionRepository = null;
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerGmailScanHandlers(factory, mockServices);

      const handler = getHandler('gmail:scan:createSuggestions');
      const result = await handler({});

      expect(result.success).toBe(false);
    });

    it('returns error when no contacts discovered', async () => {
      mockScanService.getDiscoveredContacts.mockReturnValue({
        success: false,
        data: null,
      });

      const handler = getHandler('gmail:scan:createSuggestions');
      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('No discovered contacts available');
    });
  });

  // --- createSuggestionsFromScan (exported function) ---

  describe('createSuggestionsFromScan', () => {
    it('delegates to ContactSuggestionPipeline.processDiscoveredContacts', async () => {
      const result = await createSuggestionsFromScan(
        mockScanService,
        mockSuggestionRepo
      );

      expect(result.success).toBe(true);
      expect(mockScanService.getDiscoveredContacts).toHaveBeenCalled();
    });

    it('returns error when getDiscoveredContacts fails', async () => {
      mockScanService.getDiscoveredContacts.mockReturnValue({
        success: false,
        data: null,
      });

      const result = await createSuggestionsFromScan(
        mockScanService,
        mockSuggestionRepo
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('No discovered contacts available');
    });
  });

  // --- gmail:scan:last-timestamp ---

  describe('gmail:scan:last-timestamp', () => {
    it('returns last scan timestamp', async () => {
      mockScanService.getLastScanTimestamp.mockResolvedValue(
        '2024-06-01T12:00:00Z'
      );

      const handler = getHandler('gmail:scan:last-timestamp');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.last_scan_at).toBe('2024-06-01T12:00:00Z');
    });

    it('returns null when no previous scan', async () => {
      const handler = getHandler('gmail:scan:last-timestamp');
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.last_scan_at).toBeNull();
    });
  });
});
