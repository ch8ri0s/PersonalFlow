const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { serializeForStorage, deserializeFromStorage } = require('../utils/dbHelpers');
const logger = require('../utils/logger');

/**
 * Service for user profile management and onboarding
 */
class UserService {
  /**
   * Initialize the user service
   * @param {Object} databaseService - The database service instance
   * @param {Object} settingsService - The settings service instance
   */
  constructor(databaseService, settingsService) {
    this.db = databaseService;
    this.settingsService = settingsService;
    this.userProfilePath = path.join(app.getPath('userData'), 'user_profile.json');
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
  async initialize() {
    try {
      // Create user profile table if it doesn't exist
      await this.createUserProfileTable();
      
      // Check settings for backward compatibility mode
      try {
        const settings = await this.settingsService.getSettings();
        this.shouldWriteToFile = settings.enableLegacyFileStorage === true;
        
        // Set cache TTL from settings if available
        if (settings.userProfileCacheTTL && typeof settings.userProfileCacheTTL === 'number') {
          this.cacheTTL = settings.userProfileCacheTTL;
        }
      } catch (error) {
        logger.error('Error loading settings for UserService:', { error });
        // Keep default values for shouldWriteToFile and cacheTTL
      }
      
      // Load current user profile
      await this.loadUserProfile();
      
      this.initialized = true;
      logger.info('User service initialized');
    } catch (error) {
      logger.error('Failed to initialize user service:', { error });
      throw error;
    }
  }

  /**
   * Create the user profile table
   */
  async createUserProfileTable() {
    try {
      logger.info('Creating user_profiles table if not exists');
      
      // Drop the table if it exists to recreate with new schema
      const dropQuery = `DROP TABLE IF EXISTS user_profiles`;
      await this.db.dbRun(dropQuery);
      logger.info('Dropped existing user_profiles table');
      
      const query = `
        CREATE TABLE IF NOT EXISTS user_profiles (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          email TEXT,
          name TEXT,
          preferences TEXT,
          onboarding_completed INTEGER DEFAULT 0,
          onboarding_step INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `;
      
      await this.db.dbRun(query);
      logger.info('user_profiles table created or verified');
    } catch (error) {
      logger.error('Error creating user profile table:', { error });
      throw error;
    }
  }

  /**
   * Load the current user profile
   */
  async loadUserProfile() {
    try {
      // First try to load from database
      const query = `SELECT * FROM user_profiles LIMIT 1`;
      const profiles = await this.db.dbAll(query);
      
      if (profiles && profiles.length > 0) {
        const profile = profiles[0];
        
        // Parse JSON preferences
        if (profile.preferences) {
          profile.preferences = deserializeFromStorage(profile.preferences);
        } else {
          profile.preferences = {};
        }
        
        this.currentUser = profile;
        return profile;
      }
      
      // If not in database, try to load from file (for backward compatibility)
      if (fs.existsSync(this.userProfilePath)) {
        const userData = JSON.parse(fs.readFileSync(this.userProfilePath, 'utf8'));
        
        // Save to database for future use
        await this.saveUserProfile(userData);
        
        this.currentUser = userData;
        return userData;
      }
      
      // If no user profile exists, create a default one
      return await this.createDefaultUserProfile();
    } catch (error) {
      logger.error('Error loading user profile:', { error });
      return await this.createDefaultUserProfile();
    }
  }

  /**
   * Create a default user profile
   */
  async createDefaultUserProfile() {
    try {
      const defaultProfile = {
        username: 'user',
        name: 'User',
        email: '',
        preferences: {},
        onboarding_completed: false,
        onboarding_step: 0
      };
      
      // Save to database
      const savedProfile = await this.saveUserProfile(defaultProfile);
      
      this.currentUser = savedProfile;
      return savedProfile;
    } catch (error) {
      logger.error('Error creating default user profile:', { error });
      
      // Create a basic profile without saving to database as a fallback
      const fallbackProfile = {
        id: 1,
        username: 'user',
        name: 'User',
        email: '',
        preferences: {},
        onboarding_completed: false,
        onboarding_step: 0
      };
      
      this.currentUser = fallbackProfile;
      return fallbackProfile;
    }
  }

  /**
   * Save the user profile
   * @param {Object} profile - The user profile to save
   */
  async saveUserProfile(profile) {
    try {
      if (!profile) {
        throw new Error('Profile cannot be null');
      }
      
      const profileToSave = { ...profile };
      
      // Convert preferences to JSON string if it's an object
      if (profileToSave.preferences && typeof profileToSave.preferences === 'object') {
        profileToSave.preferences = serializeForStorage(profileToSave.preferences);
      }
      
      // Convert onboarding_completed to integer
      if (typeof profileToSave.onboarding_completed === 'boolean') {
        profileToSave.onboarding_completed = profileToSave.onboarding_completed ? 1 : 0;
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
          profileToSave.id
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
          now
        ];
        
        await this.db.dbRun(insertQuery, params);
      }
      
      // Only save to file for backward compatibility if enabled
      if (this.shouldWriteToFile) {
        // Parse preferences back to object if it's a string
        const fileProfile = { ...profileToSave };
        if (typeof fileProfile.preferences === 'string') {
          fileProfile.preferences = deserializeFromStorage(fileProfile.preferences);
        }
        
        fs.writeFileSync(this.userProfilePath, JSON.stringify(fileProfile, null, 2), 'utf8');
      }
      
      // Parse preferences back to object for in-memory use if it's a string
      if (typeof profileToSave.preferences === 'string') {
        profileToSave.preferences = deserializeFromStorage(profileToSave.preferences);
      }
      
      // Update current user and cache
      this.currentUser = profileToSave;
      this.updateUserCache(profileToSave);
      
      return profileToSave;
    } catch (error) {
      logger.error('Error saving user profile:', { error });
      throw error;
    }
  }

  /**
   * Update the user cache
   * @private
   * @param {Object} profile - User profile to cache
   */
  updateUserCache(profile) {
    this.userProfileCache = profile;
    this.userProfileCacheExpiry = Date.now() + this.cacheTTL;
  }

  /**
   * Get the current user profile
   * @returns {Object} The current user profile
   */
  async getCurrentUser() {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      // Return from cache if valid
      if (this.userProfileCache && Date.now() < this.userProfileCacheExpiry) {
        return this.userProfileCache;
      }
      
      if (!this.currentUser) {
        await this.loadUserProfile();
      }
      
      // Update cache with current data
      this.updateUserCache(this.currentUser);
      
      return this.currentUser;
    } catch (error) {
      logger.error('Error getting current user:', { error });
      throw error;
    }
  }

  /**
   * Update the user profile
   * @param {Object} profileData - The profile data to update
   * @returns {Object} The updated user profile
   */
  async updateUserProfile(profileData) {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      // Get current profile
      const currentProfile = await this.getCurrentUser();
      
      // Merge with new data
      const updatedProfile = {
        ...currentProfile,
        ...profileData,
        // Keep existing preferences but update with new ones
        preferences: {
          ...(currentProfile.preferences || {}),
          ...(profileData.preferences || {})
        }
      };
      
      // Save updated profile
      return await this.saveUserProfile(updatedProfile);
    } catch (error) {
      logger.error('Error updating user profile:', { error });
      throw error;
    }
  }

  /**
   * Update a specific preference
   * @param {string} key - The preference key
   * @param {any} value - The preference value
   * @returns {Object} The updated user profile
   */
  async updatePreference(key, value) {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      // Get current profile
      const currentProfile = await this.getCurrentUser();
      
      // Update preference
      const preferences = {
        ...(currentProfile.preferences || {}),
        [key]: value
      };
      
      // Save updated profile
      return await this.updateUserProfile({ preferences });
    } catch (error) {
      logger.error(`Error updating preference ${key}:`, { error });
      throw error;
    }
  }

  /**
   * Get a specific preference value
   * @param {string} key - The preference key
   * @param {any} defaultValue - The default value if preference doesn't exist
   * @returns {any} The preference value
   */
  async getPreference(key, defaultValue = null) {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      // Get current profile
      const currentProfile = await this.getCurrentUser();
      
      // Return preference value or default
      return currentProfile.preferences && 
        currentProfile.preferences.hasOwnProperty(key) ? 
        currentProfile.preferences[key] : defaultValue;
    } catch (error) {
      logger.error(`Error getting preference ${key}:`, { error });
      return defaultValue;
    }
  }

  /**
   * Update onboarding status
   * @param {number} step - The current onboarding step
   * @param {boolean} completed - Whether onboarding is completed
   * @returns {Object} The updated user profile
   */
  async updateOnboardingStatus(step, completed = false) {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      return await this.updateUserProfile({
        onboarding_step: step,
        onboarding_completed: completed
      });
    } catch (error) {
      logger.error('Error updating onboarding status:', { error });
      throw error;
    }
  }

  /**
   * Get onboarding status
   * @returns {Object} The onboarding status
   */
  async getOnboardingStatus() {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      const currentProfile = await this.getCurrentUser();
      
      return {
        step: currentProfile.onboarding_step || 0,
        completed: currentProfile.onboarding_completed || false
      };
    } catch (error) {
      logger.error('Error getting onboarding status:', { error });
      return { step: 0, completed: false };
    }
  }

  /**
   * Set profile picture
   * @param {string} filePath - Path to the profile picture file
   * @returns {Object} The updated user profile
   */
  async setProfilePicture(filePath) {
    logger.warn('setProfilePicture method is disabled - profile_picture field removed from schema');
    return this.getCurrentUser();
  }

  /**
   * Generate a user identifier for analytics
   * This creates a consistent but anonymous ID based on machine info
   * @returns {string} A unique user identifier
   */
  async getAnonymousUserId() {
    try {
      const settings = await this.settingsService.getSettings();
      
      // Check if we already have an ID stored
      if (settings.anonymousUserId) {
        return settings.anonymousUserId;
      }
      
      // Generate a new anonymous ID based on hardware info and app install path
      const appPath = app.getAppPath();
      const appPathHash = crypto.createHash('sha256').update(appPath).digest('hex');
      
      // Take only a portion of the hash to maintain anonymity
      const userId = appPathHash.substring(0, 16);
      
      // Store the ID for future use
      await this.settingsService.setSetting('anonymousUserId', userId);
      
      return userId;
    } catch (error) {
      logger.error('Error generating anonymous user ID:', { error });
      
      // Fallback to a random ID
      const fallbackId = crypto.randomBytes(8).toString('hex');
      return fallbackId;
    }
  }
}

module.exports = UserService; 