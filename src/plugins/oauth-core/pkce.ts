// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — PKCE + CSRF primitives (RFC 7636 / RFC 8252).
 *
 * Pure functions, no provider specifics. Extracted from the Gmail OAuth
 * helpers so every provider plugin shares one implementation; the Gmail
 * helpers now re-export these under their original names.
 */
import * as crypto from 'node:crypto';

/**
 * Generate a cryptographically secure random state token (base64url-encoded
 * 32 bytes). Used as the OAuth `state` parameter to defend against CSRF
 * during the auth-code callback (RFC 8252 §5.3.5).
 */
export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Generate a PKCE code verifier (base64url-encoded 64 bytes, well above the
 * 43-octet minimum from RFC 7636 §4.1). Stored secret-side; the derived
 * challenge travels in the auth URL.
 */
export function generateCodeVerifier(): string {
  return crypto.randomBytes(64).toString('base64url');
}

/**
 * Derive the PKCE S256 code challenge for a given verifier (RFC 7636 §4.2).
 * Returns the base64url-encoded SHA-256 digest.
 */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  hash.update(verifier);
  return hash.digest('base64url');
}
