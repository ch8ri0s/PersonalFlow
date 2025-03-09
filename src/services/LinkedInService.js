const fetch = require('node-fetch');
const { app } = require('electron');
const path = require('path');
const fs = require('fs');

/**
 * Service for enriching contact data using LinkedIn information
 * This service handles profile data retrieval, parsing, and extraction
 */
class LinkedInService {
  /**
   * Initialize the LinkedIn service
   * @param {Object} settingsService - The settings service instance
   * @param {Object} contactService - The contact service instance
   */
  constructor(settingsService, contactService) {
    this.settingsService = settingsService;
    this.contactService = contactService;
    this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
    this.apiKey = null;
    this.initialized = false;
  }

  /**
   * Initialize the LinkedIn service
   */
  async initialize() {
    try {
      // Create cache directory if it doesn't exist
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }

      // Load API key from settings
      const settings = await this.settingsService.getSettings();
      this.apiKey = settings.linkedinApiKey;
      
      this.initialized = true;
      console.log('LinkedIn service initialized');
    } catch (error) {
      console.error('Failed to initialize LinkedIn service:', error);
      throw error;
    }
  }

  /**
   * Enrich a contact with LinkedIn data
   * @param {number} contactId - The ID of the contact to enrich
   * @param {string} linkedInUrl - The LinkedIn profile URL
   * @returns {Object} The enriched contact data
   */
  async enrichContact(contactId, linkedInUrl) {
    try {
      if (!this.initialized) {
        throw new Error('LinkedIn service not initialized');
      }

      if (!contactId) {
        throw new Error('Contact ID is required');
      }

      if (!linkedInUrl) {
        throw new Error('LinkedIn URL is required');
      }

      // Get the contact from the database
      const contact = await this.contactService.getContactById(contactId);
      if (!contact) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }

      // Check if we have a cached profile
      const profileData = await this.getProfileData(linkedInUrl);
      
      // Enrich the contact with LinkedIn data
      const enrichedContact = this.mapLinkedInDataToContact(contact, profileData);
      
      // Save the enriched contact
      const result = await this.contactService.saveContact(enrichedContact);
      
      return result;
    } catch (error) {
      console.error(`Error enriching contact ${contactId} from LinkedIn:`, error);
      throw error;
    }
  }

  /**
   * Get profile data from LinkedIn URL
   * First checks local cache, then tries to fetch from API
   * @param {string} linkedInUrl - The LinkedIn profile URL
   * @returns {Object} The profile data
   */
  async getProfileData(linkedInUrl) {
    try {
      // Generate a cache key from the LinkedIn URL
      const cacheKey = this.getCacheKeyFromUrl(linkedInUrl);
      const cachePath = path.join(this.cacheDir, `${cacheKey}.json`);

      // Check if we have a cached version and it's recent (less than 30 days old)
      if (fs.existsSync(cachePath)) {
        const stats = fs.statSync(cachePath);
        const cacheAge = Date.now() - stats.mtimeMs;
        const maxAge = 30 * 24 * 60 * 60 * 1000; // 30 days in milliseconds
        
        if (cacheAge < maxAge) {
          const cachedData = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
          return cachedData;
        }
      }

      // Cache doesn't exist or is too old, fetch from API
      const profileData = await this.fetchProfileFromApi(linkedInUrl);
      
      // Save to cache
      fs.writeFileSync(cachePath, JSON.stringify(profileData), 'utf8');
      
      return profileData;
    } catch (error) {
      console.error(`Error getting LinkedIn profile data for ${linkedInUrl}:`, error);
      
      // Return dummy data in development mode or when API key is missing
      if (!this.apiKey || process.argv.includes('--dev')) {
        console.log('Using mock LinkedIn data for development');
        return this.getMockProfileData(linkedInUrl);
      }
      
      throw error;
    }
  }

  /**
   * Fetch profile data from LinkedIn API
   * @param {string} linkedInUrl - The LinkedIn profile URL
   * @returns {Object} The profile data
   */
  async fetchProfileFromApi(linkedInUrl) {
    if (!this.apiKey) {
      throw new Error('LinkedIn API key not configured');
    }

    try {
      // Extract LinkedIn username from URL
      const username = this.extractUsernameFromUrl(linkedInUrl);
      
      // Make API request
      const response = await fetch(`https://api.linkedin.com/v2/people/${username}`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`LinkedIn API returned ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching from LinkedIn API:', error);
      throw error;
    }
  }

  /**
   * Map LinkedIn profile data to contact fields
   * @param {Object} contact - The original contact data
   * @param {Object} profileData - The LinkedIn profile data
   * @returns {Object} The enriched contact
   */
  mapLinkedInDataToContact(contact, profileData) {
    // Create a new object to avoid modifying the original
    const enrichedContact = { ...contact };
    
    // Map LinkedIn data to contact fields
    if (profileData.firstName && !enrichedContact.firstName) {
      enrichedContact.firstName = profileData.firstName;
    }
    
    if (profileData.lastName && !enrichedContact.lastName) {
      enrichedContact.lastName = profileData.lastName;
    }
    
    if (profileData.headline) {
      enrichedContact.jobTitle = profileData.headline;
    }
    
    if (profileData.company) {
      enrichedContact.company = profileData.company.name;
    }
    
    if (profileData.location) {
      enrichedContact.location = profileData.location.name;
    }
    
    if (profileData.industry) {
      enrichedContact.industry = profileData.industry;
    }
    
    // Add LinkedIn URL if not already present
    if (profileData.profileUrl && !enrichedContact.linkedInUrl) {
      enrichedContact.linkedInUrl = profileData.profileUrl;
    }
    
    // Store the full LinkedIn data as metadata for future use
    if (!enrichedContact.metadata) {
      enrichedContact.metadata = {};
    }
    
    enrichedContact.metadata.linkedInData = {
      lastUpdated: new Date().toISOString(),
      data: profileData
    };
    
    return enrichedContact;
  }

  /**
   * Helper to generate a cache key from a URL
   * @param {string} url - The LinkedIn profile URL
   * @returns {string} A cache key
   */
  getCacheKeyFromUrl(url) {
    const username = this.extractUsernameFromUrl(url);
    return `linkedin_${username}`;
  }

  /**
   * Extract username from LinkedIn URL
   * @param {string} url - The LinkedIn profile URL
   * @returns {string} The username
   */
  extractUsernameFromUrl(url) {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      
      // Handle different LinkedIn URL formats
      if (pathname.startsWith('/in/')) {
        // Format: linkedin.com/in/username
        return pathname.split('/')[2];
      } else if (pathname.startsWith('/pub/')) {
        // Format: linkedin.com/pub/username
        return pathname.split('/')[2];
      } else {
        throw new Error('Unsupported LinkedIn URL format');
      }
    } catch (error) {
      console.error('Failed to parse LinkedIn URL:', error);
      throw new Error('Invalid LinkedIn URL format');
    }
  }

  /**
   * Generate mock profile data for development and testing
   * @param {string} linkedInUrl - The LinkedIn profile URL
   * @returns {Object} Mock profile data
   */
  getMockProfileData(linkedInUrl) {
    const username = this.extractUsernameFromUrl(linkedInUrl);
    
    return {
      id: `mock-${username}`,
      firstName: 'Mock',
      lastName: username.charAt(0).toUpperCase() + username.slice(1),
      headline: 'Senior Software Engineer',
      profileUrl: linkedInUrl,
      company: {
        name: 'Tech Innovations Inc.'
      },
      location: {
        name: 'San Francisco Bay Area'
      },
      industry: 'Information Technology',
      summary: 'Experienced software developer with a passion for creating efficient, user-friendly applications.',
      positions: [
        {
          title: 'Senior Software Engineer',
          company: 'Tech Innovations Inc.',
          startDate: {
            month: 1,
            year: 2019
          },
          current: true
        },
        {
          title: 'Software Developer',
          company: 'CodeCraft Solutions',
          startDate: {
            month: 6,
            year: 2015
          },
          endDate: {
            month: 12,
            year: 2018
          },
          current: false
        }
      ],
      education: [
        {
          schoolName: 'University of Technology',
          degree: 'Bachelor of Science',
          fieldOfStudy: 'Computer Science',
          startDate: {
            year: 2011
          },
          endDate: {
            year: 2015
          }
        }
      ],
      skills: [
        'JavaScript',
        'React',
        'Node.js',
        'TypeScript',
        'Docker',
        'AWS'
      ]
    };
  }
}

module.exports = LinkedInService; 