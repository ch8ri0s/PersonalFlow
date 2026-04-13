// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';

import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity } from './EntityService.types';
import * as crypto from 'crypto';
import {
  initializeUserDefaults,
  initializeDefaultAdminUser,
} from './helpers/UserServiceHelpers';
import {
  getUserStatisticsData,
  buildUserProfile,
  getUserPreferences,
  getUserSettings,
  getUserConsents,
} from './helpers/UserStatisticsHelper';
import {
  filterActiveSessions,
  isSessionExpired,
  buildSessionValidationResult,
  updateSessionAccessTime,
} from './helpers/UserSessionHelper';
import {
  findUserForAuth,
  verifyUserActive,
  verifyPassword,
  buildAuthResult,
  buildLoginUpdate,
} from './helpers/UserAuthHelper';
import { buildUserQuery, executeUserQuery } from './helpers/UserQueryHelper';
import {
  buildUserEntityData,
  checkUserExists,
  buildUserUpdateData,
  deleteUserAccount,
} from './helpers/UserCRUDHelper';
import {
  buildSessionEntityData,
  getDefaultExpiration,
} from './helpers/UserSessionCRUDHelper';

export interface UserOptions {
  username: string;
  email: string;
  full_name?: string;
  password_hash?: string;
  avatar_url?: string;
  timezone?: string;
  locale?: string;
  metadata?: Record<string, any>;
}

export interface UserEntity extends Entity {
  properties: {
    username: string;
    email: string;
    full_name?: string;
    password_hash?: string;
    avatar_url?: string;
    timezone?: string;
    locale?: string;
    is_active?: boolean;
    last_login_at?: Date;
    email_verified?: boolean;
    two_factor_enabled?: boolean;
    created_at?: Date;
    updated_at?: Date;
    metadata?: Record<string, any>;
  };
}

export interface SessionOptions {
  user_id: string;
  session_token?: string;
  expires_at?: Date;
  metadata?: Record<string, any>;
}

export interface SessionEntity extends Entity {
  properties: {
    user_id: string;
    session_token: string;
    expires_at: Date;
    last_accessed_at?: Date;
    ip_address?: string;
    user_agent?: string;
    is_active?: boolean;
    metadata?: Record<string, any>;
  };
}

export interface AuthResult {
  user: UserEntity;
  session: SessionEntity;
  token: string;
}

export interface UserProfile {
  user: UserEntity;
  preferences: Record<string, any>;
  settings: Record<string, any>;
  consents: Array<{
    consent_type: string;
    granted: boolean;
    granted_at?: Date;
  }>;
  statistics: {
    total_contacts: number;
    total_companies: number;
    total_meetings: number;
    last_activity_at?: Date;
  };
}

/**
 * ARCHITECTURAL POLICY: NO ACCOUNT REQUIRED
 * UserService auto-provisions a local-only user via initializeDefaultAdminUser().
 * No external authentication (Auth0, Firebase, etc.) is used. The authenticate()
 * method exists for internal session management only and is never exposed to the
 * user. Core app features must remain accessible without any sign-up or login.
 */
export class UserService extends BaseService {
  private activeSessions = new Map<string, SessionEntity>();

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private settingsService: any // Will be injected
  ) {
    super('UserService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // Initialize user-related tables and default user if needed
    await this.initializeUserSystem();
  }

  /**
   * Create a new user
   */
  async createUser(options: UserOptions): Promise<ServiceResult<UserEntity>> {
    return safeExecute(
      async () => {
        // Check if user already exists
        await checkUserExists(
          options.username,
          options.email,
          this.findUserByUsername.bind(this),
          this.findUserByEmail.bind(this)
        );

        // Create user entity
        const createResult = await this.entityService.createEntity(
          {
            type: 'User',
            name: options.full_name || options.username,
            data: buildUserEntityData(options),
          },
          {
            service: this.serviceName,
            operation: 'createUser',
          }
        );

        if (!createResult.data) {
          throw new Error('Failed to create user entity');
        }

        const user = createResult.data as UserEntity;

        // Initialize default user preferences
        await initializeUserDefaults(user.id, this.settingsService);

        return user;
      },
      {
        service: this.serviceName,
        operation: 'createUser',
      }
    );
  }

  /**
   * Find user by username
   */
  async findUserByUsername(
    username: string
  ): Promise<ServiceResult<UserEntity | null>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'User',
            properties: { username },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'findUserByUsername',
          }
        );

        const entities = searchResult.data?.entities ?? [];
        if (entities.length > 0) {
          return entities[0] as UserEntity;
        }

        return null;
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Find user by email
   */
  async findUserByEmail(
    email: string
  ): Promise<ServiceResult<UserEntity | null>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'User',
            properties: { email },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'findUserByEmail',
          }
        );

        const entities = searchResult.data?.entities ?? [];
        if (entities.length > 0) {
          return entities[0] as UserEntity;
        }

        return null;
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Get user by ID
   */
  async getUser(userId: string): Promise<ServiceResult<UserEntity | null>> {
    return safeExecute(
      async () => {
        const result = await this.entityService.getEntity(userId);
        return result.data as UserEntity | null;
      },
      {
        service: this.serviceName,
        operation: 'getUser',
      }
    );
  }

  /**
   * Update user information
   */
  async updateUser(
    userId: string,
    updates: Partial<UserOptions>
  ): Promise<ServiceResult<UserEntity>> {
    return safeExecute(
      async () => {
        const existingResult = await this.getUser(userId);
        if (!existingResult.data) {
          throw new Error(`User ${userId} not found`);
        }

        const updatedData = buildUserUpdateData(existingResult.data, updates);

        const updateResult = await this.entityService.updateEntity({
          id: userId,
          data: updatedData,
          userId,
        });

        return updateResult.data as UserEntity;
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Create a new session for a user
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
            service: this.serviceName,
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
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Authenticate user and create session
   */
  async authenticate(
    username: string,
    passwordHash: string
  ): Promise<ServiceResult<AuthResult>> {
    return safeExecute(
      async () => {
        // Find and verify user
        const user = await findUserForAuth(
          username,
          this.findUserByUsername.bind(this),
          this.findUserByEmail.bind(this)
        );

        verifyUserActive(user);
        await verifyPassword(passwordHash, user!.properties.password_hash);

        // Update last login
        await this.updateUser(user!.id, {
          metadata: buildLoginUpdate(user!),
        });

        // Create session
        const sessionResult = await this.createSession({
          user_id: user!.id,
        });

        if (!sessionResult.data) {
          throw new Error('Failed to create session');
        }

        return buildAuthResult(user!, sessionResult.data);
      },
      {
        service: this.serviceName,
        operation: 'userOperation',
      }
    );
  }

  /**
   * Validate a session token
   */
  async validateSession(
    token: string
  ): Promise<ServiceResult<{ user: UserEntity; session: SessionEntity }>> {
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
              service: this.serviceName,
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
        const userResult = await this.getUser(session.properties.user_id);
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
        service: this.serviceName,
        operation: 'userOperation',
      }
    );
  }

  /**
   * Delete a session (logout)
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
            service: this.serviceName,
            operation: 'deleteSession',
          }
        );

        const sessions = searchResult.data?.entities ?? [];
        if (sessions.length > 0) {
          await this.entityService.deleteEntity(sessions[0].id);
        }
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Get all active sessions for a user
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
            service: this.serviceName,
            operation: 'getUserSessions',
          }
        );

        return filterActiveSessions(
          searchResult.data?.entities || [],
          new Date()
        );
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Revoke all sessions for a user
   */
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
        service: this.serviceName,
        operation: 'revokeAllUserSessions',
      }
    );
  }

  /**
   * Get comprehensive user profile
   */
  async getUserProfile(userId: string): Promise<ServiceResult<UserProfile>> {
    return safeExecute(
      async () => {
        // Get user entity
        const userResult = await this.getUser(userId);
        if (!userResult.data) {
          throw new Error(`User ${userId} not found`);
        }

        const user = userResult.data;

        // Get user data from settings service
        const preferences = await getUserPreferences(
          userId,
          this.settingsService
        );
        const settings = await getUserSettings(userId, this.settingsService);
        const consents = await getUserConsents(userId, this.settingsService);
        const statisticsResult = await this.getUserStatistics(userId);

        return buildUserProfile(
          user,
          preferences,
          settings,
          consents,
          statisticsResult.data || {
            total_contacts: 0,
            total_companies: 0,
            total_meetings: 0,
          }
        );
      },
      {
        service: this.serviceName,
        operation: 'getUserProfile',
      }
    );
  }

  /**
   * Get user statistics
   */
  async getUserStatistics(
    userId: string
  ): Promise<ServiceResult<UserProfile['statistics']>> {
    return safeExecute(
      async () => getUserStatisticsData(userId, this.entityService),
      {
        service: this.serviceName,
        operation: 'userOperation',
      }
    );
  }

  /**
   * Delete user account and all associated data
   */
  async deleteUser(userId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        await deleteUserAccount(
          userId,
          () => this.revokeAllUserSessions(userId),
          (id) => this.settingsService.deleteUserData(id),
          (id) => this.entityService.deleteEntity(id)
        );
      },
      {
        service: this.serviceName,
        operation: 'deleteUser',
      }
    );
  }

  // Private helper methods

  private generateSessionToken(): string {
    // Use cryptographically secure random bytes for session tokens
    return crypto.randomBytes(32).toString('base64url');
  }

  private async initializeUserSystem(): Promise<void> {
    await initializeDefaultAdminUser(
      this.createUser.bind(this),
      this.findUserByUsername.bind(this)
    );
  }

  /**
   * Get user by ID (alias for getUser for consistency)
   */
  async getUserById(userId: string): Promise<ServiceResult<UserEntity | null>> {
    return this.getUser(userId);
  }

  /**
   * Get the current (default admin) user
   */
  async getCurrentUser(): Promise<ServiceResult<UserEntity | null>> {
    return safeExecute(
      async () => {
        const result = await this.findUserByUsername('admin');
        return result.data ?? null;
      },
      {
        service: this.serviceName,
        operation: 'getCurrentUser',
      }
    );
  }

  /**
   * Get user preferences as a flat record
   */
  async getUserPreferences(): Promise<ServiceResult<Record<string, any>>> {
    return safeExecute(
      async () => {
        const userResult = await this.getCurrentUser();
        if (!userResult.data) {
          return {};
        }
        return await getUserPreferences(
          userResult.data.id,
          this.settingsService
        );
      },
      {
        service: this.serviceName,
        operation: 'getUserPreferences',
      }
    );
  }

  /**
   * Set a single user preference
   */
  async setUserPreference(
    key: string,
    value: any
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const userResult = await this.getCurrentUser();
        if (!userResult.data) {
          throw new Error('No current user found');
        }
        await this.settingsService.setPreferences({
          category: 'user',
          preferences: { [key]: value },
          user_id: userResult.data.id,
        });
      },
      {
        service: this.serviceName,
        operation: 'setUserPreference',
      }
    );
  }

  /**
   * Get onboarding status for the current user
   */
  async getOnboardingStatus(): Promise<
    ServiceResult<{ completed: boolean; step: number }>
  > {
    return safeExecute(
      async () => {
        const userResult = await this.getCurrentUser();
        if (!userResult.data) {
          return { completed: false, step: 0 };
        }

        const props = userResult.data.properties as Record<string, any>;
        const completed =
          props.onboarding_completed === 1 ||
          props.onboarding_completed === true;
        const step =
          typeof props.onboarding_step === 'number' ? props.onboarding_step : 0;

        return { completed, step };
      },
      {
        service: this.serviceName,
        operation: 'getOnboardingStatus',
      }
    );
  }

  /**
   * Update onboarding step and/or mark as completed
   */
  async updateOnboardingStatus(
    step: number,
    completed: boolean
  ): Promise<ServiceResult<{ completed: boolean; step: number }>> {
    return safeExecute(
      async () => {
        const userResult = await this.getCurrentUser();
        if (!userResult.data) {
          throw new Error('No current user found');
        }

        const user = userResult.data;
        const existingProps = user.properties as Record<string, any>;

        const updateResult = await this.entityService.updateEntity({
          id: user.id,
          data: {
            ...existingProps,
            onboarding_step: step,
            onboarding_completed: completed ? 1 : 0,
            updated_at: new Date().toISOString(),
          },
          userId: user.id,
        });

        if (!updateResult.data) {
          throw new Error('Failed to update onboarding status');
        }

        return { completed, step };
      },
      {
        service: this.serviceName,
        operation: 'updateOnboardingStatus',
      }
    );
  }

  /** The final onboarding step number (manual or gmail path) */
  static readonly ONBOARDING_FINAL_STEP = 2;

  /**
   * Mark onboarding as fully completed
   */
  async completeOnboarding(): Promise<
    ServiceResult<{ completed: boolean; step: number }>
  > {
    return this.updateOnboardingStatus(UserService.ONBOARDING_FINAL_STEP, true);
  }

  /**
   * Query users with filters
   */
  async queryUsers(
    options: {
      limit?: number;
      offset?: number;
      is_active?: boolean;
    } = {}
  ): Promise<ServiceResult<UserEntity[]>> {
    return safeExecute(
      async () => {
        const query = buildUserQuery(options);
        return executeUserQuery(this.entityService, query);
      },
      {
        service: this.serviceName,
        operation: 'queryUsers',
      }
    );
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
