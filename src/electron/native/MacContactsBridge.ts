/**
 * macOS Contacts Bridge
 * Native bridge for interacting with macOS Contacts app
 * Uses AppleScript for macOS Contacts access
 */

import { logger } from '../../utils/logger';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const execFileAsync = promisify(execFile);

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
   * Execute AppleScript securely using temporary file
   * Prevents command injection by avoiding shell interpolation
   */
  private async executeAppleScript(
    script: string,
    options?: { timeout?: number; maxBuffer?: number }
  ): Promise<{ stdout: string; stderr: string }> {
    const tmpFile = join(tmpdir(), `personalflow-${Date.now()}-${Math.random().toString(36).substring(2, 9)}.scpt`);

    try {
      // Write script to temporary file
      await writeFile(tmpFile, script, 'utf-8');

      // Execute using execFile (no shell interpolation - secure)
      const { stdout, stderr } = await execFileAsync('osascript', [tmpFile], {
        timeout: options?.timeout || 30000, // 30 second default timeout
        maxBuffer: options?.maxBuffer || 10 * 1024 * 1024, // 10MB default
      });

      return { stdout, stderr };
    } finally {
      // Always cleanup temp file
      try {
        await unlink(tmpFile);
      } catch (err) {
        logger.debug('Failed to cleanup temp AppleScript file:', { tmpFile, error: err });
      }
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
      const script = `
        tell application "Contacts"
          try
            set contactCount to count of people
            return "authorized"
          on error errMsg
            if errMsg contains "not allowed" or errMsg contains "permission" then
              return "denied"
            else if errMsg contains "not running" then
              return "notDetermined"
            else
              return "notDetermined"
            end if
          end try
        end tell
      `;

      const { stdout } = await this.executeAppleScript(script);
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
  // eslint-disable-next-line complexity
  async requestPermission(): Promise<boolean> {
    if (process.platform !== 'darwin') {
      return false;
    }

    try {
      logger.info('Requesting contacts permission via AppleScript...');

      // AppleScript to access Contacts app and trigger permission prompt
      // Simply trying to count contacts will trigger the permission dialog
      const script = `
        tell application "Contacts"
          try
            set contactCount to count of people
            return "authorized:" & contactCount
          on error errMsg number errNum
            return "error:" & errMsg & ":" & errNum
          end try
        end tell
      `;

      logger.debug('Executing AppleScript for permission request');

      const { stdout, stderr } = await this.executeAppleScript(script);

      logger.info('AppleScript execution complete', {
        stdout: stdout.trim(),
        stderr: stderr || 'none',
        hasStdout: !!stdout,
        hasStderr: !!stderr
      });

      if (stderr) {
        logger.warn('AppleScript stderr:', { stderr });
      }

      const result = stdout.trim();
      logger.info('Permission request raw result:', { result, length: result.length });

      // Check if we got authorization (result starts with "authorized:")
      if (result.startsWith('authorized:')) {
        const contactCount = result.split(':')[1];
        logger.info('Contacts access granted', { contactCount });
        return true;
      } else if (result.startsWith('error:')) {
        const errorDetails = result.substring(6); // Remove "error:" prefix
        logger.error('AppleScript error details:', { errorDetails });

        // Check if it's a permission denial
        if (errorDetails.includes('not allowed') ||
            errorDetails.includes('permission') ||
            errorDetails.includes('-1743') || // errAEEventNotPermitted
            errorDetails.includes('-600')) {    // procNotFound
          logger.warn('User denied Contacts permission or app not authorized');
          return false;
        }

        logger.error('Unexpected AppleScript error:', { errorDetails });
        return false;
      } else {
        logger.error('Unexpected permission result format:', { result, stderr });
        return false;
      }
    } catch (error: any) {
      logger.error('Failed to request contacts permission:', {
        error: error.message,
        stderr: error.stderr,
        stdout: error.stdout,
        code: error.code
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
      logger.info('Fetching all contacts from macOS Contacts via AppleScript...');

      // AppleScript to get contacts and output as delimited format
      // Using pipe delimiter (|) which is unlikely to appear in contact data
      const script = `
        tell application "Contacts"
          set allPeople to every person
          set output to ""

          repeat with aPerson in allPeople
            set contactLine to ""

            -- Add ID (required)
            set contactLine to contactLine & id of aPerson & "|"

            -- Add names (handle missing values)
            if first name of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & first name of aPerson & "|"
            end if

            if last name of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & last name of aPerson & "|"
            end if

            if middle name of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & middle name of aPerson & "|"
            end if

            -- Add organization details
            if organization of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & organization of aPerson & "|"
            end if

            if job title of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & job title of aPerson & "|"
            end if

            if department of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & department of aPerson & "|"
            end if

            -- Add note
            if note of aPerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & note of aPerson & "|"
            end if

            -- Add emails (comma-separated)
            set emailStr to ""
            repeat with anEmail in emails of aPerson
              if emailStr is not "" then set emailStr to emailStr & ","
              set emailStr to emailStr & (label of anEmail & ":" & value of anEmail)
            end repeat
            set contactLine to contactLine & emailStr & "|"

            -- Add phones (comma-separated)
            set phoneStr to ""
            repeat with aPhone in phones of aPerson
              if phoneStr is not "" then set phoneStr to phoneStr & ","
              set phoneStr to phoneStr & (label of aPhone & ":" & value of aPhone)
            end repeat
            set contactLine to contactLine & phoneStr

            -- Add to output with newline
            if output is not "" then set output to output & "\\n"
            set output to output & contactLine
          end repeat

          return output
        end tell
      `;

      const { stdout, stderr } = await this.executeAppleScript(script, {
        timeout: 60000, // 60 second timeout for large contact lists
        maxBuffer: 10 * 1024 * 1024 // 10MB buffer
      });

      if (stderr) {
        logger.warn('AppleScript stderr while fetching contacts:', { stderr });
      }

      // Parse the AppleScript output
      const contacts = this.parseAppleScriptContacts(stdout);

      logger.info(`Fetched ${contacts.length} contacts from macOS Contacts`);

      return contacts;
    } catch (error) {
      logger.error('Failed to get contacts:', error as Error);
      throw error;
    }
  }

  /**
   * Escape strings for safe use in AppleScript
   * Prevents script injection by escaping quotes and backslashes
   */
  private escapeAppleScriptString(str: string): string {
    if (!str) return '';
    return str
      .replace(/\\/g, '\\\\')  // Escape backslashes first
      .replace(/"/g, '\\"')    // Escape double quotes
      .replace(/\n/g, '\\n')   // Escape newlines
      .replace(/\r/g, '\\r');  // Escape carriage returns
  }

  /**
   * Build AppleScript commands for adding emails to a contact
   */
  private buildEmailScript(emails: Array<{ label: string; value: string }>): string {
    if (!emails || emails.length === 0) return '';

    return emails.map(email => {
      const label = this.escapeAppleScriptString(email.label || 'work');
      const value = this.escapeAppleScriptString(email.value);
      return `      make new email at end of emails of newPerson with properties {label:"${label}", value:"${value}"}`;
    }).join('\n');
  }

  /**
   * Build AppleScript commands for adding phones to a contact
   */
  private buildPhoneScript(phones: Array<{ label: string; value: string }>): string {
    if (!phones || phones.length === 0) return '';

    return phones.map(phone => {
      const label = this.escapeAppleScriptString(phone.label || 'work');
      const value = this.escapeAppleScriptString(phone.value);
      return `      make new phone at end of phones of newPerson with properties {label:"${label}", value:"${value}"}`;
    }).join('\n');
  }

  /**
   * Parse AppleScript contact output into MacContact objects
   * Format: id|firstName|lastName|middleName|org|title|dept|note|emails|phones
   * Each field separated by |, emails/phones are comma-separated label:value pairs
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  private parseAppleScriptContacts(output: string): MacContact[] {
    try {
      if (!output || output.trim() === '') {
        logger.debug('No contact data to parse');
        return [];
      }

      const contacts: MacContact[] = [];
      const lines = output.split('\\n').filter(line => line.trim() !== '');

      logger.debug(`Parsing ${lines.length} contact lines`);

      // eslint-disable max-depth
      for (const line of lines) {
        try {
          const parts = line.split('|');

          if (parts.length < 10) {
            logger.warn('Invalid contact line format (expected 10 fields):', { line, parts: parts.length });
            continue;
          }

          // Parse emails
          const emailAddresses: Array<{ label: string; value: string }> = [];
          if (parts[8]) {
            const emailPairs = parts[8].split(',');
            for (const pair of emailPairs) {
              const [label, value] = pair.split(':');
              if (label && value) {
                emailAddresses.push({ label: label.trim(), value: value.trim() });
              }
            }
          }

          // Parse phones
          const phoneNumbers: Array<{ label: string; value: string }> = [];
          if (parts[9]) {
            const phonePairs = parts[9].split(',');
            for (const pair of phonePairs) {
              const [label, value] = pair.split(':');
              if (label && value) {
                phoneNumbers.push({ label: label.trim(), value: value.trim() });
              }
            }
          }

          const contact: MacContact = {
            identifier: parts[0],
            givenName: parts[1] || undefined,
            familyName: parts[2] || undefined,
            middleName: parts[3] || undefined,
            organizationName: parts[4] || undefined,
            jobTitle: parts[5] || undefined,
            departmentName: parts[6] || undefined,
            note: parts[7] || undefined,
            emailAddresses: emailAddresses.length > 0 ? emailAddresses : undefined,
            phoneNumbers: phoneNumbers.length > 0 ? phoneNumbers : undefined,
          };

          contacts.push(contact);
        } catch (lineError) {
          logger.warn('Failed to parse contact line:', { line, error: lineError });
          // Continue processing other contacts
        }
      }
      // eslint-enable max-depth

      return contacts;
    } catch (error) {
      logger.error('Failed to parse AppleScript contacts:', error as Error);
      return [];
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
      const escapedId = this.escapeAppleScriptString(identifier);

      // AppleScript to get single contact by ID
      const script = `
        tell application "Contacts"
          try
            set thePerson to person id "${escapedId}"
            set contactLine to ""

            -- Add ID (required)
            set contactLine to contactLine & id of thePerson & "|"

            -- Add names (handle missing values)
            if first name of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & first name of thePerson & "|"
            end if

            if last name of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & last name of thePerson & "|"
            end if

            if middle name of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & middle name of thePerson & "|"
            end if

            -- Add organization details
            if organization of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & organization of thePerson & "|"
            end if

            if job title of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & job title of thePerson & "|"
            end if

            if department of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & department of thePerson & "|"
            end if

            -- Add note
            if note of thePerson is missing value then
              set contactLine to contactLine & "|"
            else
              set contactLine to contactLine & note of thePerson & "|"
            end if

            -- Add emails (comma-separated)
            set emailStr to ""
            repeat with anEmail in emails of thePerson
              if emailStr is not "" then set emailStr to emailStr & ","
              set emailStr to emailStr & (label of anEmail & ":" & value of anEmail)
            end repeat
            set contactLine to contactLine & emailStr & "|"

            -- Add phones (comma-separated)
            set phoneStr to ""
            repeat with aPhone in phones of thePerson
              if phoneStr is not "" then set phoneStr to phoneStr & ","
              set phoneStr to phoneStr & (label of aPhone & ":" & value of aPhone)
            end repeat
            set contactLine to contactLine & phoneStr

            return contactLine
          on error errMsg
            return "ERROR:" & errMsg
          end try
        end tell
      `;

      const { stdout, stderr } = await this.executeAppleScript(script);

      if (stderr) {
        logger.warn('AppleScript stderr while fetching contact by ID:', { stderr });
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
      const contacts = this.parseAppleScriptContacts(result);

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
        nameFields.push(`first name:"${this.escapeAppleScriptString(contact.givenName)}"`);
      }
      if (contact.familyName) {
        nameFields.push(`last name:"${this.escapeAppleScriptString(contact.familyName)}"`);
      }
      if (contact.middleName) {
        nameFields.push(`middle name:"${this.escapeAppleScriptString(contact.middleName)}"`);
      }
      if (contact.organizationName) {
        nameFields.push(`organization:"${this.escapeAppleScriptString(contact.organizationName)}"`);
      }
      if (contact.jobTitle) {
        nameFields.push(`job title:"${this.escapeAppleScriptString(contact.jobTitle)}"`);
      }
      if (contact.departmentName) {
        nameFields.push(`department:"${this.escapeAppleScriptString(contact.departmentName)}"`);
      }
      if (contact.note) {
        nameFields.push(`note:"${this.escapeAppleScriptString(contact.note)}"`);
      }

      const properties = nameFields.length > 0 ? `with properties {${nameFields.join(', ')}}` : '';

      const emailScript = this.buildEmailScript(contact.emailAddresses || []);
      const phoneScript = this.buildPhoneScript(contact.phoneNumbers || []);

      const script = `
        tell application "Contacts"
          set newPerson to make new person ${properties}
${emailScript}
${phoneScript}
          save
          return id of newPerson
        end tell
      `;

      const { stdout, stderr } = await this.executeAppleScript(script, {
        timeout: 30000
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
  // eslint-disable-next-line complexity, max-lines-per-function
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

      const escapedId = this.escapeAppleScriptString(identifier);

      // Build update commands
      const updateCommands: string[] = [];

      if (updates.givenName !== undefined) {
        updateCommands.push(`set first name of thePerson to "${this.escapeAppleScriptString(updates.givenName)}"`);
      }
      if (updates.familyName !== undefined) {
        updateCommands.push(`set last name of thePerson to "${this.escapeAppleScriptString(updates.familyName)}"`);
      }
      if (updates.middleName !== undefined) {
        updateCommands.push(`set middle name of thePerson to "${this.escapeAppleScriptString(updates.middleName)}"`);
      }
      if (updates.organizationName !== undefined) {
        updateCommands.push(`set organization of thePerson to "${this.escapeAppleScriptString(updates.organizationName)}"`);
      }
      if (updates.jobTitle !== undefined) {
        updateCommands.push(`set job title of thePerson to "${this.escapeAppleScriptString(updates.jobTitle)}"`);
      }
      if (updates.departmentName !== undefined) {
        updateCommands.push(`set department of thePerson to "${this.escapeAppleScriptString(updates.departmentName)}"`);
      }
      if (updates.note !== undefined) {
        updateCommands.push(`set note of thePerson to "${this.escapeAppleScriptString(updates.note)}"`);
      }

      // Handle emails - full replacement strategy
      if (updates.emailAddresses !== undefined) {
        updateCommands.push('delete every email of thePerson');
        if (updates.emailAddresses.length > 0) {
          for (const email of updates.emailAddresses) {
            const label = this.escapeAppleScriptString(email.label || 'work');
            const value = this.escapeAppleScriptString(email.value);
            updateCommands.push(`make new email at end of emails of thePerson with properties {label:"${label}", value:"${value}"}`);
          }
        }
      }

      // Handle phones - full replacement strategy
      if (updates.phoneNumbers !== undefined) {
        updateCommands.push('delete every phone of thePerson');
        if (updates.phoneNumbers.length > 0) {
          for (const phone of updates.phoneNumbers) {
            const label = this.escapeAppleScriptString(phone.label || 'work');
            const value = this.escapeAppleScriptString(phone.value);
            updateCommands.push(`make new phone at end of phones of thePerson with properties {label:"${label}", value:"${value}"}`);
          }
        }
      }

      if (updateCommands.length === 0) {
        logger.info('No updates to apply');
        return existing;
      }

      const script = `
        tell application "Contacts"
          set thePerson to person id "${escapedId}"
          ${updateCommands.join('\n          ')}
          save
          return id of thePerson
        end tell
      `;

      const { stdout, stderr } = await this.executeAppleScript(script, {
        timeout: 30000
      });

      if (stderr) {
        logger.warn('AppleScript stderr during contact update:', { stderr });
      }

      const result = stdout.trim();
      logger.info('Contact updated successfully:', { id: result });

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
        logger.warn(`Contact not found with ID: ${identifier}, skipping deletion`);
        return;
      }

      const escapedId = this.escapeAppleScriptString(identifier);

      const script = `
        tell application "Contacts"
          try
            delete person id "${escapedId}"
            save
            return "success"
          on error errMsg
            return "ERROR:" & errMsg
          end try
        end tell
      `;

      const { stdout, stderr } = await this.executeAppleScript(script, {
        timeout: 30000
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
   */
  async getContactsModifiedSince(date: Date): Promise<MacContact[]> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      // TODO: Implement delta sync
      // This would use CNChangeHistoryFetchRequest

      logger.info('Fetching contacts modified since:', {
        date: date.toISOString(),
      });

      return [];
    } catch (error) {
      logger.error('Failed to get modified contacts:', error as Error);
      throw error;
    }
  }

  /**
   * Search contacts by query
   */
  async searchContacts(query: string): Promise<MacContact[]> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      // TODO: Implement contact search
      // This would use CNContactFetchRequest with predicate

      logger.info('Searching contacts:', { query });

      return [];
    } catch (error) {
      logger.error('Failed to search contacts:', error as Error);
      throw error;
    }
  }

  /**
   * Get contact image
   */
  async getContactImage(identifier: string): Promise<Buffer | null> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      // TODO: Implement image fetch
      // This would use CNContact.imageData

      logger.info('Fetching contact image:', { identifier });

      return null;
    } catch (error) {
      logger.error('Failed to get contact image:', error as Error);
      return null;
    }
  }

  /**
   * Set contact image
   */
  async setContactImage(identifier: string, _imageData: Buffer): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      // TODO: Implement image update
      // This would use CNMutableContact.imageData

      logger.info('Setting contact image:', { identifier });

      throw new Error('Not implemented');
    } catch (error) {
      logger.error('Failed to set contact image:', error as Error);
      throw error;
    }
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
