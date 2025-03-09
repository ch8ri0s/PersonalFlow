const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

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
  }

  /**
   * Initialize the user service
   */
  async initialize() {
    try {
      // Create user profile table if it doesn't exist
      await this.createUserProfileTable();
      
      // Load current user profile
      await this.loadUserProfile();
      
      this.initialized = true;
      console.log('User service initialized');
    } catch (error) {
      console.error('Failed to initialize user service:', error);
      throw error;
    }
  }

  /**
   * Create the user profile table
   */
  async createUserProfileTable() {
    try {
      const query = `
        CREATE TABLE IF NOT EXISTS user_profiles (
          id INTEGER PRIMARY KEY,
          email TEXT UNIQUE,
          name TEXT,
          profile_picture TEXT,
          preferences TEXT,
          onboarding_completed BOOLEAN DEFAULT 0,
          onboarding_step INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT current_timestamp,
          updated_at TIMESTAMP DEFAULT current_timestamp
        )
      `;
      
      await this.db.dbRun(query);
    } catch (error) {
      console.error('Error creating user profile table:', error);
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
          profile.preferences = JSON.parse(profile.preferences);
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
      console.error('Error loading user profile:', error);
      return await this.createDefaultUserProfile();
    }
  }

  /**
   * Create a default user profile
   */
  async createDefaultUserProfile() {
    try {
      const defaultProfile = {
        name: 'User',
        email: '',
        profile_picture: '',
        preferences: {},
        onboarding_completed: false,
        onboarding_step: 0
      };
      
      // Save to database
      const savedProfile = await this.saveUserProfile(defaultProfile);
      
      this.currentUser = savedProfile;
      return savedProfile;
    } catch (error) {
      console.error('Error creating default user profile:', error);
      
      // Create a basic profile without saving to database as a fallback
      const fallbackProfile = {
        id: 1,
        name: 'User',
        email: '',
        profile_picture: '',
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
      // Clone the profile to avoid modifying the original
      const profileToSave = { ...profile };
      
      // Convert preferences to JSON string if it's an object
      if (typeof profileToSave.preferences === 'object') {
        profileToSave.preferences = JSON.stringify(profileToSave.preferences);
      }
      
      // Check if profile exists in database
      let existingProfile = null;
      if (profileToSave.id) {
        const query = `SELECT id FROM user_profiles WHERE id = ${profileToSave.id}`;
        const result = await this.db.dbAll(query);
        existingProfile = result && result.length > 0 ? result[0] : null;
      } else {
        const query = `SELECT id FROM user_profiles LIMIT 1`;
        const result = await this.db.dbAll(query);
        existingProfile = result && result.length > 0 ? result[0] : null;
      }
      
      // Update or insert profile
      if (existingProfile) {
        const id = existingProfile.id;
        const name = profileToSave.name || '';
        const email = profileToSave.email || '';
        const profile_picture = profileToSave.profile_picture || '';
        const preferences = profileToSave.preferences || '{}';
        const onboarding_completed = profileToSave.onboarding_completed ? 1 : 0;
        const onboarding_step = profileToSave.onboarding_step || 0;
        
        const updateQuery = `
          UPDATE user_profiles 
          SET 
            name = '${name.replace(/'/g, "''")}',
            email = '${email.replace(/'/g, "''")}',
            profile_picture = '${profile_picture.replace(/'/g, "''")}',
            preferences = '${preferences.replace(/'/g, "''")}',
            onboarding_completed = ${onboarding_completed},
            onboarding_step = ${onboarding_step},
            updated_at = current_timestamp
          WHERE id = ${id}
        `;
        
        await this.db.dbRun(updateQuery);
        
        profileToSave.id = id;
      } else {
        // Get the next ID - use a different approach since dbGet has issues
        let nextId = 1;
        try {
          const idsQuery = `SELECT id FROM user_profiles ORDER BY id DESC LIMIT 1`;
          const idsResult = await this.db.dbAll(idsQuery);
          if (idsResult && idsResult.length > 0 && idsResult[0].id) {
            nextId = idsResult[0].id + 1;
          }
        } catch (error) {
          console.warn('Error getting next ID, using default:', error);
          // Use default ID of 1
        }
        
        const name = profileToSave.name || '';
        const email = profileToSave.email || '';
        const profile_picture = profileToSave.profile_picture || '';
        const preferences = profileToSave.preferences || '{}';
        const onboarding_completed = profileToSave.onboarding_completed ? 1 : 0;
        const onboarding_step = profileToSave.onboarding_step || 0;
        
        // Include the ID in the insert
        const insertQuery = `
          INSERT INTO user_profiles (
            id,
            name, 
            email, 
            profile_picture, 
            preferences, 
            onboarding_completed, 
            onboarding_step
          ) 
          VALUES (
            ${nextId},
            '${name.replace(/'/g, "''")}',
            '${email.replace(/'/g, "''")}',
            '${profile_picture.replace(/'/g, "''")}',
            '${preferences.replace(/'/g, "''")}',
            ${onboarding_completed},
            ${onboarding_step}
          )
        `;
        
        await this.db.dbRun(insertQuery);
        
        profileToSave.id = nextId;
      }
      
      // Also save to file for backward compatibility
      if (typeof profileToSave.preferences === 'string') {
        profileToSave.preferences = JSON.parse(profileToSave.preferences);
      }
      
      fs.writeFileSync(this.userProfilePath, JSON.stringify(profileToSave, null, 2), 'utf8');
      
      // Update current user
      this.currentUser = profileToSave;
      
      return profileToSave;
    } catch (error) {
      console.error('Error saving user profile:', error);
      throw error;
    }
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
      
      if (!this.currentUser) {
        await this.loadUserProfile();
      }
      
      return this.currentUser;
    } catch (error) {
      console.error('Error getting current user:', error);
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
      console.error('Error updating user profile:', error);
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
      console.error(`Error updating preference ${key}:`, error);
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
      console.error(`Error getting preference ${key}:`, error);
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
      console.error('Error updating onboarding status:', error);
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
      console.error('Error getting onboarding status:', error);
      return { step: 0, completed: false };
    }
  }

  /**
   * Set profile picture
   * @param {string} filePath - Path to the profile picture file
   * @returns {Object} The updated user profile
   */
  async setProfilePicture(filePath) {
    try {
      if (!this.initialized) {
        throw new Error('User service not initialized');
      }
      
      if (!filePath || !fs.existsSync(filePath)) {
        throw new Error('Invalid profile picture path');
      }
      
      // Copy the file to app data directory
      const fileName = `profile_${Date.now()}_${path.basename(filePath)}`;
      const targetPath = path.join(app.getPath('userData'), 'profile_pictures', fileName);
      
      // Ensure directory exists
      const targetDir = path.dirname(targetPath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      
      // Copy file
      fs.copyFileSync(filePath, targetPath);
      
      // Update profile
      return await this.updateUserProfile({
        profile_picture: targetPath
      });
    } catch (error) {
      console.error('Error setting profile picture:', error);
      throw error;
    }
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
      console.error('Error generating anonymous user ID:', error);
      
      // Fallback to a random ID
      const fallbackId = crypto.randomBytes(8).toString('hex');
      return fallbackId;
    }
  }
}

module.exports = UserService; 