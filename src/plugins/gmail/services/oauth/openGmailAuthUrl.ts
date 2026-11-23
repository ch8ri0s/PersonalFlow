// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * RFC 8252 Section 8.12 — open the Google sign-in page in the system browser,
 * never an embedded webview. Extracted from `GmailOAuthService.startOAuthFlow`.
 */
import { shell } from 'electron';
import { logger } from '../../../../utils/logger.js';

/** Open `authUrl`; throws a user-facing error when no browser can open it. */
export async function openGmailAuthUrl(
  authUrl: string,
  redirectUri: string
): Promise<void> {
  try {
    await shell.openExternal(authUrl);
    logger.info('Gmail OAuth URL opened in system browser (RFC 8252)', {
      authUrl: authUrl.substring(0, 100) + '...',
      redirectUri,
    });
  } catch (browserError) {
    logger.error('Failed to open OAuth URL in browser:', {
      error:
        browserError instanceof Error
          ? browserError.message
          : String(browserError),
    });
    throw new Error(
      'Failed to open OAuth URL in browser. Please ensure you have a default browser configured.'
    );
  }
}
