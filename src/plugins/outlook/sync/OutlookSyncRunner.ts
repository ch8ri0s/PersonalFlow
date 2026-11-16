// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookSyncRunner — the single entry point for an Outlook contact sync
 * (Story 54.2, manual "Sync now" only; automatic triggers are deferred).
 *
 * Single-flight: while a run is in flight, another `runNow()` returns the
 * SAME promise, so a double click gets one run and one summary.
 *
 * Gate chain, cheapest first, before any Graph call:
 *  1. configured (`MICROSOFT_CLIENT_ID` present) and the host wired
 *     `contactSync`              → else skip `not_connected`
 *  2. the Integration entity is `connected` → else skip `not_connected`
 *  3. a token (`getValidAccessToken`, consent-gated):
 *       consent refused          → skip `consent` (not an error)
 *       `OAUTH_REAUTH_REQUIRED`  → entity `error`, skip `reauth`
 *  4. the entity's Graph `user_id` → else skip `not_connected`
 *
 * The run itself is the host's `contactSync.runSync` over `outlook:<user_id>`
 * with an `OutlookSyncConnector` built from the stored cursor. A token
 * refusal in the middle of the walk ends the run the same way as step 3.
 *
 * A run is bound to the account it started for: every token read re-checks
 * that the Integration entity is the same one, still `connected`, with the
 * same `user_id`. A Disconnect, or a Connect as another account (it reuses
 * the entity and its keychain key), during the run — e.g. inside a
 * Retry-After sleep — fails it before another Graph call, so another
 * mailbox is never read into this source and no cursor is saved.
 *
 * Story 54.3:
 *  - the connector gets the source's live-record count, so an empty full
 *    listing fails the run instead of tombstoning everything (the failure
 *    carries `code: OUTLOOK_EMPTY_LISTING` to the card);
 *  - a run that re-walked the account records its time and reason under
 *    the `lastResync*` plugin settings (the health readout shows them);
 *  - after the result, a photo pass runs in the background — single-flight,
 *    at most 50 photos, never delaying or failing the sync result;
 *  - `getHealth()` is the read-only readout behind `outlook:getSyncHealth`.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  PluginContactSyncAccess,
  PluginSettingsAccessor,
  SyncRunSummary,
} from '../../core/types';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../core/activationConsent';
import type { OutlookOAuthService } from '../services/oauth/OutlookOAuthService';
import {
  markError,
  type OutlookEntityService,
  type OutlookIntegrationEntity,
} from '../services/oauth/outlookOAuthEntities';
import {
  OutlookGraphClient,
  type OutlookGraphClientOptions,
} from '../services/graph/OutlookGraphClient';
import {
  OutlookPhotoFetcher,
  type OutlookPhotoPassResult,
} from '../services/graph/OutlookPhotoFetcher';
import {
  OUTLOOK_EMPTY_LISTING_CODE,
  OutlookEmptyListingError,
  OutlookSyncConnector,
} from './OutlookSyncConnector';
import {
  getOutlookSyncHealth,
  recordOutlookResync,
  type OutlookSyncHealthData,
} from './outlookSyncHealth';

export const OUTLOOK_SOURCE_PREFIX = 'outlook:';

/** The token error the OAuth kit returns when the refresh token is dead. */
const REAUTH_REQUIRED_ERROR = 'OAUTH_REAUTH_REQUIRED';

export type OutlookSyncSkipReason = 'not_connected' | 'consent' | 'reauth';

/** snake_case summary of one completed run (IPC payload). */
export interface OutlookSyncRunData {
  status: 'completed';
  applied: number;
  conflicts: number;
  skipped: number;
  failed: number;
  /**
   * True when an empty-side rail stopped the run (nothing written):
   * `storage-empty`, or `full-resync-empty` (a full re-walk listed zero
   * contacts the account previously had, DW-46). The reason is logged.
   */
  aborted: boolean;
  /**
   * Of `failed`, the items this run quarantined: the engine skips them from
   * now on, so they are NOT retried on the next sync.
   */
  quarantined_new: number;
}

export interface OutlookSyncSkipData {
  status: 'skipped';
  reason: OutlookSyncSkipReason;
}

export type OutlookSyncData = OutlookSyncRunData | OutlookSyncSkipData;

export interface OutlookSyncStatusData {
  last_completed_at: string | null;
  in_progress: boolean;
}

/** The slice of the OAuth service the runner drives. */
export type OutlookSyncOAuth = Pick<
  OutlookOAuthService,
  'isConfigured' | 'getIntegration' | 'getValidAccessToken'
>;

export interface OutlookSyncRunnerDeps {
  oauth: OutlookSyncOAuth;
  entityService: OutlookEntityService;
  contactSync: PluginContactSyncAccess | null;
  /** Test seam: Graph client tuning (fetch, sleep, timeouts). */
  graphOptions?: Omit<OutlookGraphClientOptions, 'getAccessToken'>;
  /** Plugin-scoped settings: where the last resync is recorded. */
  settings?: PluginSettingsAccessor | null;
  /** Photos per background pass (default 50). */
  photosPerRun?: number;
}

/** The account a run was started for. */
interface OutlookSyncAccount {
  integrationId: string;
  userId: string;
}

const OUTLOOK_ACCOUNT_CHANGED_ERROR =
  'The Outlook account changed during the sync';

/** A token could not be had in the middle of a run. */
class OutlookTokenRefusal extends Error {
  constructor(
    readonly reason: 'consent' | 'reauth' | 'error',
    detail: string
  ) {
    super(detail);
    this.name = 'OutlookTokenRefusal';
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function classifyTokenFailure(
  result: ServiceResult<string>
): 'consent' | 'reauth' | 'error' {
  if (
    result.code === CONSENT_REQUIRED_CODE ||
    result.code === CONSENT_UNAVAILABLE_CODE
  ) {
    return 'consent';
  }
  return result.error === REAUTH_REQUIRED_ERROR ? 'reauth' : 'error';
}

function userIdOf(integration: OutlookIntegrationEntity): string | null {
  const userId = integration.properties?.user_id;
  return typeof userId === 'string' && userId.trim() !== ''
    ? userId.trim()
    : null;
}

const skip = (
  reason: OutlookSyncSkipReason
): ServiceResult<OutlookSyncData> => ({
  success: true,
  data: { status: 'skipped', reason },
});

export class OutlookSyncRunner {
  private inFlight: Promise<ServiceResult<OutlookSyncData>> | null = null;
  private photoPass: Promise<OutlookPhotoPassResult | null> | null = null;

  constructor(private readonly deps: OutlookSyncRunnerDeps) {}

  /** Run a sync, or join the one already in flight. */
  runNow(): Promise<ServiceResult<OutlookSyncData>> {
    if (this.inFlight) return this.inFlight;
    const run = this.runOnce().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  isRunning(): boolean {
    return this.inFlight !== null;
  }

  /** The background photo pass in flight, or null (test/diagnostic seam). */
  photoPassInFlight(): Promise<OutlookPhotoPassResult | null> | null {
    return this.photoPass;
  }

  /** Read-only sync health of the connected account; null when none. */
  async getHealth(): Promise<ServiceResult<OutlookSyncHealthData | null>> {
    try {
      const source = await this.connectedSource();
      if (!source || !this.deps.contactSync) {
        return { success: true, data: null };
      }
      return {
        success: true,
        data: await getOutlookSyncHealth(
          this.deps.contactSync,
          this.deps.settings ?? null,
          source
        ),
      };
    } catch (error) {
      return { success: false, error: describeError(error) };
    }
  }

  /** Last completion time (from the cursor store) + whether a run is on. */
  async getStatus(): Promise<ServiceResult<OutlookSyncStatusData>> {
    try {
      const source = await this.connectedSource();
      return {
        success: true,
        data: {
          last_completed_at:
            source && this.deps.contactSync
              ? this.deps.contactSync.lastCompletedAt(source)
              : null,
          in_progress: this.isRunning(),
        },
      };
    } catch (error) {
      return { success: false, error: describeError(error) };
    }
  }

  private async connectedSource(): Promise<string | null> {
    const integration = await this.deps.oauth.getIntegration();
    if (integration?.properties?.status !== 'connected') return null;
    const userId = userIdOf(integration);
    return userId ? `${OUTLOOK_SOURCE_PREFIX}${userId}` : null;
  }

  private async runOnce(): Promise<ServiceResult<OutlookSyncData>> {
    let integrationId: string | null = null;
    try {
      const contactSync = this.deps.contactSync;
      if (!contactSync || !(await this.deps.oauth.isConfigured())) {
        return skip('not_connected');
      }
      const integration = await this.deps.oauth.getIntegration();
      if (!integration || integration.properties?.status !== 'connected') {
        return skip('not_connected');
      }
      integrationId = integration.id;

      // Fail fast on the token before touching Graph or the engine.
      await this.requireToken(integration.id);
      const userId = userIdOf(integration);
      if (!userId) return skip('not_connected');

      const summary = await this.runEngine(contactSync, {
        integrationId: integration.id,
        userId,
      });
      return { success: true, data: summary };
    } catch (error) {
      return this.handleFailure(error, integrationId);
    }
  }

  private async runEngine(
    contactSync: PluginContactSyncAccess,
    account: OutlookSyncAccount
  ): Promise<OutlookSyncRunData> {
    const source = `${OUTLOOK_SOURCE_PREFIX}${account.userId}`;
    const graph = new OutlookGraphClient({
      ...this.deps.graphOptions,
      getAccessToken: () => this.requireBoundToken(account),
    });
    const built: { connector: OutlookSyncConnector | null } = {
      connector: null,
    };
    const summary: SyncRunSummary = await contactSync.runSync({
      source,
      makeConnector: (cursor) => {
        built.connector = new OutlookSyncConnector({
          source,
          graph,
          cursor,
          liveRecordCount: contactSync.liveRecordCount(source),
        });
        return built.connector;
      },
    });
    await this.recordResync(source, built.connector);
    this.startPhotoPass(contactSync, source, graph);
    logger.info('Outlook contact sync finished', {
      applied: summary.applied,
      conflicts: summary.conflicts,
      skipped: summary.skipped,
      failed: summary.failed,
      quarantined_new: summary.quarantinedNew,
      aborted: summary.aborted?.reason ?? null,
      aborted_side: summary.aborted?.side ?? null,
    });
    return {
      status: 'completed',
      applied: summary.applied,
      conflicts: summary.conflicts,
      skipped: summary.skipped,
      failed: summary.failed,
      aborted: summary.aborted !== null,
      quarantined_new: summary.quarantinedNew,
    };
  }

  /** Persist a re-walk's time and reason; never fails the run. */
  private async recordResync(
    source: string,
    connector: OutlookSyncConnector | null
  ): Promise<void> {
    const reason = connector?.resyncReason() ?? null;
    const settings = this.deps.settings;
    if (!reason || !settings) return;
    logger.info('Outlook sync re-walked the account', { reason });
    try {
      await recordOutlookResync(settings, source, reason);
    } catch (error) {
      logger.warn('Failed to record the Outlook resync', {
        error: describeError(error),
      });
    }
  }

  /**
   * Start the background photo pass unless one is already running. It is
   * never awaited by the sync result, and a failure is only logged.
   */
  private startPhotoPass(
    contactSync: PluginContactSyncAccess,
    source: string,
    reader: OutlookGraphClient
  ): void {
    if (this.photoPass) return;
    const pass = new OutlookPhotoFetcher({
      source,
      reader,
      contactSync,
      limit: this.deps.photosPerRun,
    })
      .run()
      .then((result) => {
        logger.info('Outlook photo pass finished', { ...result });
        return result;
      })
      .catch((error: unknown) => {
        logger.warn('Outlook photo pass failed', {
          error: error instanceof Error ? error.name : 'unknown',
        });
        return null;
      })
      .finally(() => {
        this.photoPass = null;
      });
    this.photoPass = pass;
  }

  /**
   * A token for the run's own account. The token is read FIRST and the
   * account checked second, so a token read after a switch is always caught.
   */
  private async requireBoundToken(
    account: OutlookSyncAccount
  ): Promise<string> {
    const token = await this.requireToken(account.integrationId);
    const current = await this.deps.oauth.getIntegration();
    if (
      current?.id !== account.integrationId ||
      current.properties?.status !== 'connected' ||
      userIdOf(current) !== account.userId
    ) {
      throw new OutlookTokenRefusal('error', OUTLOOK_ACCOUNT_CHANGED_ERROR);
    }
    return token;
  }

  /** A valid access token, or an `OutlookTokenRefusal`. */
  private async requireToken(integrationId: string): Promise<string> {
    const result = await this.deps.oauth.getValidAccessToken(integrationId);
    if (result.success && result.data) return result.data;
    throw new OutlookTokenRefusal(
      classifyTokenFailure(result),
      result.error || 'No Outlook access token'
    );
  }

  private async handleFailure(
    error: unknown,
    integrationId: string | null
  ): Promise<ServiceResult<OutlookSyncData>> {
    if (error instanceof OutlookTokenRefusal && error.reason === 'consent') {
      logger.info('Outlook sync skipped: consent refused');
      return skip('consent');
    }
    if (error instanceof OutlookTokenRefusal && error.reason === 'reauth') {
      if (integrationId) await this.markReauthQuietly(integrationId);
      logger.warn('Outlook sync skipped: Microsoft sign-in expired');
      return skip('reauth');
    }
    logger.error('Outlook contact sync failed', {
      error: describeError(error),
    });
    return {
      success: false,
      error: describeError(error) || 'Outlook contact sync failed',
      ...(error instanceof OutlookEmptyListingError
        ? { code: OUTLOOK_EMPTY_LISTING_CODE }
        : {}),
    };
  }

  private async markReauthQuietly(integrationId: string): Promise<void> {
    try {
      await markError(this.deps.entityService, integrationId);
    } catch (error) {
      logger.warn('Failed to flag the Outlook integration for reconnect', {
        error: describeError(error),
      });
    }
  }
}
