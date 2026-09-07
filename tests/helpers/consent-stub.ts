// SPDX-License-Identifier: EUPL-1.2
/**
 * Fail-open consent port for tests that do not exercise revocation.
 * Matches appleConsentGate: absent / unread consent is not a revocation.
 */
export const neverGrantedConsent = {
  getConsent: async () => ({ success: true as const, data: undefined }),
};
