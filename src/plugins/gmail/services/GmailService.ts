// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Integration Service for Knowledge Graph
 *
 * Thin facade that composes a {@link GmailOAuthService} (Phase B sub-service
 * holding all OAuth state and lifecycle) with the small surface of Gmail
 * data-API calls (`getMessages`, `getContacts`, `isConnected`) and the
 * `disconnectAndCleanup` orchestrator that wraps OAuth disconnect with
 * scan-cancel and suggestion-clear side effects.
 *
 * Public API is byte-identical with the pre-Phase-B class. External callers
 * keep instantiating `new GmailService(...)` and calling the same methods;
 * delegation is internal.
 */

import { logger } from '../../../utils/logger.js';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { SecureStorage } from '../../core/types';
import { GmailOAuthService } from './oauth/GmailOAuthService';
import type { OAuthTokens } from './oauth/gmailOAuthTypes';
import type {
  GmailOAuthCompletionListener,
  GmailOAuthFailureListener,
} from './oauth/gmailOAuthEvents';
import type { GmailConsentGate, GmailConsentRefusal } from './gmailConsentGate';
import {
  resolveGmailAccessTokenOrThrow,
  serviceResultFromCaughtTokenError,
} from './resolveGmailAccessToken';

// Re-export OAuth types from the canonical source so existing importers of
// these symbols from `GmailService` continue to resolve. The actual
// declarations live in `./oauth/gmailOAuthTypes` to break the would-be
// circular dependency between GmailService and its pure helpers.
export type { OAuthConfig, OAuthTokens } from './oauth/gmailOAuthTypes';

/**
 * Structural shape of the scan-service surface used by
 * {@link GmailService.disconnectAndCleanup}. Declared structurally rather
 * than imported so GmailService stays decoupled from GmailScanService.
 */
export interface GmailDisconnectScanServiceLike {
  getProgress(): {
    success: boolean;
    data?: { status: string } | null | undefined;
  };
  cancelScan(): Promise<unknown>;
}

/**
 * Structural shape of the suggestion-repo surface used by
 * {@link GmailService.disconnectAndCleanup}.
 */
export interface GmailDisconnectSuggestionRepoLike {
  clearBySource(source: string): Promise<number>;
}

export class GmailService {
  private readonly entityService: EntityService;
  private readonly oauth: GmailOAuthService;
  private readonly consentGate: GmailConsentGate;

  /**
   * @param consentGate Story 62.3 — the `gmail` consent gate consulted before
   *   OAuth starts, before any token is handed out, and before a refresh
   *   talks to Google. Required so alternate composition roots cannot
   *   silently construct an ungated service.
   */
  constructor(
    entityService: EntityService,
    settingsService: SettingsService,
    secureStorage: SecureStorage,
    consentGate: GmailConsentGate
  ) {
    if (!entityService)
      throw new Error('EntityService is required for GmailService');
    if (!settingsService)
      throw new Error('SettingsService is required for GmailService');
    if (!consentGate)
      throw new Error('GmailConsentGate is required for GmailService');

    this.entityService = entityService;
    this.consentGate = consentGate;
    this.oauth = new GmailOAuthService(
      entityService,
      settingsService,
      secureStorage,
      consentGate
    );
  }

  // ---- OAuth surface (delegated to GmailOAuthService) ----

  /** Plugin unload: cancel pending sign-in timeouts (DW-277). */
  dispose(): void {
    this.oauth.dispose();
  }

  async startOAuthFlow(credentials?: {
    client_id?: string;
    client_secret?: string;
    redirect_uri?: string;
  }): Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  > {
    const refusal = await this.consentGate();
    if (refusal) {
      logger.warn('Gmail OAuth start refused by the consent gate', {
        code: refusal.code,
      });
      return { success: false, error: refusal.error, code: refusal.code };
    }

    return this.oauth.startOAuthFlow(credentials);
  }

  /**
   * DW-158 — pure delegate. The consent gate is enforced inside
   * `GmailOAuthService.handleCallback` (injected via the constructor), the
   * single choke point shared with the RFC 8252 loopback callback, so it is
   * not re-read here.
   */
  handleCallback(
    code: string,
    state: string
  ): Promise<
    ServiceResult<{
      email: string;
      integration_id: string;
    }>
  > {
    return this.oauth.handleCallback(code, state);
  }

  /**
   * Subscribe to successful loopback OAuth completions. The IPC layer uses this
   * to forward a `gmail:oauth:completed` event to the renderer so the UI can
   * refresh its status once the main-process token exchange finishes.
   */
  onOAuthCompleted(listener: GmailOAuthCompletionListener): () => void {
    return this.oauth.onOAuthCompleted(listener);
  }

  /**
   * DW-201 — subscribe to loopback OAuth attempts that ended without a grant.
   * The IPC layer forwards each as a `gmail:oauth:failed` event so the
   * renderer's connect flow stops waiting.
   */
  onOAuthFailed(listener: GmailOAuthFailureListener): () => void {
    return this.oauth.onOAuthFailed(listener);
  }

  /**
   * Story 62.3 / 62.5 — refresh is a live Google token grant, not a local
   * keychain read. After consent withdrawal the Integration stays connected,
   * so `gmail:getStatus`, `gmail:refreshToken`, force-reload, and scan
   * `refreshAuth` would otherwise keep rotating credentials.
   *
   * `GmailOAuthService.getValidAccessToken` still calls its own
   * `refreshTokens` after this class has already passed the gate, so a
   * granted caller is not double-blocked.
   */
  async refreshTokens(
    integration_id: string
  ): Promise<ServiceResult<OAuthTokens>> {
    const refusal = await this.consentGate();
    if (refusal) {
      logger.warn('Gmail token refresh refused by the consent gate', {
        code: refusal.code,
        integration_id,
      });
      return { success: false, error: refusal.error, code: refusal.code };
    }

    return this.oauth.refreshTokens(integration_id);
  }

  /**
   * DW-320 — consult the `gmail` consent gate without touching credentials.
   * Resolves `null` when access is allowed, else the refusal to report.
   */
  checkConsent(): Promise<GmailConsentRefusal | null> {
    return this.consentGate();
  }

  isAuthenticated(integration_id: string): Promise<boolean> {
    return this.oauth.isAuthenticated(integration_id);
  }

  hasStoredCredentials(integration_id: string): Promise<boolean> {
    return this.oauth.hasStoredCredentials(integration_id);
  }

  /**
   * Story 62.3 — the consent gate runs BEFORE delegating, so a refusal costs
   * neither a keychain read nor the refresh POST inside
   * `GmailOAuthService.getValidAccessToken`.
   *
   * Known interaction, benign: that delegate also runs
   * `reconcileMissingCredentials` when the keychain blob is gone while the
   * Integration entity still reads `connected`. A consent-refused integration
   * whose credentials also vanished therefore will not self-reconcile until
   * consent is restored — the user is blocked either way, and `gmail:getStatus`
   * stays truthful through its own `hasStoredCredentials` check.
   */
  async getValidAccessToken(
    integration_id: string
  ): Promise<ServiceResult<string>> {
    const refusal = await this.consentGate();
    if (refusal) {
      logger.warn('Gmail access token refused by the consent gate', {
        code: refusal.code,
        integration_id,
      });
      return { success: false, error: refusal.error, code: refusal.code };
    }

    return this.oauth.getValidAccessToken(integration_id);
  }

  disconnect(integration_id: string): Promise<ServiceResult<void>> {
    return this.oauth.disconnect(integration_id);
  }

  // ---- Gmail data API + connection check ----

  /**
   * Get Gmail messages
   */
  async getMessages(
    integration_id: string,
    query?: string
  ): Promise<ServiceResult<any[]>> {
    try {
      // Story 62.3 AC7 — the GATED public method, not `this.oauth` directly:
      // GmailConnector.fetchData -> getMessages was an ungated path to the
      // Gmail API, then reachable from the `connector:sync` IPC channel
      // (removed 2026-12-11); fetchData itself stays gated.
      const accessToken = resolveGmailAccessTokenOrThrow(
        await this.getValidAccessToken(integration_id),
        'Failed to get access token'
      );

      // Query Gmail API
      const response = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${query ? `q=${encodeURIComponent(query)}` : ''}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error(`Gmail API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        success: true,
        data: data.messages || [],
      };
    } catch (error) {
      logger.error('Gmail get messages error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return serviceResultFromCaughtTokenError(error, 'Failed to get messages');
    }
  }

  /**
   * Get Gmail contacts
   */
  async getContacts(integration_id: string): Promise<ServiceResult<any[]>> {
    try {
      // Story 62.3 AC7 — gated public method, same reasoning as getMessages.
      const accessToken = resolveGmailAccessTokenOrThrow(
        await this.getValidAccessToken(integration_id),
        'Failed to get access token'
      );

      // Query People API
      const response = await fetch(
        'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations',
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error(`People API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        success: true,
        data: data.connections || [],
      };
    } catch (error) {
      logger.error('Gmail get contacts error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return serviceResultFromCaughtTokenError(error, 'Failed to get contacts');
    }
  }

  /**
   * Check if Gmail is connected
   */
  async isConnected(): Promise<boolean> {
    try {
      const integrations = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });
      const entity =
        integrations.success && integrations.data
          ? integrations.data.entities[0]
          : undefined;
      if (!entity) {
        return false;
      }

      // Trust but verify: the entity's 'connected' flag can go stale if the
      // keychain token is cleared out-of-band (OS keychain reset, revoke).
      // Confirm a usable credential actually exists before reporting
      // connected — otherwise the UI advertises a dead integration.
      return await this.hasStoredCredentials(entity.id);
    } catch (error) {
      logger.error('Gmail connection check error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Return the id of the connected Gmail Integration entity, or null when no
   * Gmail account is connected. Used by the Epic 46 header-envelope stream to
   * obtain a valid access token.
   */
  async getConnectedIntegrationId(): Promise<string | null> {
    try {
      const integrations = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });
      const entity =
        integrations.success && integrations.data
          ? integrations.data.entities[0]
          : undefined;
      return entity?.id ?? null;
    } catch (error) {
      logger.error('Gmail integration lookup error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Disconnect Gmail with full cleanup of related state.
   *
   * Wraps {@link disconnect} with two additional steps that the
   * `gmail:disconnect` IPC handler previously orchestrated inline:
   *
   *   1. Cancel any active scan via the optional scan service.
   *   2. Clear pending Gmail-sourced suggestions via the optional repo.
   *   3. Standard disconnect — revoke Google token, delete keychain,
   *      update integration status, revoke consent.
   *
   * Each step is best-effort — failures are logged at warn level but do
   * not abort the sequence. Returns counts useful for surfacing in the UI.
   *
   * The two cleanup dependencies are passed per-call rather than via the
   * constructor so GmailService itself stays decoupled from the suggestion
   * repository and scan-service types.
   */
  async disconnectAndCleanup(
    integration_id: string,
    deps: {
      scanService?: GmailDisconnectScanServiceLike | null;
      suggestionRepository?: GmailDisconnectSuggestionRepoLike | null;
    }
  ): Promise<
    ServiceResult<{ scan_cancelled: boolean; suggestions_cleared: number }>
  > {
    const stats = { scan_cancelled: false, suggestions_cleared: 0 };

    // Step 1: Cancel any active scan
    if (deps.scanService) {
      try {
        const progress = deps.scanService.getProgress();
        if (progress?.success && progress.data?.status === 'scanning') {
          await deps.scanService.cancelScan();
          stats.scan_cancelled = true;
          logger.info('Active Gmail scan cancelled during disconnect');
        }
      } catch (error) {
        logger.warn(
          'Failed to cancel scan during disconnect, proceeding:',
          error as Error
        );
      }
    }

    // Step 2: Clear pending Gmail suggestions
    if (deps.suggestionRepository) {
      try {
        stats.suggestions_cleared =
          await deps.suggestionRepository.clearBySource('gmail_scan');
        logger.info(
          `Cleared ${stats.suggestions_cleared} pending Gmail suggestions`
        );
      } catch (error) {
        logger.warn(
          'Failed to clear suggestions during disconnect:',
          error as Error
        );
      }
    }

    // Step 3: Standard disconnect — revoke Google token, delete keychain,
    // update integration status, revoke consent.
    const disconnectResult = await this.oauth.disconnect(integration_id);
    if (!disconnectResult.success) {
      return {
        success: false,
        error: disconnectResult.error || 'Failed to disconnect Gmail',
        data: stats,
      };
    }

    return { success: true, data: stats };
  }
}
