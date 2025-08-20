/**
 * LinkedInEnrichmentAgent.ts
 * Agent for enriching contact profiles with data from LinkedIn
 */

import { logger } from '../../utils/logger';

interface ProgressCallback {
  (percent: number, message: string): void;
}

interface TransformersService {
  initialized?: boolean;
  generate: (prompt: string, options?: any) => Promise<string>;
}

interface ContactService {
  getContact: (contactId: string) => Promise<any>;
  updateContact: (contactId: string, updatedContact: any) => Promise<any>;
}

interface LinkedInScraperService {
  initialize: () => Promise<boolean>;
  scrapeProfile: (query: string) => Promise<any>;
}

interface Contact {
  id?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  jobTitle?: string;
  email?: string;
  linkedin?: string;
  linkedinProfile?: string;
  location?: string;
  industry?: string;
  enriched?: boolean;
  address?: {
    city?: string;
    country?: string;
  };
  metadata?: {
    linkedIn?: {
      lastUpdated?: string;
      headline?: string;
      about?: string;
      experience?: any[];
      education?: any[];
      skills?: string[];
      profileImageUrl?: string;
    };
    [key: string]: any;
  };
}

interface EnrichmentResult {
  success: boolean;
  message: string;
  changes: number;
  linkedInProfile?: string | null;
}

interface BatchEnrichmentResults {
  total: number;
  successful: number;
  failed: number;
  skipped: number;
  details: BatchEnrichmentDetail[];
}

interface BatchEnrichmentDetail {
  contactId: string;
  success: boolean;
  message: string;
  fieldsUpdated?: number;
  linkedInProfile?: string | null;
}

interface BatchEnrichmentResult {
  success: boolean;
  results: BatchEnrichmentResults;
}

interface ProfileData {
  firstName?: string;
  lastName?: string;
  company?: {
    name?: string;
  };
  headline?: string;
  location?: {
    name?: string;
  };
  profileUrl?: string;
  industry?: string;
  about?: string;
  experience?: any[];
  education?: any[];
  skills?: string[];
  profileImageUrl?: string;
}

class LinkedInEnrichmentAgent {
  private transformersService?: TransformersService;
  private contactService: ContactService;
  private linkedInScraperService?: LinkedInScraperService;
  private isProcessing: boolean = false;
  private progressCallback: ProgressCallback | null = null;
  private rateLimitDelay: number = 5000; // Longer delay to avoid LinkedIn rate limits (5 seconds)
  private maxRetries: number = 3;

  /**
   * Create a new LinkedInEnrichmentAgent instance
   * @param transformersService - The TransformersService instance for LLM capabilities
   * @param contactService - The ContactService for updating contacts
   * @param linkedInScraperService - Service for LinkedIn web scraping
   */
  constructor(
    transformersService: TransformersService | undefined,
    contactService: ContactService,
    linkedInScraperService: LinkedInScraperService | null
  ) {
    this.transformersService = transformersService;
    this.contactService = contactService;
    this.linkedInScraperService = linkedInScraperService || undefined;
  }

  /**
   * Set a callback function to report progress
   * @param callback - Progress callback function (percent, message)
   */
  setProgressCallback(callback: ProgressCallback): void {
    this.progressCallback = callback;
  }

  /**
   * Update processing progress
   * @param percent - Progress percentage (0-100)
   * @param message - Progress message
   * @private
   */
  private _updateProgress(percent: number, message: string): void {
    if (this.progressCallback) {
      this.progressCallback(percent, message);
    }
  }

  /**
   * Enrich a single contact with LinkedIn data
   * @param contactId - ID of the contact to enrich
   * @param forceRefresh - Whether to force refresh even if already enriched
   * @returns Enrichment results
   */
  async enrichContact(contactId: string, forceRefresh: boolean = false): Promise<EnrichmentResult> {
    if (this.isProcessing) {
      throw new Error('Another enrichment is already in progress');
    }

    this.isProcessing = true;
    this._updateProgress(0, 'Starting contact enrichment...');

    try {
      // Retrieve the contact
      const contact = await this.contactService.getContact(contactId);

      if (!contact) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }

      // Check if contact is already enriched and forceRefresh is false
      if (!forceRefresh && contact.enriched) {
        this._updateProgress(100, 'Contact already enriched');
        this.isProcessing = false;
        return {
          success: true,
          message: 'Contact was already enriched',
          changes: 0,
        };
      }

      // Verify that LinkedIn scraper service is available and logged in
      if (!this.linkedInScraperService) {
        throw new Error('LinkedIn scraper service is not available');
      }
      
      const isLoggedIn = await this.linkedInScraperService.initialize();
      if (!isLoggedIn) {
        throw new Error('Not logged in to LinkedIn. Please set up your LinkedIn credentials in the settings.');
      }

      // Perform the enrichment
      this._updateProgress(30, 'Searching LinkedIn for contact information...');
      const enrichedData = await this._enrichContactData(contact);

      // Update the contact with enriched data
      this._updateProgress(80, 'Updating contact with LinkedIn data...');
      const updatedContact = { ...contact, ...enrichedData, enriched: true };
      await this.contactService.updateContact(contactId, updatedContact);

      this._updateProgress(100, 'Contact enriched successfully');
      this.isProcessing = false;

      return {
        success: true,
        message: 'Contact enriched successfully',
        changes: Object.keys(enrichedData).length,
        linkedInProfile: enrichedData.linkedinProfile || enrichedData.linkedin || null
      };
    } catch (error) {
      this._updateProgress(0, `Enrichment failed: ${(error as Error).message}`);
      this.isProcessing = false;
      throw error;
    }
  }

  /**
   * Batch enrich multiple contacts
   * @param contactIds - Array of contact IDs to enrich
   * @param forceRefresh - Whether to force refresh even if already enriched
   * @returns Batch enrichment results
   */
  async batchEnrichContacts(contactIds: string[], forceRefresh: boolean = false): Promise<BatchEnrichmentResult> {
    if (this.isProcessing) {
      throw new Error('Another enrichment is already in progress');
    }

    this.isProcessing = true;
    this._updateProgress(0, 'Starting batch enrichment...');

    // Verify that LinkedIn scraper service is available and logged in
    if (!this.linkedInScraperService) {
      throw new Error('LinkedIn scraper service is not available');
    }
    
    const isLoggedIn = await this.linkedInScraperService.initialize();
    if (!isLoggedIn) {
      throw new Error('Not logged in to LinkedIn. Please set up your LinkedIn credentials in the settings.');
    }

    const results: BatchEnrichmentResults = {
      total: contactIds.length,
      successful: 0,
      failed: 0,
      skipped: 0,
      details: [],
    };

    for (let i = 0; i < contactIds.length; i++) {
      try {
        const contactId = contactIds[i];

        // Retrieve the contact
        const contact = await this.contactService.getContact(contactId);

        if (!contact) {
          results.failed++;
          results.details.push({
            contactId,
            success: false,
            message: 'Contact not found',
          });
          continue;
        }

        // Check if contact is already enriched and forceRefresh is false
        if (!forceRefresh && contact.enriched) {
          results.skipped++;
          results.details.push({
            contactId,
            success: true,
            message: 'Contact already enriched, skipped',
          });
          continue;
        }

        // Update progress
        this._updateProgress(
          Math.floor((i / contactIds.length) * 100),
          `Enriching contact ${i + 1} of ${contactIds.length}...`
        );

        // Perform the enrichment
        const enrichedData = await this._enrichContactData(contact);

        // Update the contact with enriched data
        const updatedContact = { ...contact, ...enrichedData, enriched: true };
        await this.contactService.updateContact(contactId, updatedContact);

        results.successful++;
        results.details.push({
          contactId,
          success: true,
          message: 'Successfully enriched',
          fieldsUpdated: Object.keys(enrichedData).length,
          linkedInProfile: enrichedData.linkedinProfile || enrichedData.linkedin || null
        });

        // Respect rate limits for LinkedIn
        if (i < contactIds.length - 1) {
          await new Promise((resolve) =>
            setTimeout(resolve, this.rateLimitDelay)
          );
        }
      } catch (error) {
        results.failed++;
        results.details.push({
          contactId: contactIds[i],
          success: false,
          message: (error as Error).message,
        });
      }
    }

    this._updateProgress(100, 'Batch enrichment completed');
    this.isProcessing = false;

    return {
      success: true,
      results,
    };
  }

  /**
   * Enrich contact data with LinkedIn information
   * @param contact - Contact object
   * @returns Enriched data to merge with contact
   * @private
   */
  private async _enrichContactData(contact: Contact): Promise<any> {
    // Generate search query for LinkedIn
    const searchQuery = await this._generateSearchQuery(contact);

    // Try to get LinkedIn profile data
    let profileData: ProfileData | null = null;
    let retries = 0;

    while (retries <= this.maxRetries) {
      try {
        // Use the LinkedIn scraper service to find and scrape the profile
        if (!this.linkedInScraperService) {
          throw new Error('LinkedIn scraper service not available');
        }
        
        profileData = await this.linkedInScraperService.scrapeProfile(searchQuery);
        
        if (!profileData) {
          throw new Error('No LinkedIn profile found for this contact');
        }
        
        break;
      } catch (error) {
        retries++;
        if (retries > this.maxRetries) {
          throw error;
        }
        // Wait before retry with exponential backoff
        await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, retries)));
      }
    }

    // Extract structured information using LLM or direct mapping
    if (!profileData) {
      throw new Error('No profile data available for enrichment');
    }
    
    const enrichedData = await this._extractProfileInformation(
      profileData,
      contact
    );

    return enrichedData;
  }

  /**
   * Generate a search query for LinkedIn
   * @param contact - Contact object
   * @returns Search query
   * @private
   */
  private async _generateSearchQuery(contact: Contact): Promise<string> {
    if (!this.transformersService) {
      // If no LLM available, generate a basic query using available fields
      const nameParts: string[] = [];
      if (contact.firstName) nameParts.push(contact.firstName);
      if (contact.lastName) nameParts.push(contact.lastName);

      const name = nameParts.join(' ');
      let query = name;

      if (contact.company) {
        query += ` ${contact.company}`;
      }

      if (contact.jobTitle) {
        query += ` ${contact.jobTitle}`;
      }

      // If we already have a LinkedIn URL, use it directly
      if (contact.linkedin) {
        return contact.linkedin;
      }

      return query.trim();
    }
    // Use LLM to generate a more nuanced search query
    const prompt = `
Generate a LinkedIn search query for the following contact:
\`\`\`
${JSON.stringify(
  {
    name: `${contact.firstName || ''} ${contact.lastName || ''}`.trim(),
    company: contact.company || 'Unknown',
    jobTitle: contact.jobTitle || 'Unknown',
    email: contact.email || 'Unknown',
    location: contact.address
      ? `${contact.address.city || ''}, ${contact.address.country || ''}`
      : 'Unknown',
    linkedin: contact.linkedin || 'Not provided'
  },
  null,
  2
)}
\`\`\`

If a LinkedIn URL is provided, return it directly without any additional text.
Otherwise, return only the search query text - the name of the person and any relevant details that would help identify them on LinkedIn.
Do not include any additional context or explanation.
`;

    const result = await this.transformersService.generate(prompt, {
      max_new_tokens: 100,
      temperature: 0.2,
    });

    // Clean up the response
    return result.trim().replace(/^"|"$/g, '');
  }

  /**
   * Extract structured information from profile data
   * @param profileData - LinkedIn profile data
   * @param existingContact - Existing contact data
   * @returns Structured information
   * @private
   */
  private async _extractProfileInformation(profileData: ProfileData, existingContact: Contact): Promise<any> {
    // If we don't have transformers service, map directly from profile data
    if (!this.transformersService) {
      return {
        firstName: profileData.firstName || existingContact.firstName,
        lastName: profileData.lastName || existingContact.lastName,
        company: profileData.company?.name || existingContact.company,
        jobTitle: profileData.headline || existingContact.jobTitle,
        location: profileData.location?.name || existingContact.location,
        linkedin: profileData.profileUrl || existingContact.linkedin,
        linkedinProfile: profileData.profileUrl || existingContact.linkedinProfile,
        industry: profileData.industry || existingContact.industry,
        // Store additional LinkedIn data as metadata
        metadata: {
          ...(existingContact.metadata || {}),
          linkedIn: {
            lastUpdated: new Date().toISOString(),
            headline: profileData.headline,
            about: profileData.about,
            experience: profileData.experience,
            education: profileData.education,
            skills: profileData.skills,
            profileImageUrl: profileData.profileImageUrl
          }
        }
      };
    }
    // Use LLM to extract structured information
    const prompt = `
Extract structured information from this LinkedIn profile data:
\`\`\`
${JSON.stringify(profileData, null, 2)}
\`\`\`

Compare with the existing contact information:
\`\`\`
${JSON.stringify(existingContact, null, 2)}
\`\`\`

Provide an updated contact object with these fields, keeping existing information if the LinkedIn data doesn't provide better information:
- firstName (from LinkedIn if available)
- lastName (from LinkedIn if available)
- company (current company, more specific if available)
- jobTitle (current job title, more specific if available)
- linkedin (URL to the profile)
- linkedinProfile (same as linkedin URL)
- location (from LinkedIn location if available)
- industry (professional industry or sector)
- metadata (include full LinkedIn data as metadata.linkedIn with a lastUpdated timestamp)

Return only valid JSON without any additional text.
`;

    const result = await this.transformersService.generate(prompt, {
      max_new_tokens: 800,
      temperature: 0.2,
    });

    // Extract JSON from the response
    const jsonMatch = result.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Could not extract valid JSON from model response');
    }

    try {
      // Parse the JSON response
      const extractedInfo = JSON.parse(jsonMatch[0]);
      
      // Ensure metadata structure is preserved
      if (!extractedInfo.metadata) {
        extractedInfo.metadata = existingContact.metadata || {};
      }
      
      if (!extractedInfo.metadata.linkedIn) {
        extractedInfo.metadata.linkedIn = {};
      }
      
      // Add timestamp if not present
      if (!extractedInfo.metadata.linkedIn.lastUpdated) {
        extractedInfo.metadata.linkedIn.lastUpdated = new Date().toISOString();
      }
      
      return extractedInfo;
    } catch (error) {
      logger.error('Error parsing LLM response for profile extraction:', { error });
      throw new Error('Failed to parse profile information: ' + (error as Error).message);
    }
  }
}

export default LinkedInEnrichmentAgent;