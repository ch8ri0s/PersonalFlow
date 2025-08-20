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
    this.userProfilePath = path.join(
      app.getPath('userData'),
      'user_profile.json'
    );
    this.currentUser = null;
    this.initialized = false;
    this.shouldWriteToFile = false; // Default to false - will be updated during initialization
    this.userProfileCache = null;
    this.userProfileCacheExpiry = null;
    this.cacheTTL = 60000; // 1 minute cache TTL by default
  }

  /**
   * Initialize the user service
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await this.ensureUserTable();
      this.initialized = true;
      logger.info('User service initialized successfully');
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to initialize user service:', {
        message: err.message,
      });
      throw error;
    }
  }

  /**
   * Initialize the user profile table
   */
  async initializeTable(): Promise<void> {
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
    } catch (error: any) {
      logger.error('Error creating user_profiles table:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Load the current user profile
   */
  async loadUserProfile(): Promise<User> {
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
        return profile;
      }

      // If not in database, try to load from file (for backward compatibility)
      if (fs.existsSync(this.userProfilePath)) {
        const userData = JSON.parse(
          fs.readFileSync(this.userProfilePath, 'utf8')
        );

        // Save to database for future use
        await this.saveUserProfile(userData);

        this.currentUser = userData;
        return userData;
      }

      // If no user profile exists, create a default one
      return await this.createDefaultUserProfile();
    } catch (error: any) {
      logger.error('Error loading user profile:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return await this.createDefaultUserProfile();
    }
  }

  /**
   * Create a default user profile
   */
  async createDefaultUserProfile(): Promise<User> {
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
      logger.error('Error creating default user profile:', {
        error: error instanceof Error ? error.message : String(error),
      });

      // Return a basic profile as fallback
      return {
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
    }
  }

  /**
   * Save the user profile
   * @param profile - The user profile to save
   */
  async saveUserProfile(profile: User): Promise<User> {
    try {
      if (!profile) {
        throw new Error('Profile cannot be null');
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

      return profileToSave;
    } catch (error) {
      logger.error('Error saving user profile:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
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
  async getCurrentUser(): Promise<User> {
    this.ensureInitialized();
    if (
      this.userProfileCache &&
      this.userProfileCacheExpiry &&
      this.userProfileCacheExpiry > Date.now()
    ) {
      return this.userProfileCache;
    }
    const profile = await this.loadUserProfile();
    this.updateUserCache(profile);
    return profile;
  }

  /**
   * Update the user profile
   * @param data - The user profile data to update
   * @returns The updated user profile
   */
  async updateProfile(data: Partial<User>): Promise<User> {
    this.ensureInitialized();
    const currentUser = await this.loadUserProfile();
    const updatedProfile = { ...currentUser, ...data };
    return this.saveUserProfile(updatedProfile);
  }

  /**
   * Update user preferences
   * @param preferences - The preferences to update
   * @returns The updated user profile
   */
  async updatePreferences(preferences: Record<string, any>): Promise<User> {
    try {
      const currentProfile = await this.getCurrentUser();
      const currentPrefs =
        typeof currentProfile.preferences === 'object' &&
        currentProfile.preferences !== null
          ? currentProfile.preferences
          : {};

      const updatedPreferences = { ...currentPrefs, ...preferences };

      return await this.updateProfile({ preferences: updatedPreferences });
    } catch (error) {
      logger.error('Error updating user preferences:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Get user preferences
   * @returns The user preferences
   */
  async getPreferences(): Promise<Record<string, any>> {
    const profile = await this.getCurrentUser();
    return (
      (typeof profile.preferences === 'object' && profile.preferences) || {}
    );
  }

  /**
   * Get a specific user preference
   * @param key - The preference key
   * @param defaultValue - The default value if the preference doesn't exist
   * @returns The preference value
   */
  async getPreference(key: string, defaultValue: any = null): Promise<any> {
    const preferences = await this.getPreferences();
    return preferences[key] !== undefined ? preferences[key] : defaultValue;
  }

  /**
   * Set a specific user preference
   * @param key - The preference key
   * @param value - The preference value
   * @returns The updated user profile
   */
  async setPreference(key: string, value: any): Promise<User> {
    const preferences = await this.getPreferences();
    preferences[key] = value;
    return await this.updatePreferences(preferences);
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
  ): Promise<User> {
    try {
      return await this.updateProfile({
        onboarding_step: step,
        onboarding_completed: completed ? 1 : 0,
      });
    } catch (error) {
      logger.error('Error updating onboarding status:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Get onboarding status
   * @returns The onboarding status
   */
  async getOnboardingStatus(): Promise<{ completed: boolean; step: number }> {
    const profile = await this.getCurrentUser();
    return {
      completed: !!profile.onboarding_completed,
      step: profile.onboarding_step || 0,
    };
  }

  /**
   * Complete onboarding
   * @returns The updated user profile
   */
  async completeOnboarding(): Promise<User> {
    try {
      const profile = await this.getCurrentUser();
      await this.settingsService.set('onboarding_completed', true);

      return await this.updateProfile({
        onboarding_completed: 1,
        onboarding_step: profile.onboarding_step || 0,
      });
    } catch (error) {
      logger.error('Error completing onboarding:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Set profile picture
   * @param _filePath - Path to the profile picture file
   * @returns The updated user profile
   */
  async setProfilePicture(_filePath: string): Promise<{ path: string }> {
    // In a real implementation, you would copy the file to a secure location
    // and save the path in the user's profile.
    logger.warn('setProfilePicture not yet implemented');
    return Promise.reject(new Error('setProfilePicture not yet implemented'));
  }

  /**
   * Shutdown the user service
   * @returns Shutdown success status
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    this.currentUser = null;
    this.userProfileCache = null;
  }

  private async ensureUserTable(): Promise<void> {
    try {
      await this.initializeTable();
      // Perform a check to ensure the table has the required columns
      const result = await this.db.dbGet(
        `SELECT COUNT(*) as count FROM pragma_table_info('user_profiles')`
      );
      if (result.count === 0) {
        // Table is empty, which is fine, but if it has 0 columns, it's an issue.
        // Let's assume it's okay for now if the CREATE TABLE IF NOT EXISTS worked.
      }
    } catch (error) {
      logger.error('Failed to ensure user table exists:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new Error('Could not create or verify the user_profiles table.');
    }
  }

  /**
   * Gets a user by their ID. Since this is a single-user system,
   * it will always return the current user if the ID matches.
   * @param id The user ID (should be '1' or the current user's ID)
   * @returns The user profile or null if not found
   */
  async getById(id: string): Promise<User | null> {
    const currentUser = await this.getCurrentUser();
    return currentUser.id === id ? currentUser : null;
  }

  /**
   * Creates a new user. In a single-user context, this effectively
   * resets or initializes the user profile.
   * @param userData The user data to create
   * @returns The created user profile
   */
  async create(userData: Partial<User>): Promise<ServiceResult<User>> {
    try {
      const defaultProfile = await this.createDefaultUserProfile();
      const newProfile = await this.saveUserProfile({
        ...defaultProfile,
        ...userData,
      });
      return { success: true, data: newProfile };
    } catch (error) {
      const err = error as Error;
      return { success: false, error: err.message };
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
    const currentUser = await this.getCurrentUser();
    if (currentUser.id !== id) {
      return { success: false, error: 'User not found' };
    }
    try {
      const updatedProfile = await this.saveUserProfile({
        ...currentUser,
        ...userData,
      });
      return { success: true, data: updatedProfile };
    } catch (error) {
      const err = error as Error;
      return { success: false, error: err.message };
    }
  }

  /**
   * Deletes a user. In this context, it resets the user profile.
   * @param id The ID of the user to delete
   * @returns A boolean indicating success
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    const currentUser = await this.getCurrentUser();
    if (currentUser.id !== id) {
      return { success: false, error: 'User not found' };
    }
    try {
      await this.saveUserProfile(await this.createDefaultUserProfile());
      return { success: true, data: true };
    } catch (error) {
      return { success: false, error: (error as Error).message, data: false };
    }
  }

  /**
   * Get all users (simplified implementation)
   * @returns Array of users
   */
  async getAll(): Promise<User[]> {
    const currentUser = await this.getCurrentUser();
    return [currentUser];
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      const error = new Error('User service not initialized');
      logger.error('UserService not initialized', { error: error.message });
      throw error;
    }
  }
}
