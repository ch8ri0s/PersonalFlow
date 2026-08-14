// SPDX-License-Identifier: EUPL-1.2
/**
 * UserSessionService — stateful sub-service extracted from UserService.
 *
 * Owns the in-memory `activeSessions` cache and the five session-lifecycle
 * methods (`createSession` / `validateSession` / `deleteSession` /
 * `getUserSessions` / `revokeAllUserSessions`). UserService keeps a single
 * instance and delegates verbatim, so its public API is byte-identical
 * with the pre-split version.
 *
 * The Map cache is the invariant worth its own test surface: the first
 * `validateSession` call falls through to the database, populates the cache,
 * and subsequent calls hit it directly. `deleteSession` evicts proactively
 * so logged-out tokens stop being honoured.
 *
 * NOTE on dormant code: per `UserService.ts`'s ARCHITECTURAL POLICY comment,
 * none of the session/auth surface is currently exposed to the user (the app
 * runs without sign-up or login). Extracting it preserves the option to
 * activate it later without touching call sites; the alternative — deleting
 * the surface entirely — is left as a follow-up decision.
 */

import * as crypto from 'node:crypto';
import { safeExecute } from '../../utils/modernErrorHandling';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { SessionEntity, SessionOptions } from './UserService.types';
import {
  filterActiveSessions,
  isSessionExpired,
  buildSessionValidationResult,
  updateSessionAccessTime,
} from './helpers/UserSessionHelper';
import {
  buildSessionEntityData,
  getDefaultExpiration,
} from './helpers/UserSessionCRUDHelper';

const SERVICE_NAME = 'UserSessionService';

export class UserSessionService {
  private readonly activeSessions = new Map<string, SessionEntity>();

  constructor(private readonly entityService: any) {
    if (!entityService) {
      throw new Error('EntityService is required for UserSessionService');
    }
  }

  /** Generate a cryptographically secure base64url-encoded session token. */
  private generateSessionToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  /**
   * Create a new session for a user. Populates the in-memory cache so
   * the first `validateSession` after creation hits without a DB round-trip.
   */
  async createSession(
    options: SessionOptions
  ): Promise<ServiceResult<SessionEntity>> {
    return safeExecute(
      async () => {
        const { user_id, session_token, expires_at, metadata } = options;

        const token = session_token || this.generateSessionToken();
        const expiration = getDefaultExpiration(expires_at);

        const createResult = await this.entityService.createEntity(
          {
            type: 'Session',
            name: `Session for user ${user_id}`,
            data: buildSessionEntityData(user_id, token, expiration, metadata),
          },
          {
            service: SERVICE_NAME,
            operation: 'createSession',
          }
        );

        if (!createResult.data) {
          throw new Error('Failed to create session entity');
        }

        const session = createResult.data as SessionEntity;
        this.activeSessions.set(token, session);

        return session;
      },
      {
        service: SERVICE_NAME,
        operation: 'createSession',
      }
    );
  }

  /**
   * Validate a session token. Cache-first: the in-memory `activeSessions`
   * map is checked before the database. Expired sessions are deleted (cache
   * + DB) and surface as `Session expired`. Inactive sessions surface as
   * `Session is inactive` without deletion.
   *
   * On success, the session's `last_accessed_at` is bumped and the cache
   * entry is refreshed.
   */
  async validateSession(
    token: string
  ): Promise<ServiceResult<{ user: any; session: SessionEntity }>> {
    return safeExecute(
      async () => {
        // Check cache first
        let session = this.activeSessions.get(token);

        if (!session) {
          // Look up in database
          const searchResult = await this.entityService.queryEntities(
            {
              type: 'Session',
              properties: { session_token: token },
              limit: 1,
            },
            {
              service: SERVICE_NAME,
              operation: 'validateSession',
            }
          );

          const sessions = searchResult.data?.entities ?? [];
          if (sessions.length === 0) {
            throw new Error('Invalid session token');
          }

          session = sessions[0] as SessionEntity;
        }

        // Check if session is expired
        if (isSessionExpired(session)) {
          await this.deleteSession(token);
          throw new Error('Session expired');
        }

        // Check if session is active
        if (!session.properties.is_active) {
          throw new Error('Session is inactive');
        }

        // Get user
        const userResult = await this.entityService.getEntity(
          session.properties.user_id
        );
        if (!userResult.data) {
          throw new Error('User not found');
        }

        // Update last accessed time
        const updatedSessionData = updateSessionAccessTime(session);

        await this.entityService.updateEntity({
          id: session.id,
          data: updatedSessionData,
          userId: session.properties.user_id,
        });

        // Update cache
        session.properties = updatedSessionData;
        this.activeSessions.set(token, session);

        return buildSessionValidationResult(userResult.data, session);
      },
      {
        service: SERVICE_NAME,
        operation: 'validateSession',
      }
    );
  }

  /**
   * Delete a session (logout). Evicts the cache entry first, then deletes
   * the underlying entity if one exists.
   */
  async deleteSession(token: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Remove from cache
        this.activeSessions.delete(token);

        // Find and delete session entity
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Session',
            properties: { session_token: token },
            limit: 1,
          },
          {
            service: SERVICE_NAME,
            operation: 'deleteSession',
          }
        );

        const sessions = searchResult.data?.entities ?? [];
        if (sessions.length > 0) {
          await this.entityService.deleteEntity(sessions[0].id);
        }
      },
      {
        service: SERVICE_NAME,
        operation: 'deleteSession',
      }
    );
  }

  /**
   * Get all active (non-expired) sessions for a user.
   *
   * Filters DB results through `filterActiveSessions` so expired sessions
   * marked active in the DB don't make it back to the caller.
   */
  async getUserSessions(
    userId: string
  ): Promise<ServiceResult<SessionEntity[]>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Session',
            properties: { user_id: userId, is_active: true },
          },
          {
            service: SERVICE_NAME,
            operation: 'getUserSessions',
          }
        );

        return filterActiveSessions(
          searchResult.data?.entities || [],
          new Date()
        );
      },
      {
        service: SERVICE_NAME,
        operation: 'getUserSessions',
      }
    );
  }

  /** Revoke (delete) every active session for a user. */
  async revokeAllUserSessions(userId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const sessions = await this.getUserSessions(userId);

        if (sessions.data) {
          for (const session of sessions.data) {
            await this.deleteSession(session.properties.session_token);
          }
        }
      },
      {
        service: SERVICE_NAME,
        operation: 'revokeAllUserSessions',
      }
    );
  }
}
