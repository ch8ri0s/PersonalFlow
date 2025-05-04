import fetch from 'node-fetch';
import { app } from 'electron';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { logger } from '../utils/logger';
import { SettingsService, ContactService } from '../types/services';

interface LinkedInProfileData {
  firstName?: string;
  lastName?: string;
  headline?: string;
  company?: {
    name: string;
  };
  location?: {
    name: string;
  };
  industry?: string;
  profileUrl?: string;
  [key: string]: any;
}

/**
 * Service for handling LinkedIn integrations and profile enrichment
 */
export default class LinkedInService {
  private settingsService: SettingsService;
  private contactService: ContactService;
  private cacheDir: string;
  private _initialized: boolean;
  private apiKey: string | null = null;

  /**
   * Initialize the LinkedIn service
   * @param settingsService - The settings service instance
   * @param contactService - The contact service instance
   */
  constructor(
    settingsService: SettingsService,
    contactService: ContactService
  ) {
    this.settingsService = settingsService;
    this.contactService = contactService;
    this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
    this._initialized = false;
  }

  /**
   * Initialize the LinkedIn service
   */
  async initialize(): Promise<void> {
    if (this._initialized) {
      return;
    }

    try {
      // Create cache directory if it doesn't exist
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }

      // Get LinkedIn API settings
      const settings = await this.settingsService.getAll();
      this.apiKey = settings.linkedinApiKey || null;
      this._initialized = true;
      logger.info('LinkedIn service initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize LinkedIn service:', error);
      throw error;
    }
  }

  /**
   * Enrich a contact with LinkedIn data
   * @param contactId - The ID of the contact to enrich
   * @param linkedInUrl - The LinkedIn profile URL
   * @returns The enriched contact data
   */
  async enrichContact(contactId: string, linkedInUrl: string): Promise<any> {
    try {
      if (!this._initialized) {
        throw new Error('LinkedIn service not initialized');
      }

      if (!contactId) {
        throw new Error('Contact ID is required');
      }

      if (!linkedInUrl) {
        throw new Error('LinkedIn URL is required');
      }

      // Get the contact from the database
      const contact = await this.contactService.getById(contactId);
      if (!contact) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }

      // Check if we have a cached profile
      const profileData = await this.getProfileData(linkedInUrl);

      // Enrich the contact with LinkedIn data
      const enrichedContact = this.mapLinkedInDataToContact(
        contact,
        profileData
      );

      // Save the enriched contact
      const result = await this.contactService.update(
        contactId,
        enrichedContact
      );

      return result;
    } catch (error) {
      logger.error(
        `Error enriching contact ${contactId} from LinkedIn:`,
        error
      );
      throw error;
    }
  }

  /**
   * Get profile data from LinkedIn URL
   * First checks local cache, then tries to fetch from API
   * @param linkedInUrl - The LinkedIn profile URL
   * @returns The profile data
   */
  async getProfileData(linkedInUrl: string): Promise<LinkedInProfileData> {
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
      logger.error(
        `Error getting LinkedIn profile data for ${linkedInUrl}:`,
        error
      );

      // Return dummy data in development mode or when API key is missing
      if (!this.apiKey || process.argv.includes('--dev')) {
        logger.info('Using mock LinkedIn data for development');
        return this.getMockProfileData(linkedInUrl);
      }

      throw error;
    }
  }

  /**
   * Fetch profile data from LinkedIn API
   * @param linkedInUrl - The LinkedIn profile URL
   * @returns The profile data
   */
  async fetchProfileFromApi(linkedInUrl: string): Promise<LinkedInProfileData> {
    if (!this.apiKey) {
      throw new Error('LinkedIn API key not configured');
    }

    try {
      // Extract LinkedIn username from URL
      const username = this.extractUsernameFromUrl(linkedInUrl);

      // Make API request
      const response = await fetch(
        `https://api.linkedin.com/v2/people/${username}`,
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: 'application/json',
          },
        }
      );

      if (!response.ok) {
        throw new Error(
          `LinkedIn API returned ${response.status}: ${response.statusText}`
        );
      }

      const data = await response.json();
      return data as LinkedInProfileData;
    } catch (error) {
      logger.error('Error fetching from LinkedIn API:', error);
      throw error;
    }
  }

  /**
   * Map LinkedIn profile data to contact fields
   * @param contact - The original contact data
   * @param profileData - The LinkedIn profile data
   * @returns The enriched contact
   */
  mapLinkedInDataToContact(
    contact: any,
    profileData: LinkedInProfileData
  ): any {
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
      data: profileData,
    };

    return enrichedContact;
  }

  /**
   * Helper to generate a cache key from a URL
   * @param url - The LinkedIn profile URL
   * @returns A cache key
   */
  getCacheKeyFromUrl(url: string): string {
    const username = this.extractUsernameFromUrl(url);
    return `linkedin_${username}`;
  }

  /**
   * Extract username from LinkedIn URL
   * @param url - The LinkedIn profile URL
   * @returns The username
   */
  extractUsernameFromUrl(url: string): string {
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
      logger.error('Error extracting username from LinkedIn URL:', error);
      // Fallback to a basic hash of the URL
      const hash = crypto.createHash('md5').update(url).digest('hex');
      return `unknown_${hash.substring(0, 8)}`;
    }
  }

  /**
   * Generate mock profile data for development and testing
   * @param linkedInUrl - The LinkedIn profile URL
   * @returns Mock profile data
   */
  getMockProfileData(linkedInUrl: string): LinkedInProfileData {
    const username = this.extractUsernameFromUrl(linkedInUrl);

    // Create predictable but varied mock data based on the username
    const hash = crypto.createHash('md5').update(username).digest('hex');
    const firstNameOptions = ['Alex', 'Taylor', 'Jordan', 'Morgan', 'Casey'];
    const lastNameOptions = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones'];
    const companyOptions = [
      'Acme Inc.',
      'Tech Solutions',
      'Global Services',
      'Innovative Labs',
      'Enterprise Corp',
    ];
    const titleOptions = [
      'Product Manager',
      'Software Engineer',
      'Marketing Director',
      'Sales Lead',
      'UX Designer',
    ];
    const industryOptions = [
      'Technology',
      'Marketing',
      'Finance',
      'Healthcare',
      'Education',
    ];
    const locationOptions = [
      'San Francisco, CA',
      'New York, NY',
      'Austin, TX',
      'Seattle, WA',
      'Boston, MA',
    ];

    // Use hash to deterministically select options
    const hashNum = parseInt(hash.substring(0, 8), 16);
    const firstNameIndex = hashNum % firstNameOptions.length;
    const lastNameIndex = (hashNum >> 4) % lastNameOptions.length;
    const companyIndex = (hashNum >> 8) % companyOptions.length;
    const titleIndex = (hashNum >> 12) % titleOptions.length;
    const industryIndex = (hashNum >> 16) % industryOptions.length;
    const locationIndex = (hashNum >> 20) % locationOptions.length;

    return {
      firstName: firstNameOptions[firstNameIndex],
      lastName: lastNameOptions[lastNameIndex],
      headline: titleOptions[titleIndex],
      company: {
        name: companyOptions[companyIndex],
      },
      location: {
        name: locationOptions[locationIndex],
      },
      industry: industryOptions[industryIndex],
      profileUrl: linkedInUrl,
      mockData: true,
    };
  }
}
