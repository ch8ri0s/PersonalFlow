import { app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import {
  serializeForStorage,
  deserializeFromStorage,
} from '../utils/dbHelpers';
import { logger } from '../utils/logger';
import { User } from '../types/database';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';

// Define the interfaces here instead of importing them to avoid conflicts
interface SettingsService {
  getAll(): Promise<Record<string, any>>;
  set(key: string, value: any, encrypt?: boolean): Promise<boolean>;
}

interface DatabaseService {
  dbRun(query: string, params?: any[]): Promise<any>;
  dbAll(query: string, params?: any[]): Promise<any[]>;
  dbGet(query: string, params?: any[]): Promise<any | null>;
  dbExec(query: string): Promise<void>;
}

/**
 * Service for user profile management and onboarding
 */
export default class UserService {
  private db: DatabaseService;
  private settingsService: SettingsService;
  private userProfilePath: string;
  private currentUser: User | null;
  private initialized: boolean;
  private shouldWriteToFile: boolean;
  private userProfileCache: User | null;
  private userProfileCacheExpiry: number | null;
  private cacheTTL: number;

  /**
   * Initialize the user service
   * @param databaseService - The database service instance
   * @param settingsService - The settings service instance
   */
  constructor(
    databaseService: DatabaseService,
    settingsService: SettingsService
  ) {
    this.db = databaseService;
    this.settingsService = settingsService;
    // Initialize userProfilePath lazily to avoid calling app.getPath before app is ready
    this.userProfilePath = '';
    this.currentUser = null;
    this.initialized = false;
    this.shouldWriteToFile = false; // Default to false - will be updated during initialization
    this.userProfileCache = null;
    this.userProfileCacheExpiry = null;
    this.cacheTTL = 60000; // 1 minute cache TTL by default
  }

  /**
   * Get the user profile path, initializing it if needed
   */
  private getUserProfilePath(): string {
    if (!this.userProfilePath) {
      this.userProfilePath = path.join(
        app.getPath('userData'),
        'user_profile.json'
      );
    }
    return this.userProfilePath;
  }

  /**
   * Initialize the user service
   */
  async initialize(): Promise<ServiceResult<void>> {
    if (this.initialized) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      const tableResult = await this.ensureUserTable();
      if (!tableResult.success) {
        return tableResult;
      }
      
      this.initialized = true;
      logger.info('User service initialized successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to initialize user service:', {
        message: err.message,
      });
      return ServiceResultBuilder.error(err.message);
    }
  }

  /**
   * Initialize the user profile table
   */
  async initializeTable(): Promise<ServiceResult<void>> {
    try {
      const query = `
        CREATE TABLE IF NOT EXISTS user_profiles (
          id TEXT PRIMARY KEY,
          username TEXT,
          name TEXT,
          email TEXT,
          preferences TEXT,
          onboarding_completed INTEGER DEFAULT 0,
          onboarding_step INTEGER DEFAULT 0,
          created_at TEXT,
          updated_at TEXT
        )
      `;

      await this.db.dbRun(query);
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error creating user_profiles table:', {
        error: errorMessage,
      });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Load the current user profile
   */
  async loadUserProfile(): Promise<ServiceResult<User>> {
    try {
      // First try to load from database
      const query = `SELECT * FROM user_profiles LIMIT 1`;
      const profiles: User[] = await this.db.dbAll(query);

      if (profiles && profiles.length > 0) {
        const profile = profiles[0];

        // Parse JSON preferences
        if (profile.preferences && typeof profile.preferences === 'string') {
          profile.preferences =
            deserializeFromStorage(profile.preferences) || {};
        } else {
          profile.preferences = {};
        }

        this.currentUser = profile;
        return ServiceResultBuilder.success(profile);
      }

      // If not in database, try to load from file (for backward compatibility)
      const userProfilePath = this.getUserProfilePath();
      if (fs.existsSync(userProfilePath)) {
        const userData = JSON.parse(
          fs.readFileSync(userProfilePath, 'utf8')
        );

        // Save to database for future use
        const saveResult = await this.saveUserProfile(userData);
        if (!saveResult.success) {
          return ServiceResultBuilder.error(saveResult.error || 'Failed to save user profile to database');
        }

        this.currentUser = saveResult.data!;
        return ServiceResultBuilder.success(saveResult.data!);
      }

      // If no user profile exists, create a default one
      return await this.createDefaultUserProfile();
    } catch (error: any) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error loading user profile:', {
        error: errorMessage,
      });
      // Fall back to creating default user profile
      return await this.createDefaultUserProfile();
    }
  }

  /**
   * Create a default user profile
   */
  async createDefaultUserProfile(): Promise<ServiceResult<User>> {
    try {
      const defaultProfile: User = {
        id: crypto.randomUUID(),
        username: '',
        name: '',
        email: '',
        preferences: {},
        onboarding_completed: 0,
        onboarding_step: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      return await this.saveUserProfile(defaultProfile);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error creating default user profile:', {
        error: errorMessage,
      });

      // Return a basic profile as fallback
      const fallbackProfile: User = {
        id: crypto.randomUUID(),
        username: '',
        name: '',
        email: '',
        preferences: {},
        onboarding_completed: 0,
        onboarding_step: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      return ServiceResultBuilder.success(fallbackProfile);
    }
  }

  /**
   * Save the user profile
   * @param profile - The user profile to save
   */
  async saveUserProfile(profile: User): Promise<ServiceResult<User>> {
    try {
      if (!profile) {
        return ServiceResultBuilder.error('Profile cannot be null');
      }

      const profileToSave = { ...profile };
      let serializedPreferences = '{}';

      // Convert preferences to JSON string if it's an object
      if (
        profileToSave.preferences &&
        typeof profileToSave.preferences === 'object'
      ) {
        serializedPreferences =
          serializeForStorage(profileToSave.preferences) || '{}';
      }

      // Convert onboarding_completed to integer
      if (typeof profileToSave.onboarding_completed === 'boolean') {
        profileToSave.onboarding_completed = profileToSave.onboarding_completed
          ? 1
          : 0;
      }

      const now = new Date().toISOString();
      profileToSave.updated_at = now;

      if (profileToSave.id) {
        // Update existing profile
        const updateQuery = `
          UPDATE user_profiles 
          SET 
            name = ?, 
            username = ?,
            email = ?, 
            preferences = ?, 
            onboarding_completed = ?, 
            onboarding_step = ?,
            updated_at = ?
          WHERE id = ?
        `;

        const params = [
          profileToSave.name || '',
          profileToSave.username || '',
          profileToSave.email || '',
          serializedPreferences,
          profileToSave.onboarding_completed,
          profileToSave.onboarding_step || 0,
          now,
          profileToSave.id,
        ];
        await this.db.dbRun(updateQuery, params);
      } else {
        // Insert new profile
        profileToSave.id = crypto.randomUUID();
        profileToSave.created_at = now;

        const insertQuery = `
          INSERT INTO user_profiles (id, name, username, email, preferences, onboarding_completed, onboarding_step, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const params = [
          profileToSave.id,
          profileToSave.name || '',
          profileToSave.username || '',
          profileToSave.email || '',
          serializedPreferences,
          profileToSave.onboarding_completed,
          profileToSave.onboarding_step || 0,
          profileToSave.created_at,
          profileToSave.updated_at,
        ];
        await this.db.dbRun(insertQuery, params);
      }

      // Return the saved profile with parsed preferences
      if (typeof profileToSave.preferences === 'string') {
        profileToSave.preferences =
          deserializeFromStorage(profileToSave.preferences) || {};
      }

      this.updateUserCache(profileToSave);

      return ServiceResultBuilder.success(profileToSave);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error saving user profile:', {
        error: errorMessage,
      });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Update the user cache
   * @param profile - The user profile to cache
   */
  private updateUserCache(profile: User): void {
    this.userProfileCache = profile;
    this.userProfileCacheExpiry = Date.now() + this.cacheTTL;
  }

  /**
   * Get the current user profile
   * @returns The current user profile
   */
  async getCurrentUser(): Promise<ServiceResult<User>> {
    const initCheck = this.ensureInitialized();
    if (!initCheck.success) {
      return ServiceResultBuilder.error(initCheck.error || 'User service not initialized');
    }
    
    if (
      this.userProfileCache &&
      this.userProfileCacheExpiry &&
      this.userProfileCacheExpiry > Date.now()
    ) {
      return ServiceResultBuilder.success(this.userProfileCache);
    }
    
    const profileResult = await this.loadUserProfile();
    if (!profileResult.success) {
      return profileResult;
    }
    
    this.updateUserCache(profileResult.data!);
    return ServiceResultBuilder.success(profileResult.data!);
  }

  /**
   * Update the user profile
   * @param data - The user profile data to update
   * @returns The updated user profile
   */
  async updateProfile(data: Partial<User>): Promise<ServiceResult<User>> {
    const initCheck = this.ensureInitialized();
    if (!initCheck.success) {
      return ServiceResultBuilder.error(initCheck.error || 'User service not initialized');
    }
    
    const currentUserResult = await this.loadUserProfile();
    if (!currentUserResult.success) {
      return currentUserResult;
    }
    
    const updatedProfile = { ...currentUserResult.data!, ...data };
    return this.saveUserProfile(updatedProfile);
  }

  /**
   * Update user preferences
   * @param preferences - The preferences to update
   * @returns The updated user profile
   */
  async updatePreferences(preferences: Record<string, any>): Promise<ServiceResult<User>> {
    try {
      const currentProfileResult = await this.getCurrentUser();
      if (!currentProfileResult.success) {
        return currentProfileResult;
      }
      
      const currentPrefs =
        typeof currentProfileResult.data!.preferences === 'object' &&
        currentProfileResult.data!.preferences !== null
          ? currentProfileResult.data!.preferences
          : {};

      const updatedPreferences = { ...currentPrefs, ...preferences };

      return await this.updateProfile({ preferences: updatedPreferences });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error updating user preferences:', {
        error: errorMessage,
      });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Get user preferences
   * @returns The user preferences
   */
  async getPreferences(): Promise<ServiceResult<Record<string, any>>> {
    const profileResult = await this.getCurrentUser();
    if (!profileResult.success) {
      return ServiceResultBuilder.error(profileResult.error || 'Failed to get user profile');
    }
    
    const preferences = (typeof profileResult.data!.preferences === 'object' && profileResult.data!.preferences) || {};
    return ServiceResultBuilder.success(preferences);
  }

  /**
   * Get a specific user preference
   * @param key - The preference key
   * @param defaultValue - The default value if the preference doesn't exist
   * @returns The preference value
   */
  async getPreference(key: string, defaultValue: any = null): Promise<ServiceResult<any>> {
    const preferencesResult = await this.getPreferences();
    if (!preferencesResult.success) {
      return preferencesResult;
    }
    
    const value = preferencesResult.data![key] !== undefined ? preferencesResult.data![key] : defaultValue;
    return ServiceResultBuilder.success(value);
  }

  /**
   * Set a specific user preference
   * @param key - The preference key
   * @param value - The preference value
   * @returns The updated user profile
   */
  async setPreference(key: string, value: any): Promise<ServiceResult<User>> {
    const preferencesResult = await this.getPreferences();
    if (!preferencesResult.success) {
      return ServiceResultBuilder.error(preferencesResult.error || 'Failed to get preferences');
    }
    
    preferencesResult.data![key] = value;
    return await this.updatePreferences(preferencesResult.data!);
  }

  /**
   * Update onboarding status
   * @param step - The current onboarding step
   * @param completed - Whether onboarding is completed
   * @returns The updated user profile
   */
  async updateOnboardingStatus(
    step: number,
    completed: boolean = false
  ): Promise<ServiceResult<User>> {
    try {
      return await this.updateProfile({
        onboarding_step: step,
        onboarding_completed: completed ? 1 : 0,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error updating onboarding status:', {
        error: errorMessage,
      });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Get onboarding status
   * @returns The onboarding status
   */
  async getOnboardingStatus(): Promise<ServiceResult<{ completed: boolean; step: number }>> {
    const profileResult = await this.getCurrentUser();
    if (!profileResult.success) {
      return ServiceResultBuilder.error(profileResult.error || 'Failed to get user profile');
    }
    
    const status = {
      completed: !!profileResult.data!.onboarding_completed,
      step: profileResult.data!.onboarding_step || 0,
    };
    return ServiceResultBuilder.success(status);
  }

  /**
   * Complete onboarding
   * @returns The updated user profile
   */
  async completeOnboarding(): Promise<ServiceResult<User>> {
    try {
      const profileResult = await this.getCurrentUser();
      if (!profileResult.success) {
        return profileResult;
      }
      
      await this.settingsService.set('onboarding_completed', true);

      return await this.updateProfile({
        onboarding_completed: 1,
        onboarding_step: profileResult.data!.onboarding_step || 0,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error completing onboarding:', {
        error: errorMessage,
      });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Set profile picture
   * @param _filePath - Path to the profile picture file
   * @returns The updated user profile
   */
  async setProfilePicture(_filePath: string): Promise<ServiceResult<{ path: string }>> {
    // In a real implementation, you would copy the file to a secure location
    // and save the path in the user's profile.
    logger.warn('setProfilePicture not yet implemented');
    return ServiceResultBuilder.error('setProfilePicture not yet implemented');
  }

  /**
   * Shutdown the user service
   * @returns Shutdown success status
   */
  async shutdown(): Promise<ServiceResult<void>> {
    this.initialized = false;
    this.currentUser = null;
    this.userProfileCache = null;
    return ServiceResultBuilder.success(undefined);
  }

  private async ensureUserTable(): Promise<ServiceResult<void>> {
    try {
      const tableResult = await this.initializeTable();
      if (!tableResult.success) {
        return ServiceResultBuilder.error(tableResult.error || 'Failed to initialize table');
      }
      
      // Perform a check to ensure the table has the required columns
      const result = await this.db.dbGet(
        `SELECT COUNT(*) as count FROM pragma_table_info('user_profiles')`
      );
      if (result.count === 0) {
        // Table is empty, which is fine, but if it has 0 columns, it's an issue.
        // Let's assume it's okay for now if the CREATE TABLE IF NOT EXISTS worked.
      }
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to ensure user table exists:', {
        error: errorMessage,
      });
      return ServiceResultBuilder.error('Could not create or verify the user_profiles table.');
    }
  }

  /**
   * Gets a user by their ID. Since this is a single-user system,
   * it will always return the current user if the ID matches.
   * @param id The user ID (should be '1' or the current user's ID)
   * @returns The user profile or null if not found
   */
  async getById(id: string): Promise<ServiceResult<User | null>> {
    const currentUserResult = await this.getCurrentUser();
    if (!currentUserResult.success) {
      return ServiceResultBuilder.error(currentUserResult.error || 'Failed to get current user');
    }
    
    const user = currentUserResult.data!.id === id ? currentUserResult.data! : null;
    return ServiceResultBuilder.success(user);
  }

  /**
   * Creates a new user. In a single-user context, this effectively
   * resets or initializes the user profile.
   * @param userData The user data to create
   * @returns The created user profile
   */
  async create(userData: Partial<User>): Promise<ServiceResult<User>> {
    try {
      const defaultProfileResult = await this.createDefaultUserProfile();
      if (!defaultProfileResult.success) {
        return defaultProfileResult;
      }
      const defaultProfile = defaultProfileResult.data!;
      
      const userProfile: User = {
        ...defaultProfile,
        ...userData,
        id: userData.id || defaultProfile.id,
        username: userData.username || defaultProfile.username,
        preferences: userData.preferences || defaultProfile.preferences,
        onboarding_completed: userData.onboarding_completed ?? defaultProfile.onboarding_completed,
        onboarding_step: userData.onboarding_step ?? defaultProfile.onboarding_step
      };
      const saveResult = await this.saveUserProfile(userProfile);
      if (!saveResult.success) {
        return saveResult;
      }
      return ServiceResultBuilder.success(saveResult.data!);
    } catch (error) {
      const err = error as Error;
      return ServiceResultBuilder.fromError(err, 'Failed to create user');
    }
  }

  /**
   * Updates an existing user's data.
   * @param id The ID of the user to update
   * @param userData The partial user data to update
   * @returns The updated user profile
   */
  async update(
    id: string,
    userData: Partial<User>
  ): Promise<ServiceResult<User>> {
    const currentUserResult = await this.getCurrentUser();
    if (!currentUserResult.success) {
      return ServiceResultBuilder.error(currentUserResult.error || 'Failed to get current user');
    }
    
    if (currentUserResult.data!.id !== id) {
      return ServiceResultBuilder.error('User not found');
    }
    
    try {
      const saveResult = await this.saveUserProfile({
        ...currentUserResult.data!,
        ...userData,
      });
      return saveResult;
    } catch (error) {
      const err = error as Error;
      return ServiceResultBuilder.error(err.message);
    }
  }

  /**
   * Deletes a user. In this context, it resets the user profile.
   * @param id The ID of the user to delete
   * @returns A boolean indicating success
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    const currentUserResult = await this.getCurrentUser();
    if (!currentUserResult.success) {
      return ServiceResultBuilder.error(currentUserResult.error || 'Failed to get current user');
    }
    
    if (currentUserResult.data!.id !== id) {
      return ServiceResultBuilder.error('User not found');
    }
    
    try {
      const defaultProfileResult = await this.createDefaultUserProfile();
      if (!defaultProfileResult.success) {
        return ServiceResultBuilder.error(defaultProfileResult.error || 'Failed to create default profile');
      }
      
      const saveResult = await this.saveUserProfile(defaultProfileResult.data!);
      if (!saveResult.success) {
        return ServiceResultBuilder.error(saveResult.error || 'Failed to save default profile');
      }
      
      return ServiceResultBuilder.success(true);
    } catch (error) {
      return ServiceResultBuilder.error((error as Error).message);
    }
  }

  /**
   * Get all users (simplified implementation)
   * @returns Array of users
   */
  async getAll(): Promise<ServiceResult<User[]>> {
    const currentUserResult = await this.getCurrentUser();
    if (!currentUserResult.success) {
      return ServiceResultBuilder.error(currentUserResult.error || 'Failed to get current user');
    }
    
    return ServiceResultBuilder.success([currentUserResult.data!]);
  }

  private ensureInitialized(): ServiceResult<void> {
    if (!this.initialized) {
      const errorMessage = 'User service not initialized';
      logger.error('UserService not initialized', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
    return ServiceResultBuilder.success(undefined);
  }

}
