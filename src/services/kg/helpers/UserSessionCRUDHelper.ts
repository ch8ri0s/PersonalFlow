// SPDX-License-Identifier: EUPL-1.2
/**
 * UserSessionCRUDHelper - Helper for session creation and deletion
 * Extracted from UserService to reduce file size
 */

/**
 * Build session entity data
 */
export function buildSessionEntityData(
  userId: string,
  token: string,
  expiration: Date,
  metadata?: Record<string, any>
): Record<string, any> {
  return {
    user_id: userId,
    session_token: token,
    expires_at: expiration.toISOString(),
    last_accessed_at: new Date(),
    is_active: true,
    metadata,
  };
}

/**
 * Generate default session expiration (30 days)
 */
export function getDefaultExpiration(expiresAt?: Date): Date {
  return expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
}
