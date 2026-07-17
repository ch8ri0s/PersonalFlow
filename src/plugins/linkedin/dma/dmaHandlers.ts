// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA IPC Handlers using Factory Pattern
 *
 * Mirrors `../handlers/linkedinHandlers.ts`'s `reg()` pattern. Channels are
 * namespaced `linkedin:dma*` — a SECOND, fully independent surface from the
 * extension's `linkedin:*` channels.
 */
import type {
  IPCHandlerFactory,
  IPCHandlerConfig,
} from '../../../electron/handlers/ipcHandlerFactory';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import type { LinkedInDmaService } from './LinkedInDmaService';
import type { PluginContext } from '../../core/types';
import { checkDmaEligibility, setDmaAttestation } from './dmaGeoGate';

export function registerLinkedInDmaHandlers(
  factory: IPCHandlerFactory,
  dmaService: LinkedInDmaService,
  ctx: PluginContext
): string[] {
  const registeredChannels: string[] = [];
  const reg = <TParams, TResult>(
    config: IPCHandlerConfig<TParams, TResult>
  ) => {
    factory.register(config);
    registeredChannels.push(config.channel);
  };

  // LinkedIn DMA: Get Status (connection + consent + eligibility)
  reg({
    channel: 'linkedin:dmaGetStatus',
    schema: schemas.linkedIn.dmaGetStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const [status, eligibility] = await Promise.all([
        dmaService.getDmaStatus(),
        checkDmaEligibility(ctx.settingsService),
      ]);

      return {
        success: true,
        data: {
          connected: status.connected,
          status: status.status,
          integration_id: status.integration_id,
          eligible: eligibility.eligible,
          attested: eligibility.reason === 'attested',
          timezone_hint: eligibility.timezone_hint,
          consent: status.consent,
        },
      };
    },
  });

  // LinkedIn DMA: Set Attestation (self-reported EEA/CH eligibility)
  reg({
    channel: 'linkedin:dmaSetAttestation',
    schema: schemas.linkedIn.dmaSetAttestation,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      await setDmaAttestation(ctx.settingsService, params.attested);
      return { success: true, data: { attested: params.attested } };
    },
  });

  // LinkedIn DMA: Start OAuth Flow. The geo eligibility gate is enforced
  // inside LinkedInDmaService.startDmaOAuthFlow itself — this handler
  // surfaces whatever the service returns verbatim, including the
  // ineligibility error.
  reg({
    channel: 'linkedin:dmaStartOAuth',
    schema: schemas.linkedIn.dmaStartOAuth,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      const result = await dmaService.startDmaOAuthFlow();

      if (result.success && result.data) {
        logger.info('LinkedIn DMA OAuth flow started', {
          integration_id: result.data.integration_id,
        });
        return { success: true, data: result.data };
      }

      return {
        success: false,
        error: result.error || 'Failed to start LinkedIn DMA OAuth flow',
      };
    },
  });

  // LinkedIn DMA: Disconnect
  reg({
    channel: 'linkedin:dmaDisconnect',
    schema: schemas.linkedIn.dmaDisconnect,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      const result = await dmaService.disconnectDma({
        deleteSourceRecords: params.delete_source_records === true,
      });

      if (result.success && result.data) {
        logger.info('LinkedIn DMA disconnected', {
          source_records_deleted: result.data.source_records_deleted,
        });
        return { success: true, data: result.data };
      }

      return {
        success: false,
        error: result.error || 'Failed to disconnect LinkedIn DMA',
      };
    },
  });

  // LinkedIn DMA: Pull Connections Snapshot (Story 59.2, AC8 — the only
  // trigger for this story is an on-demand pull). Tightly rate-limited: an
  // expensive paginating network call, unlike the status-check channels
  // above. The gate (connected/consent/eligibility) is enforced inside
  // `pullConnectionsSnapshot` itself — this handler surfaces whatever the
  // service returns verbatim, including a typed refusal.
  reg({
    channel: 'linkedin:dmaPullConnections',
    schema: schemas.linkedIn.dmaPullConnections,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async () => {
      const result = await dmaService.pullConnectionsSnapshot();

      if (result.success && result.data) {
        logger.info('LinkedIn DMA connections pull finished', {
          snapshot_id: result.data.snapshotId,
          status: result.data.status,
          connections_seen: result.data.connectionsSeen,
        });
        return { success: true, data: result.data };
      }

      return {
        success: false,
        error: result.error || 'Failed to pull LinkedIn DMA connections',
        code: result.code,
      };
    },
  });

  logger.info('LinkedIn DMA handlers registered with factory');
  return registeredChannels;
}
