// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 62.6 — Shape B helper: turn a gated token ServiceResult into a string
 * or a ConsentGatedError that carries `.code` through catch flatteners.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../services/kg/privacy/consentInterlock';

const GENERIC_TOKEN_MESSAGE = 'Failed to get access token for Gmail API';

/**
 * Returns the access token, or throws.
 * Consent refusals throw {@link ConsentGatedError} so callers can copy `.code`
 * onto a ServiceResult; other failures throw a plain Error.
 */
export function resolveGmailAccessTokenOrThrow(
  tokenResult: ServiceResult<string>,
  genericMessage: string = GENERIC_TOKEN_MESSAGE
): string {
  if (tokenResult.success && tokenResult.data) {
    return tokenResult.data;
  }
  if (
    tokenResult.code === CONSENT_REQUIRED_CODE ||
    tokenResult.code === CONSENT_UNAVAILABLE_CODE
  ) {
    throw new ConsentGatedError(
      tokenResult.code,
      tokenResult.error ?? genericMessage
    );
  }
  throw new Error(tokenResult.error ?? genericMessage);
}

/** Copy `.code` from a ConsentGatedError onto a failed ServiceResult. */
export function serviceResultFromCaughtTokenError(
  error: unknown,
  fallbackMessage: string
): ServiceResult<never> {
  const message = error instanceof Error ? error.message : fallbackMessage;
  if (error instanceof ConsentGatedError) {
    return { success: false, error: message, code: error.code };
  }
  return { success: false, error: message };
}
