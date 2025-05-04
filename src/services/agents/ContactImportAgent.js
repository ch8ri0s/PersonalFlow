/**
 * ContactImportAgent.js
 * Agent for importing and processing contact data from CSV or VCF files
 */

import { promises as fs } from 'fs';
import { join, extname } from 'path';
import { parse as csvParse } from 'csv-parse/sync';
import ContactService from '../ContactService.js';
import vCardParser from 'vcard-parser';
import { logger } from '../../utils/logger.js';
import DatabaseService from '../DatabaseService.js';
import { v4 as uuidv4 } from 'uuid';

class ContactImportAgent {
  /**
   * Create a new ContactImportAgent instance
   * @param {Object} transformersService - The TransformersService instance for LLM capabilities
   * @param {Object} contactService - The ContactService for storing processed contacts
   */
  constructor(transformersService, contactService) {
    this.transformersService = transformersService;
    this.contactService = contactService;
    this.isProcessing = false;
    this.progressCallback = null;
    this.supportedFormats = ['csv', 'vcf'];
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
   * Import contacts from a file
   * @param {string} filePath - Path to the file
   * @returns {Promise<Object>} - Import results
   */
  async importFile(filePath) {
    if (this.isProcessing) {
      throw new Error('Another import is already in progress');
    }

    this.isProcessing = true;
    this._updateProgress(0, 'Starting import...');

    try {
      const fileExt = extname(filePath).toLowerCase().substring(1);

      if (!this.supportedFormats.includes(fileExt)) {
        throw new Error(
          `Unsupported file format: ${fileExt}. Supported formats: ${this.supportedFormats.join(
            ', '
          )}`
        );
      }

      let contactsData;
      if (fileExt === 'csv') {
        contactsData = await this._importFromCSV(filePath);
      } else if (fileExt === 'vcf') {
        contactsData = await this._importFromVCF(filePath);
      }

      const results = await this._processContacts(contactsData);

      this._updateProgress(100, 'Import completed successfully');
      this.isProcessing = false;

      return {
        success: true,
        imported: results.imported,
        failed: results.failed,
        total: contactsData.length,
        message: `Successfully imported ${results.imported} contacts`,
      };
    } catch (error) {
      this._updateProgress(0, `Import failed: ${error.message}`);
      this.isProcessing = false;
      throw error;
    }
  }

  /**
   * Import contacts from a CSV file
   * @param {string} filePath - Path to the CSV file
   * @returns {Promise<Array>} - Array of raw contact data
   * @private
   */
  async _importFromCSV(filePath) {
    this._updateProgress(10, 'Reading CSV file...');

    try {
      const fileContent = await fs.readFile(filePath, 'utf8');
      const records = csvParse(fileContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      });

      this._updateProgress(30, `Found ${records.length} records in CSV`);
      return records;
    } catch (error) {
      throw new Error(`Error parsing CSV file: ${error.message}`);
    }
  }

  /**
   * Import contacts from a VCF file
   * @param {string} filePath - Path to the VCF file
   * @returns {Promise<Array>} - Array of raw contact data
   * @private
   */
  async _importFromVCF(filePath) {
    this._updateProgress(10, 'Reading VCF file...');

    try {
      const fileContent = await fs.readFile(filePath, 'utf8');

      // Split the content into individual vCards
      const vcards = fileContent
        .split('END:VCARD')
        .filter((card) => card.trim().length > 0)
        .map((card) => card + 'END:VCARD');

      this._updateProgress(20, `Found ${vcards.length} vCards`);

      // Parse each vCard
      const records = [];
      for (let i = 0; i < vcards.length; i++) {
        try {
          const vcardStr = vcards[i];
          const vcard = new vCardParser.VCard().parse(vcardStr);

          // Extract name parts
          const name = vcard.get('n');
          const nameParts = name.split(';');
          const firstName = nameParts[1] || '';
          const lastName = nameParts[0] || '';

          // Extract email
          const email = vcard.get('email') || '';

          // Extract phone
          const phone = vcard.get('tel') || '';

          // Extract organization
          const org = vcard.get('org') || '';
          const company = Array.isArray(org) ? org[0] : org;

          // Extract job title
          const jobTitle = vcard.get('title') || '';

          // Extract address
          const adr = vcard.get('adr') || '';
          const adrParts = adr.split(';');
          const address = {
            street: adrParts[2] || '',
            city: adrParts[3] || '',
            state: adrParts[4] || '',
            zipCode: adrParts[5] || '',
            country: adrParts[6] || '',
          };

          const contact = {
            firstName,
            lastName,
            email,
            phone,
            company,
            jobTitle,
            address,
          };

          records.push(contact);

          if (i % 10 === 0) {
            this._updateProgress(
              20 + Math.floor((i / vcards.length) * 10),
              `Parsed ${i} of ${vcards.length} vCards...`
            );
          }
        } catch (err) {
          logger.error(`Error parsing vCard #${i + 1}:`, { error: err.message });
        }
      }

      this._updateProgress(30, `Successfully parsed ${records.length} vCards`);
      return records;
    } catch (error) {
      throw new Error(`Error parsing VCF file: ${error.message}`);
    }
  }

  /**
   * Normalize field names using LLM
   * @param {Object} rawContact - Raw contact data
   * @returns {Promise<Object>} - Normalized contact data
   * @private
   */
  async _normalizeFieldNames(rawContact) {
    // If local AI is not available, use rule-based approach
    if (!this.transformersService || !this.transformersService.initialized) {
      return this._normalizeFieldNamesRuleBased(rawContact);
    }

    try {
      // Prepare the prompt for the model
      const prompt = `
I need to map the following contact fields to a standardized format.
Here's the raw contact data:
\`\`\`
${JSON.stringify(rawContact, null, 2)}
\`\`\`

Please map these fields to our standard format with these fields:
- firstName
- lastName
- email
- phone
- company
- jobTitle
- notes
- tags
- address (with street, city, state, zipCode, country)

Return only valid JSON without any additional text.
`;

      // Generate the normalized data
      const result = await this.transformersService.generate(prompt, {
        max_new_tokens: 500,
        temperature: 0.2,
      });

      // Extract JSON from the response
      const jsonMatch = result.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Could not extract valid JSON from model response');
      }

      // Parse the JSON
      const normalizedContact = JSON.parse(jsonMatch[0]);

      // Validate the normalized contact
      this._validateContact(normalizedContact);

      return normalizedContact;
    } catch (error) {
      logger.error('Error using LLM for field normalization:', { error: error.message });
      // Fall back to rule-based approach on error
      return this._normalizeFieldNamesRuleBased(rawContact);
    }
  }

  /**
   * Rule-based approach to normalize field names
   * @param {Object} rawContact - Raw contact data
   * @returns {Object} - Normalized contact data
   * @private
   */
  _normalizeFieldNamesRuleBased(rawContact) {
    const normalizedContact = {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      company: '',
      jobTitle: '',
      notes: '',
      tags: [],
      address: {
        street: '',
        city: '',
        state: '',
        zipCode: '',
        country: '',
      },
    };

    // Map of common field name variations
    const fieldMappings = {
      // Name fields
      'first name': 'firstName',
      firstname: 'firstName',
      'given name': 'firstName',
      'last name': 'lastName',
      lastname: 'lastName',
      surname: 'lastName',
      'family name': 'lastName',
      name: 'fullName',
      'full name': 'fullName',

      // Contact info
      'e-mail': 'email',
      'email address': 'email',
      mail: 'email',
      'phone number': 'phone',
      telephone: 'phone',
      mobile: 'phone',
      cell: 'phone',

      // Professional info
      organization: 'company',
      org: 'company',
      business: 'company',
      title: 'jobTitle',
      'job title': 'jobTitle',
      position: 'jobTitle',
      role: 'jobTitle',

      // Address fields
      street: 'address.street',
      'street address': 'address.street',
      city: 'address.city',
      town: 'address.city',
      state: 'address.state',
      province: 'address.state',
      region: 'address.state',
      zip: 'address.zipCode',
      'zip code': 'address.zipCode',
      'postal code': 'address.zipCode',
      country: 'address.country',
    };

    // Process each field in the raw contact
    for (const [key, value] of Object.entries(rawContact)) {
      if (!value || value === '') continue;

      const lowerKey = key.toLowerCase().trim();

      // Handle direct matches
      if (fieldMappings[lowerKey]) {
        const targetField = fieldMappings[lowerKey];

        // Handle nested fields like address.street
        if (targetField.includes('.')) {
          const [parent, child] = targetField.split('.');
          normalizedContact[parent] = normalizedContact[parent] || {};
          normalizedContact[parent][child] = value;
        } else {
          normalizedContact[targetField] = value;
        }
        continue;
      }

      // Handle special case for full name
      if (
        lowerKey === 'name' ||
        lowerKey === 'full name' ||
        lowerKey === 'fullname'
      ) {
        const nameParts = value.split(' ');
        if (nameParts.length >= 2) {
          normalizedContact.firstName = nameParts[0];
          normalizedContact.lastName = nameParts.slice(1).join(' ');
        } else {
          normalizedContact.firstName = value;
        }
        continue;
      }

      // For address as a single field
      if (lowerKey === 'address') {
        normalizedContact.address.street = value;
        continue;
      }

      // For any unmatched fields, add to notes
      if (normalizedContact.notes) {
        normalizedContact.notes += `\n${key}: ${value}`;
      } else {
        normalizedContact.notes = `${key}: ${value}`;
      }
    }

    return normalizedContact;
  }

  /**
   * Simple validation for contact data
   * @param {Object} contact - Contact data to validate
   * @throws {Error} - If validation fails
   * @private
   */
  _validateContact(contact) {
    // Ensure we have at least one identifier field
    if (
      !contact.firstName &&
      !contact.lastName &&
      !contact.email &&
      !contact.phone
    ) {
      throw new Error(
        'Contact must have at least one identifier (name, email, or phone)'
      );
    }

    // If email is provided, validate format
    if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) {
      throw new Error(`Invalid email format: ${contact.email}`);
    }
  }

  /**
   * Process contacts and save to database
   * @param {Array} contactsData - Raw contacts data
   * @returns {Promise<Object>} - Results with imported and failed counts
   * @private
   */
  async _processContacts(contactsData) {
    this._updateProgress(40, 'Processing contacts...');

    const results = {
      imported: 0,
      failed: 0,
    };

    for (let i = 0; i < contactsData.length; i++) {
      try {
        // Normalize the contact fields
        const normalizedContact = await this._normalizeFieldNames(
          contactsData[i]
        );

        // Save to database
        await this.contactService.addContact(normalizedContact);

        results.imported++;
      } catch (error) {
        logger.error(`Error processing contact ${i + 1}:`, { error: error.message });
        results.failed++;
      }

      // Update progress
      const progressPercent = 40 + Math.floor((i / contactsData.length) * 50);
      this._updateProgress(
        progressPercent,
        `Processed ${i + 1} of ${contactsData.length} contacts...`
      );
    }

    return results;
  }

  /**
   * Parse vCard file contents
   * @param {string} content - vCard file contents
   * @returns {Promise<Array>} Parsed contacts
   */
  async parseVCardFile(content) {
    const contacts = [];
    
    // Split on BEGIN:VCARD/END:VCARD pairs
    const vcards = content.split('END:VCARD')
      .map(card => card.trim() + (card.trim() ? '\nEND:VCARD' : ''))
      .filter(card => card.includes('BEGIN:VCARD'));
    
    for (let i = 0; i < vcards.length; i++) {
      try {
        const card = vcards[i];
        // Parse vCard
        const parsed = vCardParser.parse(card);
        
        // Map vCard fields to our contact schema
        const contact = this.mapVCardToContact(parsed);
        contacts.push(contact);
      } catch (err) {
        logger.error(`Error parsing vCard`, { index: i + 1, error: err.message });
        // Continue with the next vCard
      }
    }
    
    return contacts;
  }

  /**
   * Use the AI agent to normalize field values and extract missing information
   * @param {Object} contact - Raw contact data 
   * @returns {Promise<Object>} Enhanced contact
   */
  async useAIForFieldNormalization(contact) {
    try {
      // If transformersService not available or contact is empty, return the original
      if (!this.transformersService || !contact || Object.keys(contact).length === 0) {
        return contact;
      }
      
      // Implementation will use the local LLM to improve data quality
      // For now, placeholder that just returns the original contact
      return contact;
    } catch (error) {
      logger.error('Error using LLM for field normalization', { error: error.message });
      // Fall back to original contact data if AI enhancement fails
      return contact;
    }
  }

  /**
   * Process contacts from imported file
   * @param {Array} contacts - Array of contact data objects
   * @returns {Promise<Array>} Processed contacts with IDs
   */
  async processContacts(contacts) {
    const results = [];
    
    for (let i = 0; i < contacts.length; i++) {
      try {
        const contact = contacts[i];
        
        // Skip completely empty contacts
        if (!contact || Object.keys(contact).filter(k => contact[k]).length === 0) {
          continue;
        }
        
        // Generate a unique ID if not present
        if (!contact.id) {
          contact.id = uuidv4();
        }
        
        // Set timestamps
        const now = new Date().toISOString();
        contact.created_at = now;
        contact.updated_at = now;
        
        // Add the contact
        const savedContact = await this.contactService.create(contact);
        results.push(savedContact);
      } catch (error) {
        logger.error(`Error processing contact`, { index: i + 1, error: error.message });
        // Continue with the next contact
      }
    }
    
    return results;
  }
}

export default ContactImportAgent;
