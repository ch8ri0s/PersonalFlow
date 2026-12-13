// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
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
} from './helpers/UserCRUDHelper';
import { UserSessionService } from './UserSessionService';
import {
  deriveOnboardingStatus,
  readOnboardingStatus,
  ONBOARDING_STEP_COUNT,
  type OnboardingStatus,
} from './helpers/onboardingStatus';
import type {
  UserOptions,
  UserEntity,
  SessionOptions,
  SessionEntity,
  AuthResult,
  UserProfile,
  UserProfileUpdate,
  UserPropertiesUpdate,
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
  UserProfileUpdate,
  UserPropertiesUpdate,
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
    private readonly entityService: any, // Will be injected
    private readonly settingsService: any // Will be injected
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
    updates: UserPropertiesUpdate
  ): Promise<ServiceResult<UserEntity>> {
    return safeExecute(
      async () => {
        const existingResult = await this.getUser(userId);
        if (!existingResult.data) {
          throw new Error(`User ${userId} not found`);
        }

        const updatedData = buildUserUpdateData(existingResult.data, updates);

        // The entity `name` column is re-derived from `properties.full_name`
        // by EntityUpdateService (extractEntityName), so it follows.
        const updateResult = await this.entityService.updateEntity({
          id: userId,
          data: updatedData,
          userId,
        });

        if (!updateResult.success || !updateResult.data) {
          throw new Error(
            updateResult.error || `Failed to update user ${userId}`
          );
        }

        return updateResult.data as UserEntity;
      },
      {
        service: this.serviceName,
        operation: 'updateUser',
      }
    );
  }

  /**
   * Apply a Settings → Profile update. The profile speaks `name`; the user
   * entity stores it as `full_name` (see {@link UserProfileUpdate}).
   */
  async updateProfile(
    userId: string,
    profile: UserProfileUpdate
  ): Promise<ServiceResult<UserEntity>> {
    const { name, ...rest } = profile;
    return this.updateUser(userId, {
      ...rest,
      ...(name === undefined ? {} : { full_name: name }),
    });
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
    return this.sessions.validateSession(token);
  }

  /** Delete a session (delegated). */
  deleteSession(token: string): Promise<ServiceResult<void>> {
    return this.sessions.deleteSession(token);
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

  private async initializeUserSystem(): Promise<void> {
    await initializeDefaultAdminUser(this.createUser.bind(this), async () => ({
      data: await this.findSingleUser(),
    }));
  }

  /**
   * The single User entity, or null before one exists.
   *
   * PersonalFLOW is single-user by construction (createUser refuses once any
   * User exists; deferred-work.md DW-271 decision, 2026-10-16). This used to go
   * through findUserByUsername('admin'), but `username` is not in
   * EntityQueryBuilder.ALLOWED_JSON_PATHS: the filter was dropped with a warning
   * on every call and the query returned the first User whatever its name (the
   * startup user is usually named after the OS account, not 'admin'). This runs
   * that same unfiltered query on purpose, without the warning.
   */
  private async findSingleUser(): Promise<UserEntity | null> {
    const searchResult = await this.entityService.queryEntities(
      { type: 'User', limit: 1 },
      { service: this.serviceName, operation: 'findSingleUser' }
    );
    const entities = searchResult.data?.entities ?? [];
    return entities.length > 0 ? (entities[0] as UserEntity) : null;
  }

  /**
   * Get user by ID (alias for getUser for consistency)
   */
  async getUserById(userId: string): Promise<ServiceResult<UserEntity | null>> {
    return this.getUser(userId);
  }

  /**
   * Get the current user: the single User entity PersonalFLOW holds.
   */
  async getCurrentUser(): Promise<ServiceResult<UserEntity | null>> {
    return safeExecute(async () => this.findSingleUser(), {
      service: this.serviceName,
      operation: 'getCurrentUser',
    });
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
   * Get onboarding status for the current user — the single reader (AD-32).
   * Delegates to the leaf `readOnboardingStatus`, which the pre-init early
   * IPC handler also calls, so both answer the same for the same row.
   */
  async getOnboardingStatus(): Promise<ServiceResult<OnboardingStatus>> {
    return safeExecute(
      async () => {
        if (!this.db) {
          throw new Error('Database not available');
        }
        return readOnboardingStatus(this.db as IDatabaseAccess);
      },
      {
        service: this.serviceName,
        operation: 'getOnboardingStatus',
      }
    );
  }

  /**
   * Update onboarding step and/or mark as completed. Returns the status the
   * reader derives from the written values.
   */
  async updateOnboardingStatus(
    step: number,
    completed: boolean
  ): Promise<ServiceResult<OnboardingStatus>> {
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

        return deriveOnboardingStatus({ completed, step });
      },
      {
        service: this.serviceName,
        operation: 'updateOnboardingStatus',
      }
    );
  }

  /** The final onboarding step number (step 3, "Setup complete") */
  static readonly ONBOARDING_FINAL_STEP = ONBOARDING_STEP_COUNT;

  /**
   * Mark onboarding as fully completed
   */
  async completeOnboarding(): Promise<ServiceResult<OnboardingStatus>> {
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
