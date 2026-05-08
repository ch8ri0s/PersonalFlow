// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';

import { safeExecute } from '../../utils/modernErrorHandling';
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
import { UserSessionService } from './UserSessionService';
import type {
  UserOptions,
  UserEntity,
  SessionOptions,
  SessionEntity,
  AuthResult,
  UserProfile,
} from './UserService.types';

// Re-export the canonical types so existing importers (the helper files
// in `./helpers/` and any future ones) that grab them from `'../UserService'`
// keep resolving. Declarations themselves live in `./UserService.types`.
export type {
  UserOptions,
  UserEntity,
  SessionOptions,
  SessionEntity,
  AuthResult,
  UserProfile,
} from './UserService.types';

/**
 * ARCHITECTURAL POLICY: NO ACCOUNT REQUIRED
 * UserService auto-provisions a local-only user via initializeDefaultAdminUser().
 * No external authentication (Auth0, Firebase, etc.) is used. The authenticate()
 * method exists for internal session management only and is never exposed to the
 * user. Core app features must remain accessible without any sign-up or login.
 */
export class UserService extends BaseService {
  private readonly sessions: UserSessionService;

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private settingsService: any // Will be injected
  ) {
    super('UserService', db as any);
    this.sessions = new UserSessionService(entityService);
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
   * Create a new session for a user (delegated to {@link UserSessionService}).
   */
  createSession(
    options: SessionOptions
  ): Promise<ServiceResult<SessionEntity>> {
    return this.sessions.createSession(options);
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
   * Validate a session token (delegated to {@link UserSessionService}).
   */
  validateSession(
    token: string
  ): Promise<ServiceResult<{ user: UserEntity; session: SessionEntity }>> {
    return this.sessions.validateSession(token) as Promise<
      ServiceResult<{ user: UserEntity; session: SessionEntity }>
    >;
  }

  /** Delete a session (delegated). */
  deleteSession(token: string): Promise<ServiceResult<void>> {
    return this.sessions.deleteSession(token);
  }

  /** Get all active sessions for a user (delegated). */
  getUserSessions(userId: string): Promise<ServiceResult<SessionEntity[]>> {
    return this.sessions.getUserSessions(userId);
  }

  /** Revoke (delete) every active session for a user (delegated). */
  revokeAllUserSessions(userId: string): Promise<ServiceResult<void>> {
    return this.sessions.revokeAllUserSessions(userId);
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
