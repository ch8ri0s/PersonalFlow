// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleScript Command Builders
 * Helper functions to build AppleScript commands for contact operations
 */

import { escapeAppleScriptString } from './applescript-executor';
import type { MacContact } from '../MacContactsBridgeAppleScript';

/**
 * Build AppleScript commands for adding emails to a contact
 */
export function buildEmailScript(
  emails: Array<{ label: string; value: string }>
): string {
  if (!emails || emails.length === 0) return '';

  return emails
    .map((email) => {
      const label = escapeAppleScriptString(email.label || 'work');
      const value = escapeAppleScriptString(email.value);
      return `      make new email at end of emails of newPerson with properties {label:"${label}", value:"${value}"}`;
    })
    .join('\n');
}

/**
 * Build AppleScript commands for adding phones to a contact
 */
export function buildPhoneScript(
  phones: Array<{ label: string; value: string }>
): string {
  if (!phones || phones.length === 0) return '';

  return phones
    .map((phone) => {
      const label = escapeAppleScriptString(phone.label || 'work');
      const value = escapeAppleScriptString(phone.value);
      return `      make new phone at end of phones of newPerson with properties {label:"${label}", value:"${value}"}`;
    })
    .join('\n');
}

/**
 * Build AppleScript commands for updating basic contact fields
 */
export function buildFieldUpdateCommands(
  updates: Partial<MacContact>
): string[] {
  const commands: string[] = [];
  const fieldMappings: Array<[keyof MacContact, string]> = [
    ['givenName', 'first name'],
    ['familyName', 'last name'],
    ['middleName', 'middle name'],
    ['organizationName', 'organization'],
    ['jobTitle', 'job title'],
    ['departmentName', 'department'],
    ['note', 'note'],
  ];

  for (const [field, appleScriptField] of fieldMappings) {
    const value = updates[field];
    if (value !== undefined) {
      commands.push(
        `set ${appleScriptField} of thePerson to "${escapeAppleScriptString(String(value))}"`
      );
    }
  }

  return commands;
}

/**
 * Build AppleScript commands for updating contact methods (emails/phones)
 */
export function buildContactMethodUpdateCommands(
  updates: Partial<MacContact>
): string[] {
  const commands: string[] = [];

  // Handle emails - full replacement strategy
  if (updates.emailAddresses !== undefined) {
    commands.push('delete every email of thePerson');
    for (const email of updates.emailAddresses) {
      const label = escapeAppleScriptString(email.label || 'work');
      const value = escapeAppleScriptString(email.value);
      commands.push(
        `make new email at end of emails of thePerson with properties {label:"${label}", value:"${value}"}`
      );
    }
  }

  // Handle phones - full replacement strategy
  if (updates.phoneNumbers !== undefined) {
    commands.push('delete every phone of thePerson');
    for (const phone of updates.phoneNumbers) {
      const label = escapeAppleScriptString(phone.label || 'work');
      const value = escapeAppleScriptString(phone.value);
      commands.push(
        `make new phone at end of phones of thePerson with properties {label:"${label}", value:"${value}"}`
      );
    }
  }

  return commands;
}
