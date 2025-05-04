/**
 * OrganizationAgent.js
 * Agent for creating and managing organization entries based on contact information
 */

class OrganizationAgent {
  /**
   * Create a new OrganizationAgent instance
   * @param {Object} transformersService - The TransformersService instance for LLM capabilities
   * @param {Object} contactService - The ContactService for retrieving contacts
   * @param {Object} organizationService - The OrganizationService for managing organizations
   */
  constructor(transformersService, contactService, organizationService) {
    this.transformersService = transformersService;
    this.contactService = contactService;
    this.organizationService = organizationService;
    this.isProcessing = false;
    this.progressCallback = null;

    // Common TLDs for businesses to identify domains
    this.commonTLDs = ['com', 'org', 'net', 'io', 'co', 'ai', 'app', 'tech'];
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
   * Create an organization from a domain name
   * @param {string} domain - Domain name to create organization for
   * @param {Array} relatedContacts - Optional array of related contacts
   * @returns {Promise<Object>} - Created organization
   */
  async createOrganizationFromDomain(domain, relatedContacts = []) {
    if (this.isProcessing) {
      throw new Error('Another operation is already in progress');
    }

    this.isProcessing = true;
    this._updateProgress(0, `Creating organization from domain: ${domain}...`);

    try {
      // Check if organization already exists
      const existingOrg =
        await this.organizationService.getOrganizationByDomain(domain);

      if (existingOrg) {
        this._updateProgress(100, 'Organization already exists');
        this.isProcessing = false;
        return {
          success: true,
          message: 'Organization already exists',
          organization: existingOrg,
          isNew: false,
        };
      }

      // Generate organization details
      const orgDetails = await this._generateOrganizationDetails(
        domain,
        relatedContacts
      );

      // Create the organization
      const organization = await this.organizationService.createOrganization(
        orgDetails
      );

      // Link related contacts to the organization
      if (relatedContacts.length > 0) {
        await this._linkContactsToOrganization(
          relatedContacts,
          organization.id
        );
      }

      this._updateProgress(100, 'Organization created successfully');
      this.isProcessing = false;

      return {
        success: true,
        message: 'Organization created successfully',
        organization,
        isNew: true,
      };
    } catch (error) {
      this._updateProgress(0, `Organization creation failed: ${error.message}`);
      this.isProcessing = false;
      throw error;
    }
  }

  /**
   * Create organizations for all contacts without organizations
   * @param {boolean} updateExisting - Whether to update contacts with existing company names
   * @returns {Promise<Object>} - Results of the batch operation
   */
  async createOrganizationsForAllContacts(updateExisting = false) {
    if (this.isProcessing) {
      throw new Error('Another operation is already in progress');
    }

    this.isProcessing = true;
    this._updateProgress(0, 'Starting batch organization creation...');

    try {
      // Get all contacts
      const contacts = await this.contactService.getAllContacts();

      // Group contacts by email domain
      const contactsByDomain = this._groupContactsByEmailDomain(
        contacts,
        updateExisting
      );

      const results = {
        total: Object.keys(contactsByDomain).length,
        created: 0,
        skipped: 0,
        failed: 0,
        details: [],
      };

      let processedCount = 0;

      // Process each domain
      for (const [domain, domainContacts] of Object.entries(contactsByDomain)) {
        try {
          // Update progress
          this._updateProgress(
            Math.floor((processedCount / results.total) * 100),
            `Processing domain ${processedCount + 1} of ${
              results.total
            }: ${domain}...`
          );

          // Skip non-business domains
          if (!this._isLikelyBusinessDomain(domain)) {
            results.skipped++;
            results.details.push({
              domain,
              success: false,
              message: 'Skipped non-business domain',
              contactsCount: domainContacts.length,
            });
            processedCount++;
            continue;
          }

          // Check if organization already exists
          let organization =
            await this.organizationService.getOrganizationByDomain(domain);
          let isNew = false;

          if (!organization) {
            // Generate organization details
            const orgDetails = await this._generateOrganizationDetails(
              domain,
              domainContacts
            );

            // Create the organization
            organization = await this.organizationService.createOrganization(
              orgDetails
            );
            isNew = true;
            results.created++;
          } else {
            results.skipped++;
          }

          // Link contacts to the organization
          await this._linkContactsToOrganization(
            domainContacts.map((contact) => contact.id),
            organization.id
          );

          results.details.push({
            domain,
            success: true,
            message: isNew
              ? 'Created new organization'
              : 'Used existing organization',
            organizationId: organization.id,
            contactsCount: domainContacts.length,
            isNew,
          });
        } catch (error) {
          results.failed++;
          results.details.push({
            domain,
            success: false,
            message: `Failed: ${error.message}`,
            contactsCount: domainContacts.length,
          });
        }

        processedCount++;
      }

      this._updateProgress(100, 'Batch organization creation completed');
      this.isProcessing = false;

      return {
        success: true,
        results,
      };
    } catch (error) {
      this._updateProgress(
        0,
        `Batch organization creation failed: ${error.message}`
      );
      this.isProcessing = false;
      throw error;
    }
  }

  /**
   * Generate organization details using domain and related contacts
   * @param {string} domain - Domain name
   * @param {Array} relatedContacts - Related contacts for the domain
   * @returns {Promise<Object>} - Organization details
   * @private
   */
  async _generateOrganizationDetails(domain, relatedContacts) {
    // Default organization structure
    const orgDetails = {
      name: this._getDomainName(domain),
      domain: domain,
      description: '',
      industry: '',
      size: '',
      location: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // If transformers service is not available, return basic details
    if (!this.transformersService || !this.transformersService.initialized) {
      return this._extractDetailsFromContacts(orgDetails, relatedContacts);
    }

    try {
      // Prepare contacts information for the prompt
      const contactsInfo = relatedContacts.map((contact) => ({
        name: `${contact.firstName} ${contact.lastName}`.trim(),
        jobTitle: contact.jobTitle || 'Unknown',
        email: contact.email || 'Unknown',
        company: contact.company || 'Unknown',
      }));

      // Create prompt for the LLM
      const prompt = `
Given the following domain name and related contacts working at the same organization,
create a detailed organization profile.

Domain: ${domain}

${
  contactsInfo.length > 0
    ? `Related contacts:
\`\`\`
${JSON.stringify(contactsInfo, null, 2)}
\`\`\`
`
    : 'No related contacts found.'
}

Based on this information, generate a structured organization profile.
If you're uncertain about any field, make a reasonable guess based on the domain name and industry patterns.

Return only valid JSON with these fields:
- name (company name, properly formatted)
- domain (same as input)
- description (brief description of what the company does)
- industry (primary industry/sector)
- size (estimate, e.g. "Small", "Medium", "Large")
- location (headquarters location if known, otherwise empty string)

Return only the JSON object without additional text.
`;

      // Generate organization details
      const result = await this.transformersService.generate(prompt, {
        max_new_tokens: 400,
        temperature: 0.3,
      });

      // Extract JSON from the response
      const jsonMatch = result.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Could not extract valid JSON from model response');
      }

      try {
        // Parse the JSON response
        const generatedDetails = JSON.parse(jsonMatch[0]);

        // Merge generated details with default details
        return {
          ...orgDetails,
          ...generatedDetails,
          domain, // Ensure domain is preserved
        };
      } catch (error) {
        console.error(
          'Error parsing LLM response for organization details:',
          error
        );
        // Fall back to basic details on error
        return this._extractDetailsFromContacts(orgDetails, relatedContacts);
      }
    } catch (error) {
      console.error('Error generating organization details:', error);
      // Fall back to basic details on error
      return this._extractDetailsFromContacts(orgDetails, relatedContacts);
    }
  }

  /**
   * Link contacts to an organization
   * @param {Array<string>} contactIds - Array of contact IDs
   * @param {string} organizationId - Organization ID
   * @returns {Promise<void>}
   * @private
   */
  async _linkContactsToOrganization(contactIds, organizationId) {
    for (const contactId of contactIds) {
      try {
        const contact = await this.contactService.getContact(contactId);

        if (contact) {
          // Update the contact with the organization ID
          const updatedContact = {
            ...contact,
            organizationId,
            updatedAt: new Date().toISOString(),
          };

          await this.contactService.updateContact(contactId, updatedContact);
        }
      } catch (error) {
        console.error(
          `Error linking contact ${contactId} to organization:`,
          error
        );
        // Continue with other contacts even if one fails
      }
    }
  }

  /**
   * Group contacts by email domain
   * @param {Array} contacts - List of contacts
   * @param {boolean} includeExisting - Whether to include contacts with existing company names
   * @returns {Object} - Grouped contacts by domain
   * @private
   */
  _groupContactsByEmailDomain(contacts, includeExisting = false) {
    const contactsByDomain = {};

    for (const contact of contacts) {
      // Skip contacts without email
      if (!contact.email) continue;

      // Skip contacts with existing company names if not includeExisting
      if (!includeExisting && contact.company) continue;

      // Skip contacts already linked to an organization
      if (contact.organizationId) continue;

      // Extract domain from email
      const emailParts = contact.email.split('@');
      if (emailParts.length !== 2) continue;

      const domain = emailParts[1].toLowerCase();

      // Add to grouped domains
      if (!contactsByDomain[domain]) {
        contactsByDomain[domain] = [];
      }

      contactsByDomain[domain].push(contact);
    }

    return contactsByDomain;
  }

  /**
   * Check if a domain is likely to be a business domain
   * @param {string} domain - Domain name to check
   * @returns {boolean} - Whether the domain is likely a business domain
   * @private
   */
  _isLikelyBusinessDomain(domain) {
    // Skip common personal email domains
    const personalDomains = [
      'gmail.com',
      'yahoo.com',
      'hotmail.com',
      'outlook.com',
      'icloud.com',
      'aol.com',
      'protonmail.com',
      'mail.com',
    ];
    if (personalDomains.includes(domain.toLowerCase())) {
      return false;
    }

    // Check TLD is a common business TLD
    const tld = domain.split('.').pop().toLowerCase();
    return this.commonTLDs.includes(tld);
  }

  /**
   * Extract organization name from domain
   * @param {string} domain - Domain name
   * @returns {string} - Organization name
   * @private
   */
  _getDomainName(domain) {
    // Remove TLD and extract organization name
    const parts = domain.split('.');
    if (parts.length >= 2) {
      // Use the second-to-last part as the organization name
      const name = parts[parts.length - 2];

      // Capitalize and clean up the name
      return name
        .split('-')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
    }

    return domain;
  }

  /**
   * Extract organization details from related contacts
   * @param {Object} orgDetails - Base organization details
   * @param {Array} contacts - Related contacts
   * @returns {Object} - Updated organization details
   * @private
   */
  _extractDetailsFromContacts(orgDetails, contacts) {
    if (contacts.length === 0) {
      return orgDetails;
    }

    // Find most common company name in contacts
    const companyNames = {};
    let location = '';

    for (const contact of contacts) {
      if (contact.company) {
        companyNames[contact.company] =
          (companyNames[contact.company] || 0) + 1;
      }

      // Try to extract location from address
      if (contact.address && !location) {
        const addressParts = [];
        if (contact.address.city) addressParts.push(contact.address.city);
        if (contact.address.state) addressParts.push(contact.address.state);
        if (contact.address.country) addressParts.push(contact.address.country);

        if (addressParts.length > 0) {
          location = addressParts.join(', ');
        }
      }
    }

    // Use most common company name if available
    let mostCommonName = orgDetails.name;
    let maxCount = 0;

    for (const [name, count] of Object.entries(companyNames)) {
      if (count > maxCount) {
        mostCommonName = name;
        maxCount = count;
      }
    }

    return {
      ...orgDetails,
      name: mostCommonName,
      location,
    };
  }
}

export default OrganizationAgent;
