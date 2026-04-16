// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * macOS Contacts Bridge (AppleScript)
 * Native bridge for interacting with macOS Contacts app
 * Uses AppleScript for macOS Contacts access
 */

import { logger } from '../../../utils/logger';
import * as AppleScriptTemplates from './AppleScriptTemplates';
import {
  executeAppleScript,
  escapeAppleScriptString,
} from './helpers/applescript-executor';
import { parseAppleScriptContacts } from './helpers/contact-parser';
import {
  buildEmailScript,
  buildPhoneScript,
  buildFieldUpdateCommands,
  buildContactMethodUpdateCommands,
} from './helpers/script-builders';

export interface MacContact {
  identifier: string;
  givenName?: string;
  familyName?: string;
  middleName?: string;
  organizationName?: string;
  jobTitle?: string;
  departmentName?: string;
  emailAddresses?: Array<{
    label: string;
    value: string;
  }>;
  phoneNumbers?: Array<{
    label: string;
    value: string;
  }>;
  postalAddresses?: Array<{
    label: string;
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  }>;
  urlAddresses?: Array<{
    label: string;
    value: string;
  }>;
  birthday?: Date;
  note?: string;
  imageData?: Buffer;
  creationDate?: Date;
  modificationDate?: Date;
}

export interface ContactsPermission {
  status: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
  canRequest: boolean;
}

export class MacContactsBridge {
  private contactsModule: any = null;
  private initialized: boolean = false;

  constructor() {
    if (process.platform !== 'darwin') {
      logger.warn('MacContactsBridge is only available on macOS');
    }
  }

  /**
   * Initialize the contacts bridge
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    if (process.platform !== 'darwin') {
      throw new Error('macOS Contacts bridge is only available on macOS');
    }

    try {
      // Try to load node-mac-contacts (if installed)
      // This is a native module that would need to be added to package.json
      // For now, we'll use a placeholder
      // this.contactsModule = require('node-mac-contacts');

      this.initialized = true;
      logger.info('MacContactsBridge initialized');
    } catch (error) {
      logger.error('Failed to initialize MacContactsBridge:', error as Error);
      throw new Error(
        'Failed to initialize macOS Contacts bridge. Ensure native module is installed.'
      );
    }
  }

  /**
   * Check permission status for Contacts access
   * Uses AppleScript to test if we can access Contacts
   */
  async getPermissionStatus(): Promise<ContactsPermission> {
    if (process.platform !== 'darwin') {
      return {
        status: 'denied',
        canRequest: false,
      };
    }

    try {
      // Try to access Contacts silently (no UI prompt)
      // If we can count contacts, we have permission
      const { stdout } = await executeAppleScript(
        AppleScriptTemplates.PERMISSION_CHECK_SCRIPT
      );
      const result = stdout.trim();

      logger.debug('Permission status check result:', { result });

      if (result === 'authorized') {
        return {
          status: 'authorized',
          canRequest: false, // Already authorized
        };
      } else if (result === 'denied') {
        return {
          status: 'denied',
          canRequest: true, // Can request again
        };
      } else {
        return {
          status: 'notDetermined',
          canRequest: true,
        };
      }
    } catch (error) {
      logger.error('Failed to check contacts permission:', error as Error);
      return {
        status: 'notDetermined',
        canRequest: true,
      };
    }
  }

  /**
   * Request permission to access Contacts
   * Uses AppleScript to trigger macOS Contacts access which prompts for permission
   */

  async requestPermission(): Promise<boolean> {
    if (process.platform !== 'darwin') {
      return false;
    }

    try {
      logger.info('Requesting contacts permission via AppleScript...');
      logger.debug('Executing AppleScript for permission request');

      const { stdout, stderr } = await executeAppleScript(
        AppleScriptTemplates.PERMISSION_REQUEST_SCRIPT
      );

      logger.info('AppleScript execution complete', {
        stdout: stdout.trim(),
        stderr: stderr || 'none',
        hasStdout: !!stdout,
        hasStderr: !!stderr,
      });

      if (stderr) {
        logger.warn('AppleScript stderr:', { stderr });
      }

      const result = stdout.trim();
      logger.info('Permission request raw result:', {
        result,
        length: result.length,
      });

      // Check if we got authorization (result starts with "authorized:")
      if (result.startsWith('authorized:')) {
        const contactCount = result.split(':')[1];
        logger.info('Contacts access granted', { contactCount });
        return true;
      } else if (result.startsWith('error:')) {
        const errorDetails = result.substring(6); // Remove "error:" prefix
        logger.error('AppleScript error details:', { errorDetails });

        // Check if it's a permission denial
        if (
          errorDetails.includes('not allowed') ||
          errorDetails.includes('permission') ||
          errorDetails.includes('-1743') || // errAEEventNotPermitted
          errorDetails.includes('-600')
        ) {
          // procNotFound
          logger.warn('User denied Contacts permission or app not authorized');
          return false;
        }

        logger.error('Unexpected AppleScript error:', { errorDetails });
        return false;
      } else {
        logger.error('Unexpected permission result format:', {
          result,
          stderr,
        });
        return false;
      }
    } catch (error: any) {
      logger.error('Failed to request contacts permission:', {
        error: error.message,
        stderr: error.stderr,
        stdout: error.stdout,
        code: error.code,
      });
      return false;
    }
  }

  /**
   * Get all contacts from macOS Contacts app
   * Uses AppleScript to fetch contact data in JSON format for easier parsing
   */
  async getAllContacts(): Promise<MacContact[]> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      logger.info(
        'Fetching all contacts from macOS Contacts via AppleScript...'
      );

      const { stdout, stderr } = await executeAppleScript(
        AppleScriptTemplates.GET_ALL_CONTACTS_SCRIPT,
        {
          timeout: 60000, // 60 second timeout for large contact lists
          maxBuffer: 10 * 1024 * 1024, // 10MB buffer
        }
      );

      if (stderr) {
        logger.warn('AppleScript stderr while fetching contacts:', { stderr });
      }

      // Parse the AppleScript output
      const contacts = parseAppleScriptContacts(stdout);

      logger.info(`Fetched ${contacts.length} contacts from macOS Contacts`);

      return contacts;
    } catch (error) {
      logger.error('Failed to get contacts:', error as Error);
      throw error;
    }
  }

  /**
   * Get contact by identifier
   * Uses AppleScript to fetch a single contact by Apple identifier
   */
  async getContactById(identifier: string): Promise<MacContact | null> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      logger.info('Fetching contact by ID:', { identifier });

      // Escape identifier to prevent injection
      const escapedId = escapeAppleScriptString(identifier);
      const script = AppleScriptTemplates.buildGetContactByIdScript(escapedId);

      const { stdout, stderr } = await executeAppleScript(script);

      if (stderr) {
        logger.warn('AppleScript stderr while fetching contact by ID:', {
          stderr,
        });
      }

      const result = stdout.trim();

      // Check for error
      if (result.startsWith('ERROR:')) {
        const errorMsg = result.substring(6);
        if (errorMsg.includes("Can't get person id")) {
          logger.info(`Contact not found with ID: ${identifier}`);
          return null;
        }
        throw new Error(`AppleScript error: ${errorMsg}`);
      }

      // Parse the result (single line)
      const contacts = parseAppleScriptContacts(result);

      if (contacts.length === 0) {
        return null;
      }

      logger.info(`Fetched contact ${identifier} from macOS Contacts`);
      return contacts[0];
    } catch (error) {
      logger.error('Failed to get contact by ID:', error as Error);
      return null;
    }
  }

  /**
   * Create new contact in macOS Contacts
   * Uses AppleScript to create a contact with all provided fields
   */
  // eslint-disable-next-line complexity
  async createContact(contact: Partial<MacContact>): Promise<MacContact> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      logger.info('Creating contact in macOS Contacts:', contact);

      // Build AppleScript for contact creation
      const nameFields: string[] = [];
      if (contact.givenName) {
        nameFields.push(
          `first name:"${escapeAppleScriptString(contact.givenName)}"`
        );
      }
      if (contact.familyName) {
        nameFields.push(
          `last name:"${escapeAppleScriptString(contact.familyName)}"`
        );
      }
      if (contact.middleName) {
        nameFields.push(
          `middle name:"${escapeAppleScriptString(contact.middleName)}"`
        );
      }
      if (contact.organizationName) {
        nameFields.push(
          `organization:"${escapeAppleScriptString(contact.organizationName)}"`
        );
      }
      if (contact.jobTitle) {
        nameFields.push(
          `job title:"${escapeAppleScriptString(contact.jobTitle)}"`
        );
      }
      if (contact.departmentName) {
        nameFields.push(
          `department:"${escapeAppleScriptString(contact.departmentName)}"`
        );
      }
      if (contact.note) {
        nameFields.push(`note:"${escapeAppleScriptString(contact.note)}"`);
      }

      const properties =
        nameFields.length > 0
          ? `with properties {${nameFields.join(', ')}}`
          : '';

      const emailScript = buildEmailScript(contact.emailAddresses || []);
      const phoneScript = buildPhoneScript(contact.phoneNumbers || []);

      const script = AppleScriptTemplates.buildCreateContactScript(
        properties,
        emailScript,
        phoneScript
      );

      const { stdout, stderr } = await executeAppleScript(script, {
        timeout: 30000,
      });

      if (stderr) {
        logger.warn('AppleScript stderr during contact creation:', { stderr });
      }

      const newContactId = stdout.trim();

      if (!newContactId) {
        throw new Error('Failed to create contact - no ID returned');
      }

      logger.info('Contact created successfully:', { id: newContactId });

      // Fetch the created contact to return complete data
      const createdContact = await this.getContactById(newContactId);

      if (!createdContact) {
        throw new Error('Failed to fetch created contact');
      }

      return createdContact;
    } catch (error) {
      logger.error('Failed to create contact:', error as Error);
      throw error;
    }
  }

  /**
   * Update existing contact in macOS Contacts
   * Uses AppleScript to update contact fields
   * Strategy: Full replacement for contact methods (emails/phones)
   */
  async updateContact(
    identifier: string,
    updates: Partial<MacContact>
  ): Promise<MacContact> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      logger.info('Updating contact in macOS Contacts:', {
        identifier,
        updates,
      });

      // Verify contact exists
      const existing = await this.getContactById(identifier);
      if (!existing) {
        throw new Error(`Contact not found with ID: ${identifier}`);
      }

      // Build update commands
      const updateCommands = [
        ...buildFieldUpdateCommands(updates),
        ...buildContactMethodUpdateCommands(updates),
      ];

      if (updateCommands.length === 0) {
        logger.info('No updates to apply');
        return existing;
      }

      const escapedId = escapeAppleScriptString(identifier);
      const script = AppleScriptTemplates.buildUpdateContactScript(
        escapedId,
        updateCommands
      );

      const { stdout, stderr } = await executeAppleScript(script, {
        timeout: 30000,
      });

      if (stderr) {
        logger.warn('AppleScript stderr during contact update:', { stderr });
      }

      logger.info('Contact updated successfully:', { id: stdout.trim() });

      // Fetch updated contact
      const updatedContact = await this.getContactById(identifier);
      if (!updatedContact) {
        throw new Error('Failed to fetch updated contact');
      }

      return updatedContact;
    } catch (error) {
      logger.error('Failed to update contact:', error as Error);
      throw error;
    }
  }

  /**
   * Delete contact from macOS Contacts
   * Uses AppleScript to permanently delete a contact
   * WARNING: This operation is irreversible
   */
  async deleteContact(identifier: string): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      logger.info('Deleting contact from macOS Contacts:', { identifier });

      // Verify contact exists before deletion (safety check)
      const existing = await this.getContactById(identifier);
      if (!existing) {
        logger.warn(
          `Contact not found with ID: ${identifier}, skipping deletion`
        );
        return;
      }

      const escapedId = escapeAppleScriptString(identifier);
      const script = AppleScriptTemplates.buildDeleteContactScript(escapedId);

      const { stdout, stderr } = await executeAppleScript(script, {
        timeout: 30000,
      });

      if (stderr) {
        logger.warn('AppleScript stderr during contact deletion:', { stderr });
      }

      const result = stdout.trim();

      if (result.startsWith('ERROR:')) {
        const errorMsg = result.substring(6);
        throw new Error(`AppleScript error: ${errorMsg}`);
      }

      logger.info('Contact deleted successfully:', { id: identifier });
    } catch (error) {
      logger.error('Failed to delete contact:', error as Error);
      throw error;
    }
  }

  /**
   * Get contacts modified since a given date
   * TODO: Implement delta sync using CNChangeHistoryFetchRequest
   */
  async getContactsModifiedSince(date: Date): Promise<MacContact[]> {
    if (!this.initialized) await this.initialize();
    logger.info('Fetching contacts modified since:', {
      date: date.toISOString(),
    });
    return [];
  }

  /**
   * Search contacts by query
   * TODO: Implement contact search using CNContactFetchRequest with predicate
   */
  async searchContacts(query: string): Promise<MacContact[]> {
    if (!this.initialized) await this.initialize();
    logger.info('Searching contacts:', { query });
    return [];
  }

  /**
   * Get contact image
   * TODO: Implement image fetch using CNContact.imageData
   */
  async getContactImage(identifier: string): Promise<Buffer | null> {
    if (!this.initialized) await this.initialize();
    logger.info('Fetching contact image:', { identifier });
    return null;
  }

  /**
   * Set contact image
   * TODO: Implement image update using CNMutableContact.imageData
   */
  async setContactImage(identifier: string, _imageData: Buffer): Promise<void> {
    if (!this.initialized) await this.initialize();
    logger.info('Setting contact image:', { identifier });
    throw new Error('Not implemented');
  }

  /**
   * Check if contacts bridge is available
   */
  isAvailable(): boolean {
    return process.platform === 'darwin';
  }
}

// Singleton instance
let bridgeInstance: MacContactsBridge | null = null;

export function getMacContactsBridge(): MacContactsBridge {
  if (!bridgeInstance) {
    bridgeInstance = new MacContactsBridge();
  }
  return bridgeInstance;
}
