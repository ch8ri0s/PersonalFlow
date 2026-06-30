// SPDX-License-Identifier: EUPL-1.2
/**
 * UserSessionHelper - Helper functions for user session management
 * Extracted from UserService to reduce file size
 */

import type { SessionEntity, UserEntity } from '../UserService.types';

/**
 * Filter out expired sessions
 */
export function filterActiveSessions(
  sessions: any[],
  now: Date
): SessionEntity[] {
  return sessions.filter(
    (session: any) =>
      new Date((session as SessionEntity).properties.expires_at) > now
  ) as SessionEntity[];
}

/**
 * Check if session is expired
 */
export function isSessionExpired(session: SessionEntity): boolean {
  const now = new Date();
  const expiresAt = new Date(session.properties.expires_at);
  return now > expiresAt;
}

/**
 * Build session validation result
 */
export function buildSessionValidationResult(
  user: UserEntity,
  session: SessionEntity
): { user: UserEntity; session: SessionEntity } {
  return { user, session };
}

/**
 * Update session last accessed time
 */
export function updateSessionAccessTime(
  session: SessionEntity
): SessionEntity['properties'] {
  return {
    ...session.properties,
    last_accessed_at: new Date(),
  };
}
