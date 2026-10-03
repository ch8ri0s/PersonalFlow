// SPDX-License-Identifier: EUPL-1.2
/**
 * OAuth completion poller for the Gmail onboarding wizard.
 *
 * `gmail:startOAuth` opens Google consent in the system browser (RFC 8252);
 * the wizard then polls `gmail:getStatus` until the loopback callback has
 * landed. Kept outside the page component so the page stays under the
 * component-size gate.
 */
import { gmailClient } from '../../ipc/clients';

export interface OAuthPollOptions {
  attemptId: string;
  activeAttemptRef: { current: string | null };
  inFlightRef: { current: boolean };
  failureCountRef: { current: number };
  onConnected: () => void;
  onFailure: (message: string) => void;
  fallbackError: string;
}

/** Consecutive status-check failures tolerated before surfacing an error. */
const MAX_POLL_FAILURES = 3;

export async function pollOAuthStatus(
  options: OAuthPollOptions
): Promise<void> {
  if (options.inFlightRef.current) return;
  options.inFlightRef.current = true;
  try {
    const result = await gmailClient.getStatus();
    if (
      options.activeAttemptRef.current === options.attemptId &&
      result.success &&
      result.data?.connected
    ) {
      options.onConnected();
      return;
    }
    if (!result.success) {
      options.failureCountRef.current += 1;
      if (options.failureCountRef.current >= MAX_POLL_FAILURES) {
        options.onFailure(result.error || options.fallbackError);
      }
    }
  } catch (error) {
    options.failureCountRef.current += 1;
    if (options.failureCountRef.current >= MAX_POLL_FAILURES) {
      options.onFailure(
        error instanceof Error ? error.message : options.fallbackError
      );
    }
  } finally {
    options.inFlightRef.current = false;
  }
}
