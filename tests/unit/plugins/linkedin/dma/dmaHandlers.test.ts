// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA IPC handler tests (Story 59.1).
 *
 * Mirrors the mocking style in
 * tests/unit/handlers/linkedinHandlers.test.ts / helpers/handlerTestKit.ts.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerLinkedInDmaHandlers } from '../../../../../src/plugins/linkedin/dma/dmaHandlers';
import { IPCHandlerFactory } from '../../../../../src/electron/handlers/ipcHandlerFactory';
import type { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import type { PluginContext } from '../../../../../src/plugins/core/types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../../../handlers/helpers/handlerTestKit';

describe('LinkedIn DMA IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockDmaService: LinkedInDmaService;
  let mockCtx: PluginContext;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    mockDmaService = {
      getDmaStatus: vi.fn(),
      startDmaOAuthFlow: vi.fn(),
      handleDmaCallback: vi.fn(),
      disconnectDma: vi.fn(),
      getDmaOAuthConfig: vi.fn(),
      pullConnectionsSnapshot: vi.fn(),
    } as any;

    mockCtx = {
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
        setSetting: vi.fn().mockResolvedValue({ success: true }),
      },
    } as any;

    registerLinkedInDmaHandlers(factory, mockDmaService, mockCtx);
  });

  describe('Handler Registration', () => {
    it('registers exactly the 5 DMA channels', () => {
      expectRegisteredChannels(factory, [
        'linkedin:dmaGetStatus',
        'linkedin:dmaSetAttestation',
        'linkedin:dmaStartOAuth',
        'linkedin:dmaDisconnect',
        'linkedin:dmaPullConnections',
      ]);
    });
  });

  describe('linkedin:dmaGetStatus handler', () => {
    it('merges connection status with eligibility', async () => {
      (mockDmaService.getDmaStatus as any).mockResolvedValue({
        connected: true,
        status: 'connected',
        integration_id: 'int-1',
        consent: {
          granted: true,
          granted_at: '2026-01-01T00:00:00Z',
          expires_at: '2026-12-31T00:00:00Z',
          expired: false,
          expiring_soon: false,
        },
      });
      (mockCtx as any).settingsService.getSetting = vi
        .fn()
        .mockResolvedValue({ success: true, data: true });

      const handler = registeredHandlers.get('linkedin:dmaGetStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.status).toBe('connected');
      expect(result.data.eligible).toBe(true);
      expect(result.data.attested).toBe(true);
      expect(result.data.consent).toEqual(
        expect.objectContaining({ granted: true, expired: false })
      );
    });
  });

  describe('linkedin:dmaSetAttestation handler', () => {
    it('persists the attestation via settingsService', async () => {
      const handler = registeredHandlers.get('linkedin:dmaSetAttestation');
      const result = await handler.handler({ attested: true });

      expect(result.success).toBe(true);
      expect(result.data.attested).toBe(true);
      expect((mockCtx as any).settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({ value: true })
      );
    });
  });

  describe('linkedin:dmaStartOAuth handler', () => {
    it('surfaces the geo-gate error verbatim on ineligibility', async () => {
      (mockDmaService.startDmaOAuthFlow as any).mockResolvedValue({
        success: false,
        error:
          'LinkedIn DMA data portability is only available for EEA/CH users who have attested their location. Please confirm your location in settings first.',
      });

      const handler = registeredHandlers.get('linkedin:dmaStartOAuth');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toContain('EEA/CH');
    });

    it('returns the auth URL data on success', async () => {
      (mockDmaService.startDmaOAuthFlow as any).mockResolvedValue({
        success: true,
        data: {
          auth_url: 'https://linkedin.com/oauth/dma',
          state: 'state-abc',
          integration_id: 'int-dma-1',
        },
      });

      const handler = registeredHandlers.get('linkedin:dmaStartOAuth');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.auth_url).toBe('https://linkedin.com/oauth/dma');
    });
  });

  describe('linkedin:dmaDisconnect handler', () => {
    it('maps delete_source_records: true -> deleteSourceRecords: true', async () => {
      (mockDmaService.disconnectDma as any).mockResolvedValue({
        success: true,
        data: { disconnected: true, source_records_deleted: true },
      });

      const handler = registeredHandlers.get('linkedin:dmaDisconnect');
      await handler.handler({ delete_source_records: true });

      expect(mockDmaService.disconnectDma).toHaveBeenCalledWith({
        deleteSourceRecords: true,
      });
    });

    it('maps an omitted delete_source_records -> deleteSourceRecords: false', async () => {
      (mockDmaService.disconnectDma as any).mockResolvedValue({
        success: true,
        data: { disconnected: true, source_records_deleted: false },
      });

      const handler = registeredHandlers.get('linkedin:dmaDisconnect');
      await handler.handler({});

      expect(mockDmaService.disconnectDma).toHaveBeenCalledWith({
        deleteSourceRecords: false,
      });
    });
  });

  describe('linkedin:dmaPullConnections handler', () => {
    it('returns the pull result verbatim on success', async () => {
      (mockDmaService.pullConnectionsSnapshot as any).mockResolvedValue({
        success: true,
        data: {
          snapshotId: 'snap-1',
          status: 'complete',
          connectionsSeen: 3,
          recordsInserted: 3,
          recordsUpdated: 0,
          quotaState: { backoffEvents: 0 },
        },
      });

      const handler = registeredHandlers.get('linkedin:dmaPullConnections');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.snapshotId).toBe('snap-1');
      expect(result.data.status).toBe('complete');
    });

    it('surfaces a typed refusal without throwing', async () => {
      (mockDmaService.pullConnectionsSnapshot as any).mockResolvedValue({
        success: false,
        error: 'LinkedIn DMA is not connected.',
        code: 'not_connected',
      });

      const handler = registeredHandlers.get('linkedin:dmaPullConnections');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.code).toBe('not_connected');
    });
  });
});
