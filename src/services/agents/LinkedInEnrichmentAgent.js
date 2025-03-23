/**
 * LinkedInEnrichmentAgent.js
 * Agent for enriching contact profiles with data from LinkedIn
 */

class LinkedInEnrichmentAgent {
  /**
   * Create a new LinkedInEnrichmentAgent instance
   * @param {Object} transformersService - The TransformersService instance for LLM capabilities
   * @param {Object} contactService - The ContactService for updating contacts
   * @param {Object} scrapeService - Optional service for web scraping (if available)
   */
  constructor(transformersService, contactService, scrapeService = null) {
    this.transformersService = transformersService;
    this.contactService = contactService;
    this.scrapeService = scrapeService;
    this.isProcessing = false;
    this.progressCallback = null;
    this.rateLimitDelay = 2000; // Delay between requests in ms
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
          changes: 0
        };
      }

      // Perform the enrichment
      const enrichedData = await this._enrichContactData(contact);
      
      // Update the contact with enriched data
      const updatedContact = { ...contact, ...enrichedData, enriched: true };
      await this.contactService.updateContact(contactId, updatedContact);
      
      this._updateProgress(100, 'Contact enriched successfully');
      this.isProcessing = false;
      
      return {
        success: true,
        message: 'Contact enriched successfully',
        changes: Object.keys(enrichedData).length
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
    
    const results = {
      total: contactIds.length,
      successful: 0,
      failed: 0,
      skipped: 0,
      details: []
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
            message: 'Contact not found'
          });
          continue;
        }
        
        // Check if contact is already enriched and forceRefresh is false
        if (!forceRefresh && contact.enriched) {
          results.skipped++;
          results.details.push({
            contactId,
            success: true,
            message: 'Contact already enriched, skipped'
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
          fieldsUpdated: Object.keys(enrichedData).length
        });
        
        // Respect rate limits for LinkedIn
        if (i < contactIds.length - 1) {
          await new Promise(resolve => setTimeout(resolve, this.rateLimitDelay));
        }
      } catch (error) {
        results.failed++;
        results.details.push({
          contactId: contactIds[i],
          success: false,
          message: error.message
        });
      }
    }
    
    this._updateProgress(100, 'Batch enrichment completed');
    this.isProcessing = false;
    
    return {
      success: true,
      results
    };
  }

  /**
   * Enrich contact data with LinkedIn information
   * @param {Object} contact - Contact object
   * @returns {Promise<Object>} - Enriched data to merge with contact
   * @private
   */
  async _enrichContactData(contact) {
    // Check if transformers service is available
    if (!this.transformersService || !this.transformersService.initialized) {
      throw new Error('Transformers service not available for enrichment');
    }
    
    // Generate search query for LinkedIn
    const searchQuery = await this._generateSearchQuery(contact);
    
    // Try to get LinkedIn profile data
    let profileData = null;
    let retries = 0;
    
    while (retries <= this.maxRetries) {
      try {
        // If we have a scrape service, use it to get the profile
        if (this.scrapeService) {
          profileData = await this.scrapeService.scrapeLinkedInProfile(searchQuery);
        } else {
          // Otherwise, simulate the profile data with just the search query
          // This is a placeholder for when actual scraping is not available
          profileData = {
            searchQuery,
            searchOnly: true
          };
        }
        break;
      } catch (error) {
        retries++;
        if (retries > this.maxRetries) {
          throw error;
        }
        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, 1000 * retries));
      }
    }

    // Extract structured information using LLM
    const enrichedData = await this._extractProfileInformation(profileData, contact);
    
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
      
      return query.trim();
    }
    
    // Use LLM to generate a more nuanced search query
    const prompt = `
Generate a LinkedIn search query for the following contact:
\`\`\`
${JSON.stringify({
  name: contact.firstName + ' ' + contact.lastName,
  company: contact.company || 'Unknown',
  jobTitle: contact.jobTitle || 'Unknown',
  email: contact.email || 'Unknown',
  location: contact.address ? (contact.address.city + ', ' + contact.address.country) : 'Unknown'
}, null, 2)}
\`\`\`

Return only the search query text without any additional context or explanation.
`;

    const result = await this.transformersService.generate(prompt, {
      max_new_tokens: 100,
      temperature: 0.2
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
    // If the profile is search-only, we can't extract any more info
    if (profileData.searchOnly) {
      return { 
        linkedinQuery: profileData.searchQuery,
        // Other fields would remain unchanged
      };
    }
    
    // If we don't have transformers service, we rely on raw profile data
    if (!this.transformersService) {
      // Extract basic fields directly from the profile data
      return {
        company: profileData.company || existingContact.company,
        jobTitle: profileData.title || existingContact.jobTitle,
        linkedinProfile: profileData.profileUrl || '',
        workExperience: profileData.experience || [],
        education: profileData.education || [],
        skills: profileData.skills || []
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
- company (current company, more specific if available)
- jobTitle (current job title, more specific if available)
- linkedinProfile (URL to the profile)
- linkedinSummary (a brief professional summary)
- workExperience (array of work experiences with company, title, duration)
- education (array of educational experiences)
- skills (array of professional skills)
- industry (professional industry or sector)

Return only valid JSON without any additional text.
`;

    const result = await this.transformersService.generate(prompt, {
      max_new_tokens: 800,
      temperature: 0.2
    });
    
    // Extract JSON from the response
    const jsonMatch = result.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Could not extract valid JSON from model response');
    }
    
    try {
      // Parse the JSON response
      const extractedInfo = JSON.parse(jsonMatch[0]);
      return extractedInfo;
    } catch (error) {
      console.error('Error parsing LLM response for profile extraction:', error);
      throw new Error('Failed to parse profile information: ' + error.message);
    }
  }
}

module.exports = LinkedInEnrichmentAgent; 