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
import { 
  validateContact, 
  validateCSVData, 
  validateFileUpload,
  validateAndFormatPhone,
  formatToPascalCase,
  logValidationResult 
} from '../../utils/validation.js';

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
      // Validate file before processing
      const fileStats = await fs.stat(filePath);
      const fileValidation = validateFileUpload({
        name: filePath,
        size: fileStats.size,
        type: extname(filePath).substring(1)
      });
      
      if (!fileValidation.isValid) {
        throw new Error(`File validation failed: ${fileValidation.errors.join('; ')}`);
      }
      
      if (fileValidation.warnings.length > 0) {
        logger.warn('File validation warnings:', fileValidation.warnings);
      }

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

      this._updateProgress(20, `Found ${records.length} records in CSV`);
      
      // Validate CSV data for security issues
      this._updateProgress(25, 'Validating CSV data for security...');
      const csvValidation = validateCSVData(records);
      
      if (!csvValidation.isValid) {
        throw new Error(`CSV validation failed: ${csvValidation.errors.join('; ')}`);
      }
      
      if (csvValidation.warnings.length > 0) {
        logger.warn('CSV validation warnings:', csvValidation.warnings);
      }
      
      this._updateProgress(30, `Validated ${records.length} records in CSV`);
      
      // Use sanitized data
      return csvValidation.sanitizedValue || records;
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
   * Normalize and format field names using centralized validation utilities
   * @param {Object} rawContact - Raw contact data from CSV/VCF
   * @returns {Promise<Object>} - Normalized contact with proper formatting
   * @private
   */
  async _normalizeFieldNames(rawContact) {
    if (!rawContact || typeof rawContact !== 'object') {
      return {};
    }

    // Create a normalized contact object with proper field mapping
    const normalizedContact = {};
    const unmappedFields = {};
    
    this._updateProgress(35, 'Normalizing and formatting contact fields...');

    // First, try AI-enhanced normalization if available
    const aiEnhancedContact = await this.useAIForFieldNormalization(rawContact);
    const sourceContact = aiEnhancedContact || rawContact;

    // Apply rule-based normalization
    const ruleBasedContact = this._normalizeFieldNamesRuleBased(sourceContact);

    // Apply formatting and validation to normalized fields
    Object.entries(ruleBasedContact).forEach(([key, value]) => {
      if (value && typeof value === 'string' && value.trim()) {
        const trimmedValue = value.trim();
        
        switch (key) {
          case 'first_name':
          case 'last_name':
            // Format names to Pascal Case
            normalizedContact[key] = formatToPascalCase(trimmedValue);
            break;
            
          case 'company':
          case 'job_title':
            // Format company and job title to Pascal Case
            normalizedContact[key] = formatToPascalCase(trimmedValue);
            break;
            
          case 'phone':
            // Format phone number to international standard
            try {
              const phoneResult = validateAndFormatPhone(trimmedValue);
              if (phoneResult.isValid) {
                normalizedContact[key] = phoneResult.sanitizedValue;
                if (phoneResult.warnings.length > 0) {
                  logger.info(`Phone formatting warnings for contact:`, {
                    original: trimmedValue,
                    formatted: phoneResult.sanitizedValue,
                    warnings: phoneResult.warnings
                  });
                }
              } else {
                // Keep original if formatting fails but log the issue
                normalizedContact[key] = trimmedValue;
                logger.warn(`Phone validation failed:`, {
                  phone: trimmedValue,
                  errors: phoneResult.errors
                });
              }
            } catch (error) {
              normalizedContact[key] = trimmedValue;
              logger.error(`Phone formatting error:`, { 
                phone: trimmedValue, 
                error: error.message 
              });
            }
            break;
            
          case 'email':
            // Keep email lowercase (validation will handle this)
            normalizedContact[key] = trimmedValue.toLowerCase();
            break;
            
          default:
            // For other fields, just trim and keep as-is
            normalizedContact[key] = trimmedValue;
            break;
        }
      } else if (key in ruleBasedContact) {
        // Preserve null/empty values for valid fields
        normalizedContact[key] = value;
      } else {
        // Track unmapped fields
        unmappedFields[key] = value;
      }
    });

    // Add unmapped fields to notes if they contain useful information
    const unmappedEntries = Object.entries(unmappedFields).filter(([_, value]) => 
      value && typeof value === 'string' && value.trim()
    );
    
    if (unmappedEntries.length > 0) {
      const unmappedInfo = unmappedEntries
        .map(([key, value]) => `${key}: ${value}`)
        .join('\n');
        
      if (normalizedContact.notes) {
        normalizedContact.notes += `\n\nImported fields:\n${unmappedInfo}`;
      } else {
        normalizedContact.notes = `Imported fields:\n${unmappedInfo}`;
      }
      
      logger.info(`Added unmapped fields to notes:`, {
        contactName: `${normalizedContact.first_name || ''} ${normalizedContact.last_name || ''}`.trim(),
        unmappedCount: unmappedEntries.length
      });
    }

    return normalizedContact;
  }

  /**
   * Rule-based field normalization for common CSV formats
   * @param {Object} rawContact - Raw contact data
   * @returns {Object} - Contact with normalized field names
   * @private
   */
  _normalizeFieldNamesRuleBased(rawContact) {
    const normalizedContact = {};

    // Enhanced field mapping for common formats
    const fieldMappings = {
      // Standard name mappings
      'first name': 'first_name',
      'first_name': 'first_name',
      'firstname': 'first_name',
      'given name': 'first_name',
      'forename': 'first_name',
      
      'last name': 'last_name', 
      'last_name': 'last_name',
      'lastname': 'last_name',
      'surname': 'last_name',
      'family name': 'last_name',
      
      // Email mappings
      'email': 'email',
      'email address': 'email',
      'e-mail': 'email',
      'email 1': 'email',
      'primary email': 'email',
      'work email': 'email',
      'business email': 'email',
      
      // Phone mappings  
      'phone': 'phone',
      'phone number': 'phone',
      'business phone': 'phone',
      'work phone': 'phone',
      'office phone': 'phone',
      'phone 1': 'phone',
      'primary phone': 'phone',
      'tel': 'phone',
      'telephone': 'phone',
      
      // Company mappings
      'company': 'company',
      'organization': 'company',
      'employer': 'company',
      'workplace': 'company',
      'business': 'company',
      'company name': 'company',
      'organization name': 'company',
      
      // Job title mappings
      'job title': 'job_title',
      'title': 'job_title',
      'position': 'job_title',
      'role': 'job_title',
      'occupation': 'job_title',
      'department': 'job_title',
      
      // Notes mappings
      'notes': 'notes',
      'note': 'notes',
      'description': 'notes',
      'comments': 'notes',
      'remarks': 'notes',
      'memo': 'notes',
      
      // Social/Web mappings
      'linkedin': 'linkedin',
      'linkedin url': 'linkedin', 
      'linkedin profile': 'linkedin',
      'twitter': 'twitter',
      'website': 'website',
      'web page': 'website',
      'url': 'website',
      'homepage': 'website'
    };

    // Apply field mappings
    Object.entries(rawContact).forEach(([key, value]) => {
      const normalizedKey = key.toLowerCase().trim();
      const mappedField = fieldMappings[normalizedKey];
      
      if (mappedField) {
        // Use the mapped field name
        normalizedContact[mappedField] = value;
      } else {
        // Keep unmapped fields for potential notes inclusion
        normalizedContact[key] = value;
      }
    });

    return normalizedContact;
  }

  /**
   * Enhanced contact validation using centralized validation utilities
   * @param {Object} contact - Contact data to validate and format
   * @returns {Object} - Validated and formatted contact data
   * @throws {Error} - If validation fails
   * @private
   */
  _validateContact(contact) {
    try {
      // Use the centralized contact validation utility
      const validationResult = validateContact(contact);
      
      // Log validation result for security monitoring
      logValidationResult(validationResult, `Contact import validation - ${contact.first_name || ''} ${contact.last_name || ''}`);
      
      if (!validationResult.isValid) {
        throw new Error(`Contact validation failed: ${validationResult.errors.join('; ')}`);
      }
      
      if (validationResult.warnings.length > 0) {
        logger.warn('Contact validation warnings:', {
          contact: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
          warnings: validationResult.warnings
        });
      }
      
      // Return sanitized and formatted contact data
      return validationResult.sanitizedValue;
    } catch (error) {
      logger.error('Contact validation error:', {
        contact: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Use AI for enhanced field normalization (optional feature)
   * @param {Object} rawContact - Raw contact data
   * @returns {Promise<Object|null>} - AI-normalized contact or null if unavailable
   * @private
   */
  async useAIForFieldNormalization(rawContact) {
    // If local AI is not available, return null to fallback to rule-based approach
    if (!this.transformersService || !this.transformersService.initialized) {
      return null;
    }

    try {
      // Prepare the prompt for the model
      const prompt = `
I need to map the following contact fields to a standardized format.
Here's the raw contact data:
\`\`\`
${JSON.stringify(rawContact, null, 2)}
\`\`\`

Please map these fields to our standard format with these exact field names:
- first_name
- last_name
- email
- phone
- company
- job_title
- notes
- linkedin
- twitter
- website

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

      logger.info('AI-enhanced field normalization completed:', {
        originalFields: Object.keys(rawContact).length,
        normalizedFields: Object.keys(normalizedContact).length
      });

      return normalizedContact;
    } catch (error) {
      logger.error('Error using AI for field normalization:', { error: error.message });
      // Return null to fall back to rule-based approach on error
      return null;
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
      validationErrors: []
    };

    for (let i = 0; i < contactsData.length; i++) {
      try {
        // Normalize the contact fields
        const normalizedContact = await this._normalizeFieldNames(
          contactsData[i]
        );

        // Validate and sanitize contact data
        const validatedContact = this._validateContact(normalizedContact);

        // Save validated contact to database
        await this.contactService.addContact(validatedContact);

        results.imported++;
      } catch (error) {
        logger.error(`Error processing contact ${i + 1}:`, { error: error.message });
        results.failed++;
        results.validationErrors.push({
          row: i + 1,
          error: error.message,
          data: contactsData[i]
        });
      }

      // Update progress
      const progressPercent = 40 + Math.floor((i / contactsData.length) * 50);
      this._updateProgress(
        progressPercent,
        `Processed ${i + 1} of ${contactsData.length} contacts...`
      );
    }

    // Log validation summary
    if (results.validationErrors.length > 0) {
      logger.warn('Contact import completed with validation errors:', {
        imported: results.imported,
        failed: results.failed,
        errors: results.validationErrors.slice(0, 10) // Log first 10 errors
      });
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
