// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA (Digital Markets Act) Consent Flow — OAuth/consent service.
 *
 * Story 59.1: a SECOND, fully independent OAuth identity from the
 * extension's `linkedin` connector (`../services/LinkedInService.ts`).
 * Mirrors that service's flow shape (state storage, PKCE, loopback OAuth,
 * consent bookkeeping) but scoped entirely to the DMA scope/keychain/
 * consent-type/integration markers in `./dmaConstants.ts`.
 *
 * No profile/email/REST calls happen here — the DMA access token only
 * carries the DMA scope, so `/v2/me` and friends would fail. Snapshot
 * pulls arrive in Story 59.2.
 *
 * PKCE/loopback plumbing is shared with the extension identity via
 * `../services/pkceOAuthHelpers.ts` (SonarCloud dedup) — the two OAuth
 * identities stay fully independent at runtime (separate state key
 * prefixes, scopes, and keychain entries), only the mechanics are shared.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../services/kg/EntityService.types';
import type { PluginContext } from '../../core/types';
import {
  runPkceLoopbackFlow,
  retrieveOAuthStateSetting,
  deleteOAuthStateSetting,
  exchangePkceCodeForTokens,
  assertNotDisconnectedIntegration,
} from '../services/pkceOAuthHelpers';
import {
  storeDmaTokensInKeychain,
  deleteDmaTokensFromKeychain,
  getValidDmaAccessToken,
} from './dmaKeychain';
import {
  createDmaConsentEntity,
  getDmaConsent,
  isDmaConsentExpired,
  revokeDmaConsent,
} from './dmaConsent';
import { checkDmaEligibility } from './dmaGeoGate';
import {
  DMA_SCOPE,
  DMA_INTEGRATION_TYPE,
  DMA_SOURCE_CONNECTOR,
} from './dmaConstants';
import {
  applyDmaPullOutcome,
  clearDmaRegionBlocked,
  computeDmaStatus,
  handleDmaConsentRevoked,
  type DmaStatus,
} from './dmaStatusService';
// Relative import required — plugins may not import repositories directly
// (ESLint plugin boundary), but MAY construct a repository over `ctx.db`
// via a relative import. Apple-contacts precedent: src/plugins/apple-contacts/index.ts.
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import { LinkedInDmaSnapshotRepository } from '../../../repositories/LinkedInDmaSnapshotRepository';
import {
  LinkedInDmaLifecycleEventRepository,
  type LinkedInDmaLifecycleEvent,
} from '../../../repositories/LinkedInDmaLifecycleEventRepository';
import { AISuggestionRepositoryFacade } from '../../../repositories/aiSuggestion/AISuggestionRepositoryFacade';
import { LinkedInDmaSnapshotClient } from './LinkedInDmaSnapshotClient';
import {
  LinkedInDmaSnapshotIngest,
  type DmaPullErrorKind,
  type PullConnectionsResult,
} from './LinkedInDmaSnapshotIngest';
import { LinkedInDmaJobChangeEmitter } from './LinkedInDmaJobChangeEmitter';

export interface DmaOAuthConfig {
  provider: 'linkedin_dma';
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

/**
 * Settings key prefix for DMA OAuth state — distinct from the extension
 * identity's 'oauth_state_' prefix so the two flows never collide.
 */
const DMA_OAUTH_STATE_KEY_PREFIX = 'dma_oauth_state_';

export type { DmaConsentStatus, DmaStatus } from './dmaStatusService';

export interface DisconnectDmaOptions {
  deleteSourceRecords: boolean;
}

export interface DisconnectDmaResult {
  disconnected: true;
  source_records_deleted: boolean;
}

/** Typed refusal reasons for `pullConnectionsSnapshot` (AC9: "no error
 * thrown to the user" — a refusal is always a `ServiceResult` failure with
 * one of these reasons in `code`, never a throw). */
export type PullConnectionsRefusalReason =
  | 'not_connected'
  | 'consent_expired'
  | 'consent_revoked'
  | 'not_eligible'
  | 'pull_in_flight'
  /** LinkedIn refused the request with HTTP 403 — NOT a revocation. We
   * cannot attribute a 403 from the wire alone (regional ineligibility vs.
   * a withdrawn app permission), so this refusal never destroys consent or
   * keychain state. */
  | 'region_blocked';

/** Story 59.4 (AC8): `trigger` threads through to the audit row via
 * `LinkedInDmaSnapshotIngest.runPull`. Defaults to `'manual'` — every 59.2
 * on-demand caller keeps its prior behavior unchanged. */
export interface PullConnectionsSnapshotOptions {
  trigger?: 'manual' | 'scheduled';
}

export class LinkedInDmaService {
  private readonly ctx: PluginContext;
  /** Story 59.4 (Task 6): plain listener slots, not an event emitter — one
   * subscriber (the plugin's scheduler wiring) is all this ever needs.
   * Wired by `LinkedInPlugin.onLoad` to `scheduler.start()`/`scheduler.stop()`
   * so a mid-session connect/disconnect arms/disarms the scheduler without
   * requiring an app restart, mirroring the plugin's own onLoad/onUnload
   * symmetry. */
  private onDidConnectCallback: (() => void) | null = null;
  private onDidDisconnectCallback: (() => void) | null = null;
  /** Single-flight guard for `pullConnectionsSnapshot` (AC7). The scheduler's
   * own `pullInFlight` flag only protects scheduler ticks — this one covers
   * EVERY caller of this (shared) service instance, including the
   * `linkedin:dmaPullConnections` manual IPC path, so a concurrent manual
   * pull can never race an active run and hijack its `in_progress` row via
   * the ingest's stale-run cleanup. */
  private pullInFlight = false;

  constructor(ctx: PluginContext) {
    if (!ctx)
      throw new Error('PluginContext is required for LinkedInDmaService');
    this.ctx = ctx;
  }

  /** Register a callback fired at the end of a successful `handleDmaCallback`
   * (i.e. after a fresh OAuth connect). Overwrites any previously-registered
   * callback — this service expects exactly one subscriber. */
  onDidConnect(callback: () => void): void {
    this.onDidConnectCallback = callback;
  }

  /** Register a callback fired at the end of a successful `disconnectDma`. */
  onDidDisconnect(callback: () => void): void {
    this.onDidDisconnectCallback = callback;
  }

  /**
   * DMA OAuth config. Builds `scopes` as a FRESH array literal on every
   * call — never references or mutates the extension's scope array in
   * `LinkedInService.getOAuthConfig()`.
   */
  async getDmaOAuthConfig(): Promise<DmaOAuthConfig> {
    const clientId = await this.ctx.secureConfig.getOAuthCredential(
      'linkedin',
      'client_id'
    );

    return {
      provider: 'linkedin_dma',
      client_id: clientId || '',
      redirect_uri: '',
      scopes: [DMA_SCOPE],
      auth_url: 'https://www.linkedin.com/oauth/v2/authorization',
      token_url: 'https://www.linkedin.com/oauth/v2/accessToken',
    };
  }

  /**
   * Start the DMA OAuth flow. Enforces the geo eligibility gate FIRST — a
   * non-attested user gets `{ success: false, error }` without an
   * Integration entity being created and without a browser opening. This
   * is the enforcement point: it applies even to a direct IPC invocation
   * that bypasses the UI's attestation prompt.
   */
  async startDmaOAuthFlow(): Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  > {
    try {
      const eligibility = await checkDmaEligibility(this.ctx.settingsService);
      if (!eligibility.eligible) {
        return {
          success: false,
          error:
            'LinkedIn DMA data portability is only available for EEA/CH users who have attested their location. Please confirm your location in settings first.',
        };
      }

      const config = await this.getDmaOAuthConfig();
      const integration = await this.createDmaIntegrationEntity(config);

      const { auth_url, state } = await runPkceLoopbackFlow({
        ctx: this.ctx,
        config,
        integration_id: integration.id,
        state_key_prefix: DMA_OAUTH_STATE_KEY_PREFIX,
        callback_error_label: 'DMA OAuth callback error:',
        open_log_message:
          'LinkedIn DMA OAuth URL opened in system browser (RFC 8252)',
        onCallback: (code, cbState) => this.handleDmaCallback(code, cbState),
      });

      return {
        success: true,
        data: { auth_url, state, integration_id: integration.id },
      };
    } catch (error) {
      logger.error('LinkedIn DMA OAuth flow start error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start LinkedIn DMA OAuth flow',
      };
    }
  }

  async handleDmaCallback(
    code: string,
    state: string
  ): Promise<
    ServiceResult<{
      integration_id: string;
      connected: boolean;
    }>
  > {
    try {
      const stateData = await retrieveOAuthStateSetting(
        this.ctx.settingsService,
        DMA_OAUTH_STATE_KEY_PREFIX,
        state
      );
      if (!stateData) throw new Error('Invalid or expired DMA OAuth state');

      const integrationId = stateData.integration_id;
      await this.loadLiveDmaIntegration(integrationId);

      const config = await this.getDmaOAuthConfig();
      const tokens = await exchangePkceCodeForTokens({
        code,
        config,
        code_verifier: stateData.code_verifier,
        error_prefix: 'DMA token exchange failed',
      });

      await this.loadLiveDmaIntegration(integrationId);
      await storeDmaTokensInKeychain(
        integrationId,
        tokens,
        this.ctx.secureStorage
      );
      try {
        await this.loadLiveDmaIntegration(integrationId);
      } catch (error) {
        await deleteDmaTokensFromKeychain(
          integrationId,
          this.ctx.secureStorage
        );
        throw error;
      }

      // No profile/email fetch: the DMA token only carries DMA_SCOPE, so
      // /v2/me (and friends) would fail. Snapshot pulls arrive in 59.2.
      await this.ctx.entityService.updateEntity(integrationId, {
        status: 'connected',
        authorized_at: new Date(),
      });

      await createDmaConsentEntity(this.ctx.entityService, {
        grantedScopes: config.scopes,
      });
      await deleteOAuthStateSetting(
        this.ctx.settingsService,
        DMA_OAUTH_STATE_KEY_PREFIX,
        state
      );

      // Reconnecting is one of the two remedies the DMA card offers for a
      // 403 — clear the marker so a successful reconnect leaves the honest
      // `region_blocked` state instead of stranding the user in it.
      await clearDmaRegionBlocked(this.ctx.settingsService);

      // Story 59.4 (Task 6): arm the scheduler for a connect that happens
      // mid-session (no restart needed) — a no-op when nothing is listening
      // (e.g. tests, or a host that hasn't wired the scheduler).
      this.onDidConnectCallback?.();

      return {
        success: true,
        data: { integration_id: integrationId, connected: true },
      };
    } catch (error) {
      logger.error('LinkedIn DMA OAuth callback error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'DMA OAuth callback failed',
      };
    }
  }

  /** Delegates to `computeDmaStatus` (Story 59.4 extraction — kept as a
   * thin instance method so every existing caller/test importing
   * `LinkedInDmaService.getDmaStatus` is unaffected). */
  async getDmaStatus(): Promise<DmaStatus> {
    return computeDmaStatus({
      entityService: this.ctx.entityService,
      settingsService: this.ctx.settingsService,
    });
  }

  /** Delegates to `handleDmaConsentRevoked` (Story 59.4 extraction — see
   * that function's doc for the full rationale; unchanged behavior). */
  async handleConsentRevoked(): Promise<void> {
    return handleDmaConsentRevoked(this.ctx.entityService);
  }

  /**
   * Disconnect the DMA connector. Deletes DMA keychain tokens ONLY
   * (`DMA_KEYCHAIN_SERVICE` — never the extension's
   * 'personalflow-linkedin-oauth'), marks DMA Integration entities
   * disconnected, and revokes `linkedin_dma` consent. Source-record
   * deletion happens ONLY when explicitly requested.
   */
  async disconnectDma(
    options: DisconnectDmaOptions
  ): Promise<ServiceResult<DisconnectDmaResult>> {
    try {
      const integrationResult = await this.ctx.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: DMA_INTEGRATION_TYPE },
      });

      const integrations =
        integrationResult.success && integrationResult.data
          ? integrationResult.data.entities
          : [];

      for (const integration of integrations) {
        await deleteDmaTokensFromKeychain(
          integration.id,
          this.ctx.secureStorage
        );
        await this.ctx.entityService.updateEntity(integration.id, {
          status: 'disconnected',
          disconnected_at: new Date(),
        });
      }

      await revokeDmaConsent(this.ctx.entityService);

      let sourceRecordsDeleted = false;
      if (options.deleteSourceRecords === true && this.ctx.db) {
        new ContactSourceRecordRepository(this.ctx.db).deleteBySourceConnector(
          DMA_SOURCE_CONNECTOR
        );
        sourceRecordsDeleted = true;
      }

      // Story 59.4 (Task 6): disarm the scheduler symmetrically with
      // onDidConnectCallback above — a disconnect mid-session must stop the
      // scheduler without requiring an app restart.
      this.onDidDisconnectCallback?.();

      return {
        success: true,
        data: {
          disconnected: true,
          source_records_deleted: sourceRecordsDeleted,
        },
      };
    } catch (error) {
      logger.error('LinkedIn DMA disconnect error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to disconnect LinkedIn DMA',
      };
    }
  }

  /**
   * Story 59.2 (AC1/AC8/AC9): pull the CONNECTIONS snapshot on demand and
   * land it as `linkedin_api` source records. Gate order mirrors the story's
   * Task 4.2: (1) DMA connected, (2) `linkedin_dma` consent granted + not
   * expired, (3) geo-eligible. A refusal is ALWAYS a typed `ServiceResult`
   * failure (`code` carries the machine-readable reason) — never a throw,
   * so an IPC caller always gets a well-formed result even when the pull
   * itself can't start. Once past the gate, the actual pull/ingest run
   * (`LinkedInDmaSnapshotIngest.runPull`) already catches its own mid-run
   * failures and returns a `status: 'failed'` result rather than throwing,
   * so a successful `ServiceResult` here (`success: true`) can still carry
   * `data.status === 'failed'` — that's an operational pull failure, not a
   * gating refusal, and the caller inspects `data.status` to tell them apart.
   */
  async pullConnectionsSnapshot(
    options: PullConnectionsSnapshotOptions = {}
  ): Promise<ServiceResult<PullConnectionsResult>> {
    // Single-flight (AC7): a concurrent pull — from any trigger — is refused
    // with a typed reason rather than allowed to race the active run (whose
    // `in_progress` row it would otherwise mark failed at its own start).
    if (this.pullInFlight) {
      return {
        success: false,
        error:
          'A LinkedIn DMA connections pull is already in progress. Wait for it to finish before starting another.',
        code: 'pull_in_flight' as PullConnectionsRefusalReason,
      };
    }
    this.pullInFlight = true;
    try {
      return await this.runPullConnectionsSnapshot(options);
    } finally {
      this.pullInFlight = false;
    }
  }

  /** The pre-59.4-race body of {@link pullConnectionsSnapshot}, unchanged —
   * split out so the single-flight guard above can wrap it in one
   * `try/finally` without re-indenting the whole flow. */
  private async runPullConnectionsSnapshot(
    options: PullConnectionsSnapshotOptions
  ): Promise<ServiceResult<PullConnectionsResult>> {
    const trigger = options.trigger ?? 'manual';
    try {
      const gate = await this.checkPullGates();
      if (gate.refusal) return gate.refusal;

      if (!this.ctx.db) {
        return {
          success: false,
          error: 'Database not available for LinkedIn DMA connections pull',
        };
      }

      const tokenResult = await getValidDmaAccessToken(
        gate.integrationId as string,
        (id) => this.ctx.entityService.getEntity(id),
        this.ctx.secureStorage
      );
      if (!tokenResult.success || !tokenResult.data) {
        return {
          success: false,
          error:
            tokenResult.error ||
            'Failed to get a valid LinkedIn DMA access token',
          code: 'not_connected' as PullConnectionsRefusalReason,
        };
      }

      const ingest = new LinkedInDmaSnapshotIngest({
        client: new LinkedInDmaSnapshotClient(),
        snapshotRepo: new LinkedInDmaSnapshotRepository(this.ctx.db),
        sourceRecordRepo: new ContactSourceRecordRepository(this.ctx.db),
        entityService: this.ctx.entityService,
        searchService: this.ctx.searchService,
        // Story 59.3: after a complete snapshot seals, diff it against each
        // connection's last complete-snapshot observation and emit
        // job-change review events. Relative-import precedent (this file,
        // above): plugins may construct a repository over `ctx.db` via a
        // relative import; they may not import repositories directly.
        jobChangeEmitter: new LinkedInDmaJobChangeEmitter({
          suggestionRepo: new AISuggestionRepositoryFacade(this.ctx.db),
        }),
      });

      const result = await ingest.runPull(tokenResult.data, { trigger });
      await this.reactToPullOutcome(result, trigger);

      return { success: true, data: result };
    } catch (error) {
      logger.error('LinkedIn DMA pull connections snapshot error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to pull LinkedIn DMA connections snapshot',
      };
    }
  }

  /**
   * React to one pull run's outcome — the three failure classes
   * `DmaPullErrorKind` distinguishes:
   *
   *   - `auth_revoked` (HTTP 401) — unchanged: mark consent revoked honestly.
   *   - `forbidden` (HTTP 403) — record the durable `region_blocked` marker
   *     and STOP. It must NEVER reach `handleConsentRevoked()`: a 403 is not
   *     attributable from the wire alone (regional ineligibility vs. a
   *     withdrawn app permission), and destroying local consent/keychain
   *     state over a possibly-regional, possibly-reversible refusal sends
   *     the user into a reconnect loop that cannot succeed.
   *   - `schema_mismatch` — an APP-SIDE bug, not a user state: logged
   *     loudly, consent untouched, nothing marked.
   *
   * The lifecycle audit row for a 403 is written here only for MANUAL
   * pulls; a scheduled pull's row is written by
   * `LinkedInDmaSnapshotScheduler` (which also has to stop itself), so the
   * two paths never double-append.
   */
  private async reactToPullOutcome(
    result: PullConnectionsResult,
    trigger: 'manual' | 'scheduled'
  ): Promise<void> {
    const errorKind: DmaPullErrorKind | undefined = result.errorKind;

    await applyDmaPullOutcome(this.ctx.settingsService, {
      status: result.status,
      errorKind,
      connectionsSeen: result.connectionsSeen,
      truncated: result.truncated,
    });

    if (result.status !== 'failed') {
      if (result.truncated) {
        logger.warn(
          'LinkedIn DMA connections pull was truncated at the run cap',
          {
            snapshot_id: result.snapshotId,
            connections_seen: result.connectionsSeen,
            records_skipped: result.recordsSkipped,
          }
        );
      }
      return;
    }

    if (errorKind === 'auth_revoked') {
      await this.handleConsentRevoked();
      return;
    }

    if (errorKind === 'forbidden') {
      logger.warn(
        'LinkedIn DMA pull refused by LinkedIn (HTTP 403) — recorded as region_blocked, consent left intact',
        { snapshot_id: result.snapshotId, trigger }
      );
      if (trigger === 'manual') this.recordLifecycleEvent('region_blocked');
      return;
    }

    if (errorKind === 'schema_mismatch') {
      logger.error(
        'LinkedIn DMA pull hit a response-schema mismatch — this is an APP-SIDE bug, not a user state. Consent left untouched; the connector keeps running.',
        { snapshot_id: result.snapshotId, error: result.error }
      );
    }
  }

  /** Append a lifecycle audit row when a database handle is available.
   * Relative-import precedent (this file, above): plugins may construct a
   * repository over `ctx.db` via a relative import. */
  private recordLifecycleEvent(
    event: LinkedInDmaLifecycleEvent,
    detail?: string
  ): void {
    if (!this.ctx.db) return;
    new LinkedInDmaLifecycleEventRepository(this.ctx.db).record(
      event,
      detail ?? null
    );
  }

  /**
   * The gate-check portion of `pullConnectionsSnapshot` (Task 4.2 order:
   * connected -> not-revoked -> not-expired -> consent granted/not-expired
   * -> geo-eligible), split out into its own method purely to keep
   * `pullConnectionsSnapshot`'s cyclomatic complexity under the ESLint
   * budget — behavior is unchanged. Returns `{ refusal: null,
   * integrationId }` when every gate passes, or `{ refusal: <ServiceResult
   * failure> }` on the first gate that doesn't.
   */
  private async checkPullGates(): Promise<{
    refusal: ServiceResult<PullConnectionsResult> | null;
    integrationId?: string;
  }> {
    const status = await this.getDmaStatus();
    if (status.status === 'disconnected') {
      return {
        refusal: {
          success: false,
          error:
            'LinkedIn DMA is not connected. Connect LinkedIn Data Portability in settings first.',
          code: 'not_connected' as PullConnectionsRefusalReason,
        },
      };
    }
    if (status.status === 'consent_revoked') {
      return {
        refusal: {
          success: false,
          error:
            'LinkedIn DMA consent has been revoked. Reconnect to grant consent again.',
          code: 'consent_revoked' as PullConnectionsRefusalReason,
        },
      };
    }
    if (status.status === 'expired') {
      return {
        refusal: {
          success: false,
          error:
            'LinkedIn DMA consent has expired. Reconnect to renew consent.',
          code: 'consent_expired' as PullConnectionsRefusalReason,
        },
      };
    }

    // status.status === 'connected' here, so integration_id is set — but
    // re-check consent explicitly rather than trusting getDmaStatus's
    // merged view (it can report `connected` with a null consent in the
    // narrow race between revocation and integration-status update).
    const consent = await getDmaConsent(this.ctx.entityService);
    if (!consent?.granted) {
      return {
        refusal: {
          success: false,
          error:
            'LinkedIn DMA consent has been revoked. Reconnect to grant consent again.',
          code: 'consent_revoked' as PullConnectionsRefusalReason,
        },
      };
    }
    if (isDmaConsentExpired(consent.expires_at)) {
      return {
        refusal: {
          success: false,
          error:
            'LinkedIn DMA consent has expired. Reconnect to renew consent.',
          code: 'consent_expired' as PullConnectionsRefusalReason,
        },
      };
    }

    const eligibility = await checkDmaEligibility(this.ctx.settingsService);
    if (!eligibility.eligible) {
      return {
        refusal: {
          success: false,
          error:
            'LinkedIn DMA data portability is only available for EEA/CH users who have attested their location.',
          code: 'not_eligible' as PullConnectionsRefusalReason,
        },
      };
    }

    return { refusal: null, integrationId: status.integration_id };
  }

  /**
   * Re-read the DMA Integration and refuse if Disconnect already won.
   * Used before the code exchange and again before/after the keychain write.
   */
  private async loadLiveDmaIntegration(integrationId: string): Promise<Entity> {
    const integration = await this.ctx.entityService.getEntity(integrationId);
    if (!integration.success || !integration.data) {
      throw new Error('DMA integration not found');
    }
    assertNotDisconnectedIntegration(integration.data);
    return integration.data;
  }

  private async createDmaIntegrationEntity(
    config: DmaOAuthConfig
  ): Promise<Entity> {
    const result = await this.ctx.entityService.createEntity('Integration', {
      integration_type: DMA_INTEGRATION_TYPE,
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      scopes: config.scopes,
      status: 'pending',
      provider: DMA_INTEGRATION_TYPE,
    });
    if (!result.success || !result.data)
      throw new Error('Failed to create DMA integration entity');
    return result.data;
  }
}
