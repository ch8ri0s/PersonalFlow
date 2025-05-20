// src/services/agents/LinkedInEnrichmentAgent.js - Updated version

/**
 * LinkedInEnrichmentAgent.js
 * Agent for enriching contact profiles with data from LinkedIn
 */

class LinkedInEnrichmentAgent {
  /**
   * Create a new LinkedInEnrichmentAgent instance
   * @param {Object} transformersService - The TransformersService instance for LLM capabilities
   * @param {Object} contactService - The ContactService for updating contacts
   * @param {Object} linkedInScraperService - Service for LinkedIn web scraping
   */
  constructor(transformersService, contactService, linkedInScraperService) {
    this.transformersService = transformersService;
    this.contactService = contactService;
    this.linkedInScraperService = linkedInScraperService;
    this.isProcessing = false;
    this.progressCallback = null;
    this.rateLimitDelay = 5000; // Longer delay to avoid LinkedIn rate limits (5 seconds)
    this.maxRetries = 3;
  }

  /**
   * Set a callback function to report progress
   * @param {Function} callback - Progress callback function (percent, message)
   */
  setProgressCallback(callback) {
    this.progressCallback = callback;
  }

  /**
   * Update processing progress
   * @param {number} percent - Progress percentage (0-100)
   * @param {string} message - Progress message
   * @private
   */
  _updateProgress(percent, message) {
    if (this.progressCallback) {
      this.progressCallback(percent, message);
    }
  }

  /**
   * Enrich a single contact with LinkedIn data
   * @param {string} contactId - ID of the contact to enrich
   * @param {boolean} forceRefresh - Whether to force refresh even if already enriched
   * @returns {Promise<Object>} - Enrichment results
   */
  async enrichContact(contactId, forceRefresh = false) {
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
      this._updateProgress(0, `Enrichment failed: ${error.message}`);
      this.isProcessing = false;
      throw error;
    }
  }
  /**
   * Batch enrich multiple contacts
   * @param {Array<string>} contactIds - Array of contact IDs to enrich
   * @param {boolean} forceRefresh - Whether to force refresh even if already enriched
   * @returns {Promise<Object>} - Batch enrichment results
   */
  async batchEnrichContacts(contactIds, forceRefresh = false) {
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

    const results = {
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
          message: error.message,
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
   * @param {Object} contact - Contact object
   * @returns {Promise<Object>} - Enriched data to merge with contact
   * @private
   */
  async _enrichContactData(contact) {
    // Generate search query for LinkedIn
    const searchQuery = await this._generateSearchQuery(contact);

    // Try to get LinkedIn profile data
    let profileData = null;
    let retries = 0;

    while (retries <= this.maxRetries) {
      try {
        // Use the LinkedIn scraper service to find and scrape the profile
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
    const enrichedData = await this._extractProfileInformation(
      profileData,
      contact
    );

    return enrichedData;
  }

  /**
   * Generate a search query for LinkedIn
   * @param {Object} contact - Contact object
   * @returns {Promise<string>} - Search query
   * @private
   */
  async _generateSearchQuery(contact) {
    if (!this.transformersService) {
      // If no LLM available, generate a basic query using available fields
      const nameParts = [];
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
   * @param {Object} profileData - LinkedIn profile data
   * @param {Object} existingContact - Existing contact data
   * @returns {Promise<Object>} - Structured information
   * @private
   */
  async _extractProfileInformation(profileData, existingContact) {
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
      console.error(
        'Error parsing LLM response for profile extraction:',
        error
      );
      throw new Error('Failed to parse profile information: ' + error.message);
    }
  }
}

export default LinkedInEnrichmentAgent;