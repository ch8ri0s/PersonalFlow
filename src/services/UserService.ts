import { app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import {
  serializeForStorage,
  deserializeFromStorage,
} from '../utils/dbHelpers';
import { logger } from '../utils/logger';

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

interface UserProfile {
  id?: string;
  name?: string;
  username?: string;
  email?: string;
  preferences: Record<string, any> | string | null;
  onboarding_completed: number | boolean;
  onboarding_step?: number;
  created_at?: string;
  updated_at?: string;
}

/**
 * Service for user profile management and onboarding
 */
export default class UserService {
  private db: DatabaseService;
  private settingsService: SettingsService;
  private userProfilePath: string;
  private currentUser: UserProfile | null;
  private initialized: boolean;
  private shouldWriteToFile: boolean;
  private userProfileCache: UserProfile | null;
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
      logger.error('Failed to initialize user service:', { message: err.message });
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
      logger.error('Error creating user_profiles table:', error);
      throw error;
    }
  }

  /**
   * Load the current user profile
   */
  async loadUserProfile(): Promise<UserProfile> {
    try {
      // First try to load from database
      const query = `SELECT * FROM user_profiles LIMIT 1`;
      const profiles = await this.db.dbAll(query);

      if (profiles && profiles.length > 0) {
        const profile = profiles[0];

        // Parse JSON preferences
        if (profile.preferences) {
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
      logger.error('Error loading user profile:', error);
      return await this.createDefaultUserProfile();
    }
  }

  /**
   * Create a default user profile
   */
  async createDefaultUserProfile(): Promise<UserProfile> {
    try {
      const defaultProfile: UserProfile = {
        id: '',
        username: '',
        name: '',
        email: '',
        preferences: {},
        onboarding_completed: 0,
        onboarding_step: 0,
      };

      return await this.saveUserProfile(defaultProfile);
    } catch (error) {
      logger.error('Error creating default user profile:', { error });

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
  async saveUserProfile(profile: UserProfile): Promise<UserProfile> {
    try {
      if (!profile) {
        throw new Error('Profile cannot be null');
      }

      const profileToSave = { ...profile };

      // Convert preferences to JSON string if it's an object
      if (
        profileToSave.preferences &&
        typeof profileToSave.preferences === 'object'
      ) {
        profileToSave.preferences = serializeForStorage(
          profileToSave.preferences
        );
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
          profileToSave.preferences || '{}',
          profileToSave.onboarding_completed,
          profileToSave.onboarding_step || 0,
          now,
          profileToSave.id,
        ];

        await this.db.dbRun(updateQuery, params);
      } else {
        // Create new profile
        profileToSave.id = crypto.randomUUID();
        profileToSave.created_at = now;

        // Insert new profile
        const insertQuery = `
          INSERT INTO user_profiles (
            id,
            username,
            name, 
            email, 
            preferences, 
            onboarding_completed, 
            onboarding_step,
            created_at,
            updated_at
          ) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const params = [
          profileToSave.id,
          profileToSave.username || '',
          profileToSave.name || '',
          profileToSave.email || '',
          profileToSave.preferences || '{}',
          profileToSave.onboarding_completed,
          profileToSave.onboarding_step || 0,
          now,
          now,
        ];

        await this.db.dbRun(insertQuery, params);
      }

      // Only save to file for backward compatibility if enabled
      if (this.shouldWriteToFile) {
        // Parse preferences back to object if it's a string
        const fileProfile = { ...profileToSave };
        if (typeof fileProfile.preferences === 'string') {
          fileProfile.preferences =
            deserializeFromStorage(fileProfile.preferences) || {};
        }

        fs.writeFileSync(
          this.userProfilePath,
          JSON.stringify(fileProfile, null, 2),
          'utf8'
        );
      }

      // Parse preferences back to object for in-memory use if it's a string
      const processedProfile = { ...profileToSave };
      if (typeof processedProfile.preferences === 'string') {
        processedProfile.preferences =
          deserializeFromStorage(processedProfile.preferences) || {};
      } else if (processedProfile.preferences === null) {
        processedProfile.preferences = {};
      }

      // Update current user and cache
      this.currentUser = processedProfile;
      this.updateUserCache(processedProfile);

      return processedProfile;
    } catch (error) {
      logger.error('Error saving user profile:', { error });
      throw error;
    }
  }

  /**
   * Update the user cache
   * @param profile - The user profile to cache
   */
  private updateUserCache(profile: UserProfile): void {
    this.userProfileCache = { ...profile };
    this.userProfileCacheExpiry = Date.now() + this.cacheTTL;
  }

  /**
   * Get the current user profile
   * @returns The current user profile
   */
  async getCurrentUser(): Promise<UserProfile> {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }

      // Return from cache if valid
      if (
        this.userProfileCache &&
        this.userProfileCacheExpiry &&
        Date.now() < this.userProfileCacheExpiry
      ) {
        return this.userProfileCache;
      }

      if (!this.currentUser) {
        await this.loadUserProfile();
      }

      // Update cache with current data
      if (this.currentUser) {
        this.updateUserCache(this.currentUser);
      }

      // We've done our best to ensure currentUser isn't null by this point
      return this.currentUser as UserProfile;
    } catch (error) {
      logger.error('Error getting current user:', { error });
      throw error;
    }
  }

  /**
   * Update the user profile
   * @param data - The user profile data to update
   * @returns The updated user profile
   */
  async updateUserProfile(data: Partial<UserProfile>): Promise<UserProfile> {
    try {
      const currentProfile = await this.getCurrentUser();
      const updatedProfile = { ...currentProfile, ...data };

      return await this.saveUserProfile(updatedProfile);
    } catch (error) {
      logger.error('Error updating user profile:', { error });
      throw error;
    }
  }

  /**
   * Update user preferences
   * @param preferences - The preferences to update
   * @returns The updated user profile
   */
  async updatePreferences(
    preferences: Record<string, any>
  ): Promise<UserProfile> {
    try {
      const currentProfile = await this.getCurrentUser();
      const currentPrefs =
        typeof currentProfile.preferences === 'string'
          ? JSON.parse(currentProfile.preferences as string)
          : currentProfile.preferences || {};

      const updatedPreferences = { ...currentPrefs, ...preferences };

      return await this.updateUserProfile({ preferences: updatedPreferences });
    } catch (error) {
      logger.error('Error updating user preferences:', { error });
      throw error;
    }
  }

  /**
   * Get user preferences
   * @returns The user preferences
   */
  async getPreferences(): Promise<Record<string, any>> {
    const currentProfile = await this.getCurrentUser();
    if (typeof currentProfile.preferences === 'string') {
      try {
        return JSON.parse(currentProfile.preferences);
      } catch (e) {
        return {};
      }
    }
    return (currentProfile.preferences as Record<string, any>) || {};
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
  async setPreference(key: string, value: any): Promise<UserProfile> {
    try {
      const currentPreferences = await this.getPreferences();
      currentPreferences[key] = value;

      return await this.updatePreferences(currentPreferences);
    } catch (error) {
      logger.error('Error setting user preference:', { error });
      throw error;
    }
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
  ): Promise<UserProfile> {
    try {
      return await this.updateUserProfile({
        onboarding_step: step,
        onboarding_completed: completed ? 1 : 0,
      });
    } catch (error) {
      logger.error('Error updating onboarding status:', { error });
      throw error;
    }
  }

  /**
   * Get onboarding status
   * @returns The onboarding status
   */
  async getOnboardingStatus(): Promise<{ completed: boolean; step: number }> {
    try {
      const profile = await this.getCurrentUser();
      const completed =
        typeof profile.onboarding_completed === 'number'
          ? profile.onboarding_completed === 1
          : Boolean(profile.onboarding_completed);

      return {
        completed,
        step: profile.onboarding_step || 0,
      };
    } catch (error) {
      logger.error('Error getting onboarding status:', { error });
      return { completed: false, step: 0 };
    }
  }

  /**
   * Complete onboarding
   * @returns The updated user profile
   */
  async completeOnboarding(): Promise<UserProfile> {
    try {
      const profile = await this.getCurrentUser();

      // Also update settings
      await this.settingsService.set('onboarding_completed', true);

      return await this.updateUserProfile({
        onboarding_completed: 1,
        onboarding_step: profile.onboarding_step || 0,
      });
    } catch (error) {
      logger.error('Error completing onboarding:', { error });
      throw error;
    }
  }

  /**
   * Set profile picture
   * @param _filePath - Path to the profile picture file
   * @returns The updated user profile
   */
  async setProfilePicture(_filePath: string): Promise<UserProfile> {
    logger.warn(
      'setProfilePicture method is disabled - profile_picture field removed from schema'
    );
    return this.getCurrentUser();
  }

  /**
   * Shutdown the user service
   * @returns Shutdown success status
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('User service shut down');
  }

  private async ensureUserTable(): Promise<void> {
    const sql = `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      first_name TEXT,
      last_name TEXT,
      profile_picture TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`;

    await this.db.dbExec(sql);

    const onboardingSql = `CREATE TABLE IF NOT EXISTS onboarding (
      user_id TEXT PRIMARY KEY,
      step INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`;

    await this.db.dbExec(onboardingSql);
  }
}
