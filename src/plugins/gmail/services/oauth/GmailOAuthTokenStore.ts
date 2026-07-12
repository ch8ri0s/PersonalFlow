// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth token store — the `personalflow-gmail-oauth` keychain blob.
 *
 * Now a thin binding of the shared {@link OAuthTokenStore} (oauth-core) to the
 * Gmail keychain service name. Behavior is byte-identical with the prior inline
 * implementation — same service name, same JSON round-trip, same `store` /
 * `get` / `delete` surface. Keeping this named class (and the exported service
 * constant) preserves every importer, including the Calendar plugin's Google
 * token adapter, which reuses this exact keychain blob.
 */

import type { SecureStorage } from '../../../core/types';
import { OAuthTokenStore } from '../../../oauth-core/OAuthTokenStore';
import { GOOGLE_OAUTH_KEYCHAIN_SERVICE } from '../../../oauth-core/providers';

/**
 * Keychain service name under which Gmail OAuth tokens are stored. Aliases the
 * shared Google grant constant in oauth-core (the Calendar plugin's Google
 * connector reuses the same blob) — value is unchanged: `personalflow-gmail-oauth`.
 */
export const GMAIL_OAUTH_KEYCHAIN_SERVICE = GOOGLE_OAUTH_KEYCHAIN_SERVICE;

export class GmailOAuthTokenStore extends OAuthTokenStore {
  constructor(secureStorage: SecureStorage) {
    super(secureStorage, GMAIL_OAUTH_KEYCHAIN_SERVICE);
  }
}
