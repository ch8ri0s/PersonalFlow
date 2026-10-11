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
import type { LinkedInDmaSnapshotScheduler } from './LinkedInDmaSnapshotScheduler';
import type { PluginContext } from '../../core/types';
import { checkDmaEligibility, setDmaAttestation } from './dmaGeoGate';
import { LinkedInDmaLifecycleEventRepository } from '../../../repositories/LinkedInDmaLifecycleEventRepository';
import {
  DMA_AUTO_SYNC_ENABLED_SETTING_KEY,
  DMA_CADENCE_DAYS_SETTING_KEY,
} from './dmaSchedulerConstants';

type RegFn = <TParams, TResult>(
  config: IPCHandlerConfig<TParams, TResult>
) => void;

/**
 * Story 59.4 (Task 5.3): registers `linkedin:dmaSetAutoSync` +
 * `linkedin:dmaSetCadence`. Split out of `registerLinkedInDmaHandlers`
 * purely to keep that function's line count under the ESLint budget — same
 * `reg()` closure, same channel namespace. The scheduler is optional here —
 * `LinkedInPlugin.onLoad` skips constructing one when `ctx.db` is
 * unavailable (mirroring other db-gated features), and the pause/resume
 * channel degrades to "persist the setting, no live scheduler to arm/
 * disarm" rather than throwing when it's absent.
 */
function registerDmaSchedulerHandlers(
  reg: RegFn,
  ctx: PluginContext,
  scheduler: LinkedInDmaSnapshotScheduler | null
): void {
  // LinkedIn DMA: Set Auto-Sync (AC2 — the standard connector-control
  // pause/resume surface). Persists the setting FIRST (so it survives even
  // when no live scheduler is wired), then arms/disarms whatever scheduler
  // instance is actually running, then records the lifecycle transition —
  // the scheduler itself never self-records paused/resumed (see
  // LinkedInDmaSnapshotScheduler's module doc): this is the one
  // explicit-user-action path that does.
  reg({
    channel: 'linkedin:dmaSetAutoSync',
    schema: schemas.linkedIn.dmaSetAutoSync,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params: { enabled: boolean }) => {
      await ctx.settingsService.setSetting({
        key: DMA_AUTO_SYNC_ENABLED_SETTING_KEY,
        value: params.enabled,
      });

      if (scheduler) {
        if (params.enabled) {
          await scheduler.enable();
        } else {
          scheduler.disable();
        }
      }

      if (ctx.db) {
        new LinkedInDmaLifecycleEventRepository(ctx.db).record(
          params.enabled ? 'resumed' : 'paused'
        );
      }

      logger.info('LinkedIn DMA auto-sync setting updated', {
        enabled: params.enabled,
      });
      return { success: true, data: { enabled: params.enabled } };
    },
  });

  // LinkedIn DMA: Set Cadence (AC1 — user-adjustable pull cadence). Range
  // validated at the Zod boundary (14-30 days); the scheduler ALSO
  // sanitizes on read (defense in depth).
  reg({
    channel: 'linkedin:dmaSetCadence',
    schema: schemas.linkedIn.dmaSetCadence,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params: { cadence_days: number }) => {
      await ctx.settingsService.setSetting({
        key: DMA_CADENCE_DAYS_SETTING_KEY,
        value: params.cadence_days,
      });
      logger.info('LinkedIn DMA cadence setting updated', {
        cadence_days: params.cadence_days,
      });
      return { success: true, data: { cadence_days: params.cadence_days } };
    },
  });
}

/** Story 59.4 (Task 5.3): the scheduler is optional at the registration
 * boundary — `LinkedInPlugin.onLoad` skips constructing one when `ctx.db`
 * is unavailable (mirroring other db-gated features), and the pause/resume
 * channels below degrade to "persist the setting, no live scheduler to
 * arm/disarm" rather than throwing when it's absent. */
export function registerLinkedInDmaHandlers(
  factory: IPCHandlerFactory,
  dmaService: LinkedInDmaService,
  ctx: PluginContext,
  scheduler: LinkedInDmaSnapshotScheduler | null = null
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
          // Story 59.4 (Task 5.1/5.3): the honest lifecycle state + the
          // scheduler settings the renderer's pause/resume + cadence
          // controls read.
          lifecycle_state: status.lifecycle_state,
          auto_sync_enabled: status.auto_sync_enabled,
          cadence_days: status.cadence_days,
          // HTTP-403 marker + last-run truncation: durable pull outcomes
          // the card reports honestly without a renderer-side pull trigger.
          region_blocked_at: status.region_blocked_at ?? null,
          last_pull_truncated_count: status.last_pull_truncated_count ?? null,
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
          error_kind: result.data.errorKind,
          truncated: result.data.truncated,
          records_skipped: result.data.recordsSkipped,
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

  registerDmaSchedulerHandlers(reg, ctx, scheduler);

  logger.info('LinkedIn DMA handlers registered with factory');
  return registeredChannels;
}
