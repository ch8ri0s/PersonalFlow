import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';

import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity } from './EntityService.types';
// import { v4 as uuidv4 } from 'uuid'; // Used in userSessionManager
import bcrypt from 'bcrypt';
import * as crypto from 'crypto';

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

export class UserService extends BaseService {
  private activeSessions = new Map<string, SessionEntity>();

  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private settingsService: any // Will be injected
  ) {
    super('UserService', db);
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
        const {
          username,
          email,
          full_name,
          password_hash,
          avatar_url,
          timezone,
          locale,
          metadata,
        } = options;

        // Check if user already exists
        const existingByUsername = await this.findUserByUsername(username);
        if (existingByUsername.data) {
          throw new Error(`User with username '${username}' already exists`);
        }

        const existingByEmail = await this.findUserByEmail(email);
        if (existingByEmail.data) {
          throw new Error(`User with email '${email}' already exists`);
        }

        // Create user entity
        const createResult = await this.entityService.createEntity(
          {
            type: 'User',
            name: full_name || username,
            data: {
              username,
              email,
              full_name,
              password_hash,
              avatar_url,
              timezone: timezone || 'UTC',
              locale: locale || 'en',
              is_active: true,
              email_verified: false,
              two_factor_enabled: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              metadata,
            },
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
        await this.initializeUserDefaults(user.id);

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

        if (searchResult.data && searchResult.data.length > 0) {
          return searchResult.data[0] as UserEntity;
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

        if (searchResult.data && searchResult.data.length > 0) {
          return searchResult.data[0] as UserEntity;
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

        const existing = existingResult.data;

        // Merge updates with existing data
        const updatedData = {
          ...existing.properties,
          ...updates,
          updated_at: new Date().toISOString(),
        };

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

        // Generate session token if not provided
        const token = session_token || this.generateSessionToken();

        // Default expiration: 30 days from now
        const expiration =
          expires_at || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

        const createResult = await this.entityService.createEntity(
          {
            type: 'Session',
            name: `Session for user ${user_id}`,
            data: {
              user_id,
              session_token: token,
              expires_at: expiration.toISOString(),
              last_accessed_at: new Date(),
              is_active: true,
              metadata,
            },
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

        // Cache active session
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
        // Find user by username or email
        let user = await this.findUserByUsername(username);
        if (!user.data) {
          user = await this.findUserByEmail(username);
        }

        if (!user.data) {
          throw new Error('User not found');
        }

        if (!user.data.properties.is_active) {
          throw new Error('User account is inactive');
        }

        // Verify password using bcrypt
        if (!user.data.properties.password_hash) {
          throw new Error('Invalid credentials');
        }

        const isValidPassword = await bcrypt.compare(
          passwordHash,
          user.data.properties.password_hash
        );
        if (!isValidPassword) {
          throw new Error('Invalid credentials');
        }

        // Update last login
        await this.updateUser(user.data.id, {
          metadata: {
            ...user.data.properties.metadata,
            last_login_at: new Date().toISOString(),
          },
        });

        // Create session
        const sessionResult = await this.createSession({
          user_id: user.data.id,
        });

        if (!sessionResult.data) {
          throw new Error('Failed to create session');
        }

        return {
          user: user.data,
          session: sessionResult.data,
          token: sessionResult.data.properties.session_token,
        };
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

          if (!searchResult.data || searchResult.data.length === 0) {
            throw new Error('Invalid session token');
          }

          session = searchResult.data[0] as SessionEntity;
        }

        // Check if session is expired
        const now = new Date();
        const expiresAt = new Date(session.properties.expires_at);

        if (now > expiresAt) {
          // Clean up expired session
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
        const updatedSessionData = {
          ...session.properties,
          last_accessed_at: new Date(),
        };

        await this.entityService.updateEntity({
          id: session.id,
          data: updatedSessionData,
          userId: session.properties.user_id,
        });

        // Update cache
        session.properties = updatedSessionData;
        this.activeSessions.set(token, session);

        return {
          user: userResult.data,
          session,
        };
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

        if (searchResult.data && searchResult.data.length > 0) {
          await this.entityService.deleteEntity(searchResult.data[0].id);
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

        // Filter out expired sessions
        const now = new Date();
        const activeSessions = (searchResult.data || []).filter(
          (session: any) =>
            new Date((session as SessionEntity).properties.expires_at) > now
        );

        return activeSessions as SessionEntity[];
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

        // Get user preferences
        const preferencesResult =
          await this.settingsService.getAllPreferences(userId);
        const preferences = preferencesResult.data || {};

        // Get user settings
        const settingsResult =
          await this.settingsService.getAllSettings(userId);
        const settings = settingsResult.data || {};

        // Get user consents
        const consentsResult =
          await this.settingsService.getUserConsents(userId);
        const consents = (consentsResult.data || []).map((consent: any) => ({
          consent_type: consent.properties.consent_type,
          granted: consent.properties.granted,
          granted_at: consent.properties.granted_at
            ? new Date(consent.properties.granted_at)
            : undefined,
        }));

        // Get user statistics
        const statistics = await this.getUserStatistics(userId);

        return {
          user,
          preferences,
          settings,
          consents,
          statistics: statistics.data || {
            total_contacts: 0,
            total_companies: 0,
            total_meetings: 0,
          },
        };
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
      async () => {
        // Count user's entities
        const contactsResult = await this.entityService.queryEntities(
          {
            type: 'Contact',
            properties: { created_by: userId },
          },
          {
            service: this.serviceName,
            operation: 'getUserStatistics',
          }
        );

        const companiesResult = await this.entityService.queryEntities(
          {
            type: 'Company',
            properties: { created_by: userId },
          },
          {
            service: this.serviceName,
            operation: 'operation',
          }
        );

        const meetingsResult = await this.entityService.queryEntities({
          type: 'Meeting',
          properties: { created_by: userId },
        });

        // Get last activity time
        const recentEntitiesResult = await this.entityService.queryEntities({
          properties: { created_by: userId },
          limit: 1,
        });

        const lastActivityAt =
          recentEntitiesResult.data && recentEntitiesResult.data.length > 0
            ? recentEntitiesResult.data[0].created_at
            : undefined;

        return {
          total_contacts: contactsResult.data?.length || 0,
          total_companies: companiesResult.data?.length || 0,
          total_meetings: meetingsResult.data?.length || 0,
          last_activity_at: lastActivityAt,
        };
      },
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
        // Revoke all sessions first
        await this.revokeAllUserSessions(userId);

        // Delete user settings and preferences
        await this.settingsService.deleteUserData(userId);

        // Delete user entity
        await this.entityService.deleteEntity(userId);

        // Note: In a complete implementation, you might want to anonymize
        // or reassign user-created entities rather than delete them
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
    // Check if default user exists, create if not
    const defaultUserResult = await this.findUserByUsername('admin');

    if (!defaultUserResult.data) {
      // Hash the default admin password
      const hashedPassword = await bcrypt.hash('admin', 12);
      await this.createUser({
        username: 'admin',
        email: 'admin@localhost',
        full_name: 'Administrator',
        password_hash: hashedPassword,
        timezone: 'UTC',
        locale: 'en',
      });
    }
  }

  private async initializeUserDefaults(userId: string): Promise<void> {
    // Set default user preferences
    await this.settingsService.setPreferences({
      category: 'ui',
      preferences: {
        theme: 'light',
        language: 'en',
        sidebar_collapsed: false,
        notifications_enabled: true,
      },
      user_id: userId,
    });

    await this.settingsService.setPreferences({
      category: 'contacts',
      preferences: {
        auto_sync: true,
        show_duplicates_warning: true,
        default_view: 'grid',
      },
      user_id: userId,
    });

    // Record default consents
    await this.settingsService.recordConsent({
      consent_type: 'essential_functionality',
      granted: true,
      purpose: 'Enable core application functionality',
      user_id: userId,
    });
  }

  /**
   * Get user by ID (alias for getUser for consistency)
   */
  async getUserById(userId: string): Promise<ServiceResult<UserEntity | null>> {
    return this.getUser(userId);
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
        const query: any = {
          type: 'User',
          limit: options.limit || 10,
          offset: options.offset || 0,
        };

        if (options.is_active !== undefined) {
          query.properties = { is_active: options.is_active };
        }

        const result = await this.entityService.queryEntities(query, {
          service: this.serviceName,
          operation: 'queryUsers',
        });

        return (result.data || []) as UserEntity[];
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
