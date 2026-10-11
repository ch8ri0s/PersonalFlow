// SPDX-License-Identifier: EUPL-1.2
/**
 * Gate Calendar's Google token path with the Gmail consent interlock.
 *
 * Calendar v1 reuses the Gmail Google grant (same keychain blob, same
 * `read_calendar` scope on the Gmail consent record). Story 62.3 / 62.5
 * gated `GmailService.getValidAccessToken` / `refreshTokens`, but the
 * calendar plugin's `OAuthTokenProvider` kept reading and refreshing that
 * blob after withdrawal — auto-sync (default-on, 15 min) and `calendar:syncNow`
 * would still call Google Calendar and could rotate the shared refresh token.
 *
 * Wrapping `getValidAccessToken` is the same seam GmailService uses: refuse
 * before any keychain read or token-endpoint POST. Microsoft calendar is a
 * different grant and is not wrapped.
 */

import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { GmailConsentGate } from '../../gmail/services/gmailConsentGate';

/** The only method GoogleCalendarConnector needs from the token provider. */
export interface AccessTokenProvider {
  getValidAccessToken(integration_id: string): Promise<ServiceResult<string>>;
}

/**
 * Return a provider that consults `consentGate` on every token acquisition.
 * A refusal is copied onto the `ServiceResult` (`code` + `error`); the
 * inner provider is not called.
 */
export function wrapWithGmailConsentGate(
  provider: AccessTokenProvider,
  consentGate: GmailConsentGate
): AccessTokenProvider {
  return {
    async getValidAccessToken(
      integration_id: string
    ): Promise<ServiceResult<string>> {
      const refusal = await consentGate();
      if (refusal) {
        logger.warn(
          'Google Calendar token refused by the Gmail consent gate',
          { code: refusal.code, integration_id }
        );
        return {
          success: false,
          error: refusal.error,
          code: refusal.code,
        };
      }
      return provider.getValidAccessToken(integration_id);
    },
  };
}
