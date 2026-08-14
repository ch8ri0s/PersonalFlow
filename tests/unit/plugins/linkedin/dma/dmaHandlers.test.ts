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

const { lifecycleRecordMock } = vi.hoisted(() => ({
  lifecycleRecordMock: vi.fn(),
}));

vi.mock(
  '../../../../../src/repositories/LinkedInDmaLifecycleEventRepository',
  () => ({
    LinkedInDmaLifecycleEventRepository: class {
      record(...args: unknown[]) {
        return lifecycleRecordMock(...args);
      }
    },
  })
);

describe('LinkedIn DMA IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockDmaService: LinkedInDmaService;
  let mockCtx: PluginContext;
  let registeredHandlers: Map<string, any>;

  let mockScheduler: {
    enable: ReturnType<typeof vi.fn>;
    disable: ReturnType<typeof vi.fn>;
  };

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

    mockScheduler = {
      enable: vi.fn().mockResolvedValue(undefined),
      disable: vi.fn(),
    };

    mockCtx = {
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
        setSetting: vi.fn().mockResolvedValue({ success: true }),
      },
      db: null,
    } as any;

    registerLinkedInDmaHandlers(
      factory,
      mockDmaService,
      mockCtx,
      mockScheduler as any
    );
  });

  describe('Handler Registration', () => {
    it('registers exactly the 7 DMA channels', () => {
      expectRegisteredChannels(factory, [
        'linkedin:dmaGetStatus',
        'linkedin:dmaSetAttestation',
        'linkedin:dmaStartOAuth',
        'linkedin:dmaDisconnect',
        'linkedin:dmaPullConnections',
        'linkedin:dmaSetAutoSync',
        'linkedin:dmaSetCadence',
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

    it('surfaces the region_blocked lifecycle state and its 403 timestamp', async () => {
      (mockDmaService.getDmaStatus as any).mockResolvedValue({
        connected: true,
        status: 'connected',
        integration_id: 'int-1',
        consent: null,
        lifecycle_state: 'region_blocked',
        auto_sync_enabled: true,
        cadence_days: 21,
        region_blocked_at: '2026-07-30T12:00:00.000Z',
        last_pull_truncated_count: null,
      });

      const handler = registeredHandlers.get('linkedin:dmaGetStatus');
      const result = await handler.handler();

      expect(result.data.lifecycle_state).toBe('region_blocked');
      expect(result.data.region_blocked_at).toBe('2026-07-30T12:00:00.000Z');
      // A 403 must NOT be reported as a revocation anywhere on the wire.
      expect(result.data.status).not.toBe('consent_revoked');
    });

    it('surfaces the last run truncation count, defaulting absent fields to null', async () => {
      (mockDmaService.getDmaStatus as any).mockResolvedValue({
        connected: true,
        status: 'connected',
        integration_id: 'int-1',
        consent: null,
        lifecycle_state: 'connected',
        auto_sync_enabled: true,
        cadence_days: 21,
        last_pull_truncated_count: 2000,
      });

      const handler = registeredHandlers.get('linkedin:dmaGetStatus');
      const result = await handler.handler();

      expect(result.data.last_pull_truncated_count).toBe(2000);
      expect(result.data.region_blocked_at).toBeNull();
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
          recordsSkipped: 0,
          truncated: false,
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

  describe('linkedin:dmaSetAutoSync handler (Story 59.4)', () => {
    it('persists the setting and calls scheduler.enable() when enabling', async () => {
      const handler = registeredHandlers.get('linkedin:dmaSetAutoSync');
      const result = await handler.handler({ enabled: true });

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(true);
      expect((mockCtx as any).settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'dma_auto_sync_enabled', value: true })
      );
      expect(mockScheduler.enable).toHaveBeenCalledTimes(1);
      expect(mockScheduler.disable).not.toHaveBeenCalled();
    });

    it('persists the setting and calls scheduler.disable() when disabling', async () => {
      const handler = registeredHandlers.get('linkedin:dmaSetAutoSync');
      const result = await handler.handler({ enabled: false });

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(false);
      expect((mockCtx as any).settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'dma_auto_sync_enabled', value: false })
      );
      expect(mockScheduler.disable).toHaveBeenCalledTimes(1);
      expect(mockScheduler.enable).not.toHaveBeenCalled();
    });

    it('does not throw when no scheduler is wired (db-gated feature absent)', async () => {
      const { factory: soloFactory, registeredHandlers: soloHandlers } =
        makeMockFactory();
      registerLinkedInDmaHandlers(soloFactory, mockDmaService, mockCtx, null);
      const handler = soloHandlers.get('linkedin:dmaSetAutoSync')!;
      const result = await handler.handler({ enabled: true });
      expect(result.success).toBe(true);
    });

    describe('lifecycle events (AC8 — paused/resumed audit trail)', () => {
      function registerWithDb() {
        const { factory: dbFactory, registeredHandlers: dbHandlers } =
          makeMockFactory();
        const dbCtx = {
          ...mockCtx,
          db: { prepare: vi.fn() },
        } as unknown as PluginContext;
        registerLinkedInDmaHandlers(
          dbFactory,
          mockDmaService,
          dbCtx,
          mockScheduler as any
        );
        return dbHandlers;
      }

      beforeEach(() => {
        lifecycleRecordMock.mockReset();
      });

      it('records a "paused" lifecycle event when auto-sync is disabled', async () => {
        const handlers = registerWithDb();
        const result = await handlers
          .get('linkedin:dmaSetAutoSync')!
          .handler({ enabled: false });

        expect(result.success).toBe(true);
        expect(lifecycleRecordMock).toHaveBeenCalledTimes(1);
        expect(lifecycleRecordMock).toHaveBeenCalledWith('paused');
      });

      it('records a "resumed" lifecycle event when auto-sync is enabled', async () => {
        const handlers = registerWithDb();
        const result = await handlers
          .get('linkedin:dmaSetAutoSync')!
          .handler({ enabled: true });

        expect(result.success).toBe(true);
        expect(lifecycleRecordMock).toHaveBeenCalledTimes(1);
        expect(lifecycleRecordMock).toHaveBeenCalledWith('resumed');
      });

      it('records no lifecycle event when ctx.db is unavailable (setting still persists)', async () => {
        // The outer beforeEach registers with db: null.
        const handler = registeredHandlers.get('linkedin:dmaSetAutoSync')!;
        const result = await handler.handler({ enabled: false });

        expect(result.success).toBe(true);
        expect(lifecycleRecordMock).not.toHaveBeenCalled();
      });
    });
  });

  describe('linkedin:dmaSetCadence handler (Story 59.4)', () => {
    it('persists the cadence setting', async () => {
      const handler = registeredHandlers.get('linkedin:dmaSetCadence');
      const result = await handler.handler({ cadence_days: 14 });

      expect(result.success).toBe(true);
      expect(result.data.cadence_days).toBe(14);
      expect((mockCtx as any).settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'dma_cadence_days', value: 14 })
      );
    });
  });
});
