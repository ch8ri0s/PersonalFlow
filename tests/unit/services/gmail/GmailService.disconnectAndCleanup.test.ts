// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Tests for GmailService.disconnectAndCleanup — the orchestration method
 * extracted from the gmail:disconnect IPC handler. Each test sets up a
 * minimal scan-service / suggestion-repo mock and verifies the three-step
 * sequence (cancel scan, clear suggestions, standard disconnect) runs in
 * order with the correct best-effort error handling.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailService } from '../../../../src/plugins/gmail/services/GmailService';
import type { EntityService } from '../../../../src/services/kg/EntityService.types';
import type { SettingsService } from '../../../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../../../src/plugins/core/types';

vi.mock('electron', () => ({
  shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn((str) => Buffer.from(str)),
    decryptString: vi.fn((buf) => buf.toString()),
  },
}));

vi.mock('../../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: {
    getInstance: vi.fn().mockReturnValue({
      startLoopbackServer: vi.fn(),
      registerCallback: vi.fn(),
      unregisterCallback: vi.fn(),
      stopLoopbackServer: vi.fn(),
    }),
  },
}));

global.fetch = vi.fn().mockResolvedValue({ ok: true });

function buildGmailService() {
  const mockEntityService = {
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    queryEntities: vi
      .fn()
      .mockResolvedValue({ success: true, data: { entities: [] } }),
  } as unknown as EntityService;

  const mockSettingsService = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as SettingsService;

  const mockSecureStorage = {
    getPassword: vi.fn().mockResolvedValue(null),
    setPassword: vi.fn().mockResolvedValue(undefined),
    deletePassword: vi.fn().mockResolvedValue(true),
  } as unknown as SecureStorage;

  return {
    service: new GmailService(
      mockEntityService,
      mockSettingsService,
      mockSecureStorage,
      async () => null
    ),
    mockEntityService,
    mockSecureStorage,
  };
}

describe('GmailService.disconnectAndCleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  });

  it('cancels an active scan when scanService reports status=scanning', async () => {
    const { service } = buildGmailService();
    const cancelScan = vi.fn().mockResolvedValue(undefined);
    const scanService = {
      getProgress: vi.fn().mockReturnValue({
        success: true,
        data: { status: 'scanning' },
      }),
      cancelScan,
    };

    const result = await service.disconnectAndCleanup('integration-1', {
      scanService,
      suggestionRepository: null,
    });

    expect(cancelScan).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
    expect(result.data?.scan_cancelled).toBe(true);
  });

  it('does not cancel when scanService reports a non-scanning status', async () => {
    const { service } = buildGmailService();
    const cancelScan = vi.fn();
    const scanService = {
      getProgress: vi.fn().mockReturnValue({
        success: true,
        data: { status: 'idle' },
      }),
      cancelScan,
    };

    const result = await service.disconnectAndCleanup('integration-1', {
      scanService,
      suggestionRepository: null,
    });

    expect(cancelScan).not.toHaveBeenCalled();
    expect(result.data?.scan_cancelled).toBe(false);
  });

  it('clears suggestions and reports the count', async () => {
    const { service } = buildGmailService();
    const clearBySource = vi.fn().mockResolvedValue(7);

    const result = await service.disconnectAndCleanup('integration-1', {
      scanService: null,
      suggestionRepository: { clearBySource },
    });

    expect(clearBySource).toHaveBeenCalledWith('gmail_scan');
    expect(result.data?.suggestions_cleared).toBe(7);
  });

  it('proceeds with disconnect even when scan cancel throws (best-effort)', async () => {
    const { service } = buildGmailService();
    const scanService = {
      getProgress: vi.fn().mockReturnValue({
        success: true,
        data: { status: 'scanning' },
      }),
      cancelScan: vi.fn().mockRejectedValue(new Error('cancel failed')),
    };

    const result = await service.disconnectAndCleanup('integration-1', {
      scanService,
      suggestionRepository: { clearBySource: vi.fn().mockResolvedValue(0) },
    });

    expect(result.success).toBe(true);
    expect(result.data?.scan_cancelled).toBe(false);
  });

  it('proceeds with disconnect even when suggestion clear throws (best-effort)', async () => {
    const { service } = buildGmailService();
    const result = await service.disconnectAndCleanup('integration-1', {
      scanService: null,
      suggestionRepository: {
        clearBySource: vi.fn().mockRejectedValue(new Error('db error')),
      },
    });

    expect(result.success).toBe(true);
    expect(result.data?.suggestions_cleared).toBe(0);
  });

  it('returns success with zero stats when both deps are null', async () => {
    const { service, mockSecureStorage, mockEntityService } =
      buildGmailService();

    const result = await service.disconnectAndCleanup('integration-1', {
      scanService: null,
      suggestionRepository: null,
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      scan_cancelled: false,
      suggestions_cleared: 0,
    });
    // The standard disconnect chain still ran
    expect(mockSecureStorage.deletePassword).toHaveBeenCalledWith(
      'personalflow-gmail-oauth',
      'integration-1'
    );
    expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
      'integration-1',
      expect.objectContaining({ status: 'disconnected' })
    );
  });
});
