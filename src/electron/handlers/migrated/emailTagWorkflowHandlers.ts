// SPDX-License-Identifier: EUPL-1.2
/**
 * Email/Calendar Metadata Tag Workflow IPC handler (Epic 46).
 *
 * Channel `kg:workflow:runEmailTagExtraction` triggers a tag-extraction pass:
 *  - Gmail: discovers the `emitHeaders` capability via the PluginRegistry and
 *    streams header envelopes (Subject/From/To/Cc) through the workflow.
 *  - Calendar: reads synced Meeting entities + their `participated_in`
 *    participants (already-resolved contacts) and matches titles to tags.
 *
 * Nothing is written to the graph — the workflow only creates `tagged_with`
 * AI suggestions for review in the Suggestions Inbox.
 */

import { ConsentGatedError } from '../../../services/kg/privacy/consentInterlock';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { logger } from '../../../utils/logger';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';
import { isEmailHeaderEmitter } from '../../../plugins/core/emailHeaderEmitter';
import type { Plugin, PluginStatus } from '../../../plugins/core/types';
import {
  EmailMetadataTagExtractionRunner,
  type EmailMetadataRunnerServices,
} from '../../../services/kg/workflows/email-metadata/EmailMetadataTagExtractionRunner';
import { calendarMeetingTagItems } from '../../../services/kg/workflows/email-metadata/CalendarMeetingTagSource';
import type { RunStats } from '../../../services/kg/workflows/EmailMetadataTagWorkflow';

const CHANNEL = 'kg:workflow:runEmailTagExtraction';

export interface EmailTagWorkflowHandlerServices {
  kgEntityService: EmailMetadataRunnerServices['entityService'] | null;
  kgSearchService: EmailMetadataRunnerServices['search'] | null;
  kgRelationshipService: EmailMetadataRunnerServices['relations'] | null;
  suggestionRepository: EmailMetadataRunnerServices['suggestionRepo'] | null;
  /**
   * Story 55.4 — interaction store fed by the same Gmail pass. Null before the
   * DB is ready (boot-time gating); the runner then records tags only.
   */
  contactInteractionRepository?: NonNullable<
    EmailMetadataRunnerServices['interactionRepo']
  > | null;
  /**
   * Story 55.6 — inbound-only job-change hint evaluator fed by the same Gmail
   * pass. Null before the DB is ready (boot-time gating); the runner then runs
   * tags/interactions only.
   */
  jobChangeHintService?: NonNullable<
    EmailMetadataRunnerServices['jobChangeHintService']
  > | null;
  pluginRegistry: {
    getPlugin(
      name: string
    ): { plugin: Plugin; status: PluginStatus } | undefined;
  } | null;
}

interface RunParams {
  /** Max Gmail messages to scan this run (default: workflow default). */
  limit?: number;
  /** Override the confidence floor (0–1). */
  confidenceFloor?: number;
  /** Override the per-batch suggestion cap. */
  maxSuggestions?: number;
}

function zeroStats(): RunStats {
  return {
    envelopesProcessed: 0,
    hitsProduced: 0,
    participantsUnresolved: 0,
    suggestionsCreated: 0,
    suggestionsDeduped: 0,
    skippedExistingRelation: 0,
    skippedBelowFloor: 0,
    overflowDeferred: 0,
  };
}

function mergeStats(a: RunStats, b: RunStats): RunStats {
  return {
    envelopesProcessed: a.envelopesProcessed + b.envelopesProcessed,
    hitsProduced: a.hitsProduced + b.hitsProduced,
    participantsUnresolved: a.participantsUnresolved + b.participantsUnresolved,
    suggestionsCreated: a.suggestionsCreated + b.suggestionsCreated,
    suggestionsDeduped: a.suggestionsDeduped + b.suggestionsDeduped,
    skippedExistingRelation:
      a.skippedExistingRelation + b.skippedExistingRelation,
    skippedBelowFloor: a.skippedBelowFloor + b.skippedBelowFloor,
    overflowDeferred: a.overflowDeferred + b.overflowDeferred,
  };
}

/** Run the Gmail header-envelope source if the Gmail plugin can emit headers. */
async function runGmail(
  runner: EmailMetadataTagExtractionRunner,
  services: EmailTagWorkflowHandlerServices,
  limit?: number
): Promise<RunStats> {
  const entry = services.pluginRegistry?.getPlugin('gmail');
  if (entry?.status !== 'loaded') return zeroStats();
  if (!isEmailHeaderEmitter(entry.plugin)) return zeroStats();
  try {
    const envelopes = entry.plugin.emitHeaders(limit ? { limit } : undefined);
    return await runner.run(envelopes);
  } catch (err) {
    // Story 62.6: header-stream consent refuse must not become INTERNAL_ERROR
    // or abort the calendar half that previously still ran on silent-empty Gmail.
    if (err instanceof ConsentGatedError) {
      logger.warn('Gmail header emit refused by consent', { code: err.code });
      return zeroStats();
    }
    throw err;
  }
}

export function registerEmailTagWorkflowHandlers(
  factory: IPCHandlerFactory,
  services: EmailTagWorkflowHandlerServices
): void {
  factory.register({
    channel: CHANNEL,
    rateLimit: { maxRequests: 5, windowMs: 60_000 },
    handler: async (params: RunParams = {}) => {
      const { kgEntityService, kgSearchService, kgRelationshipService } =
        services;
      if (
        !kgEntityService ||
        !kgSearchService ||
        !kgRelationshipService ||
        !services.suggestionRepository
      ) {
        return {
          success: false,
          error: 'Knowledge Graph services unavailable for tag extraction',
        };
      }

      const runner = new EmailMetadataTagExtractionRunner(
        {
          entityService: kgEntityService,
          search: kgSearchService,
          relations: kgRelationshipService,
          suggestionRepo: services.suggestionRepository,
          interactionRepo: services.contactInteractionRepository ?? undefined,
          jobChangeHintService: services.jobChangeHintService ?? undefined,
        },
        {
          confidenceFloor: params.confidenceFloor,
          maxSuggestionsPerBatch: params.maxSuggestions,
        }
      );

      const gmailStats = await runGmail(runner, services, params.limit);

      const calendarStats = await runner.runResolvedItems(
        calendarMeetingTagItems({
          entityService: kgEntityService,
          relations: kgRelationshipService,
        })
      );

      const total = mergeStats(gmailStats, calendarStats);
      if (total.suggestionsCreated > 0) {
        broadcastKgChange({
          entityType: 'suggestion',
          operation: 'created',
          entityId: 'email_metadata',
        });
      }

      logger.info('email/calendar tag extraction run complete', {
        gmail: gmailStats,
        calendar: calendarStats,
      });

      return {
        success: true,
        data: { gmail: gmailStats, calendar: calendarStats, total },
      };
    },
  });
}
