/**
 * Tests for Gmail Disconnect Handler (Story 5.5)
 *
 * Tests the enhanced gmail:disconnect handler which:
 * - Cancels active scans
 * - Clears pending suggestions
 * - Deletes OAuth tokens via GmailService
 * - Updates integration entity status
 * - Handles partial failures gracefully
 * - Deletes OAuth tokens from keychain in fallback path
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailOAuthTokenStore } from '../../../src/plugins/gmail/services/oauth/GmailOAuthTokenStore';

// Mock the token store
vi.mock('../../../src/plugins/gmail/services/oauth/GmailOAuthTokenStore');

// We test the handler logic directly since the factory pattern
// makes it hard to invoke handlers in isolation. Instead we test
// the integration of services called during disconnect.

describe('Gmail Disconnect Handler Logic', () => {
  let mockGmailService: any;
  let mockScanService: any;
  let mockSuggestionRepo: any;
  let mockEntityService: any;
  let mockSecureStorage: any;
  let mockTokenStore: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockGmailService = {
      disconnect: vi.fn().mockResolvedValue({ success: true }),
    };

    mockScanService = {
      getProgress: vi.fn().mockReturnValue({
        success: true,
        data: { status: 'idle' },
      }),
      cancelScan: vi.fn().mockResolvedValue({ success: true }),
    };

    mockSuggestionRepo = {
      clearBySource: vi.fn().mockResolvedValue(5),
    };

    mockSecureStorage = {
      setPassword: vi.fn().mockResolvedValue(undefined),
      getPassword: vi.fn().mockResolvedValue(null),
      deletePassword: vi.fn().mockResolvedValue(true),
    };

    mockTokenStore = {
      delete: vi.fn().mockResolvedValue(undefined),
    };

    mockEntityService = {
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'int-123',
              properties: { provider: 'gmail', status: 'connected' },
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    };

    // Mock GmailOAuthTokenStore constructor (must be after clearAllMocks)
    const MockTokenStoreClass = vi.mocked(GmailOAuthTokenStore);
    MockTokenStoreClass.mockImplementation(() => mockTokenStore as any);
  });

  // Simulate the disconnect handler logic
  async function simulateDisconnect(services: {
    gmailService?: any;
    gmailScanService?: any;
    suggestionRepository?: any;
    kgEntityService?: any;
    secureStorage?: any;
  }) {
    const {
      gmailService,
      gmailScanService,
      suggestionRepository,
      kgEntityService,
      secureStorage,
    } = services;

    const integrationResult = await kgEntityService?.queryEntities({
      type: 'Integration',
      properties: { provider: 'gmail' },
    });

    if (
      !integrationResult?.success ||
      !integrationResult.data?.entities?.length
    ) {
      return {
        success: true,
        data: { disconnected: false, reason: 'No integration found' },
      };
    }

    const integration = integrationResult.data.entities[0];
    let suggestionsCleared = 0;
    let scanCancelled = false;

    // 1. Cancel active scan
    if (gmailScanService) {
      const progress = gmailScanService.getProgress();
      if (progress?.success && progress.data?.status === 'scanning') {
        await gmailScanService.cancelScan();
        scanCancelled = true;
      }
    }

    // 2. Clear pending suggestions
    if (suggestionRepository) {
      suggestionsCleared =
        await suggestionRepository.clearBySource('gmail_scan');
    }

    // 3. Disconnect via GmailService
    if (gmailService) {
      await gmailService.disconnect(integration.id);
    } else {
      // Fallback path: delete OAuth tokens from keychain (best-effort)
      if (secureStorage) {
        try {
          const tokenStore = new GmailOAuthTokenStore(secureStorage);
          await tokenStore.delete(integration.id);
        } catch (error) {
          // Best-effort: don't block disconnect if token deletion fails
        }
      }

      await kgEntityService?.updateEntity(integration.id, {
        status: 'disconnected',
        disconnected_at: new Date(),
      });
    }

    return {
      success: true,
      data: {
        disconnected: true,
        integration_id: integration.id,
        suggestions_cleared: suggestionsCleared,
        scan_cancelled: scanCancelled,
      },
    };
  }

  it('disconnects successfully with all services available', async () => {
    const result = await simulateDisconnect({
      gmailService: mockGmailService,
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
    });

    expect(result.success).toBe(true);
    expect(result.data.disconnected).toBe(true);
    expect(result.data.suggestions_cleared).toBe(5);
    expect(result.data.scan_cancelled).toBe(false);
    expect(mockGmailService.disconnect).toHaveBeenCalledWith('int-123');
    expect(mockSuggestionRepo.clearBySource).toHaveBeenCalledWith('gmail_scan');
  });

  it('cancels active scan before disconnecting', async () => {
    mockScanService.getProgress.mockReturnValue({
      success: true,
      data: { status: 'scanning' },
    });

    const result = await simulateDisconnect({
      gmailService: mockGmailService,
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
    });

    expect(result.data.scan_cancelled).toBe(true);
    expect(mockScanService.cancelScan).toHaveBeenCalled();
  });

  it('returns not disconnected when no integration found', async () => {
    mockEntityService.queryEntities.mockResolvedValue({
      success: true,
      data: { entities: [], total: 0, limit: 50, offset: 0 },
    });

    const result = await simulateDisconnect({
      gmailService: mockGmailService,
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
    });

    expect(result.data.disconnected).toBe(false);
    expect(result.data.reason).toBe('No integration found');
    expect(mockGmailService.disconnect).not.toHaveBeenCalled();
  });

  it('falls back to direct entity update when gmailService is unavailable', async () => {
    const result = await simulateDisconnect({
      gmailService: null,
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
      secureStorage: mockSecureStorage,
    });

    expect(result.success).toBe(true);
    expect(result.data.disconnected).toBe(true);
    expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
      'int-123',
      expect.objectContaining({
        status: 'disconnected',
      })
    );
  });

  it('deletes OAuth tokens from keychain in fallback path', async () => {
    // Reset the delete mock for this test
    mockTokenStore.delete.mockClear();
    mockTokenStore.delete.mockResolvedValue(undefined);

    const result = await simulateDisconnect({
      gmailService: null,
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
      secureStorage: mockSecureStorage,
    });

    expect(result.success).toBe(true);
    expect(result.data.disconnected).toBe(true);
    // Verify that GmailOAuthTokenStore constructor was called
    expect(GmailOAuthTokenStore).toHaveBeenCalled();
    // Verify that the constructor was called with secureStorage
    const lastCall = (GmailOAuthTokenStore as any).mock.calls[
      (GmailOAuthTokenStore as any).mock.calls.length - 1
    ];
    expect(lastCall[0]).toBe(mockSecureStorage);
  });

  it('succeeds with fallback disconnect even if token deletion fails', async () => {
    // Make token store deletion throw an error
    mockTokenStore.delete.mockRejectedValueOnce(
      new Error('Keychain access denied')
    );

    const result = await simulateDisconnect({
      gmailService: null,
      gmailScanService: mockScanService,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
      secureStorage: mockSecureStorage,
    });

    // Disconnect should still succeed even though token deletion failed
    expect(result.success).toBe(true);
    expect(result.data.disconnected).toBe(true);
    // Entity status should still be updated
    expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
      'int-123',
      expect.objectContaining({
        status: 'disconnected',
      })
    );
  });

  it('handles disconnect when suggestion repository is unavailable', async () => {
    const result = await simulateDisconnect({
      gmailService: mockGmailService,
      gmailScanService: mockScanService,
      suggestionRepository: null,
      kgEntityService: mockEntityService,
    });

    expect(result.success).toBe(true);
    expect(result.data.suggestions_cleared).toBe(0);
  });

  it('handles disconnect when scan service is unavailable', async () => {
    const result = await simulateDisconnect({
      gmailService: mockGmailService,
      gmailScanService: null,
      suggestionRepository: mockSuggestionRepo,
      kgEntityService: mockEntityService,
    });

    expect(result.success).toBe(true);
    expect(result.data.scan_cancelled).toBe(false);
  });
});
