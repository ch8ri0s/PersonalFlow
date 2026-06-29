// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Contact Parser Helper
 * Parses AppleScript contact output into MacContact objects
 */

import { logger } from '../../../../utils/logger';
import type { AppleContact } from '../../types/AppleContactsSyncService.types';

/**
 * Native AppleScript bridge contact shape. Structurally identical to the
 * sync-service `AppleContact`, so it aliases that single canonical definition
 * rather than duplicating the field list. Re-exported from
 * MacContactsBridgeAppleScript for backward compatibility.
 */
export type MacContact = AppleContact;

/**
 * Parse label:value pairs from a comma-separated string
 */
function parseLabelValuePairs(
  pairString: string
): Array<{ label: string; value: string }> {
  if (!pairString) return [];

  const result: Array<{ label: string; value: string }> = [];
  const pairs = pairString.split(',');

  for (const pair of pairs) {
    const [label, value] = pair.split(':');
    if (label && value) {
      result.push({ label: label.trim(), value: value.trim() });
    }
  }

  return result;
}

/**
 * Parse a single contact line into a MacContact object
 */
function parseContactLine(parts: string[]): MacContact {
  const emailAddresses = parseLabelValuePairs(parts[8]);
  const phoneNumbers = parseLabelValuePairs(parts[9]);

  return {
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
}

/**
 * Parse AppleScript contact output into MacContact objects
 * Format: id|firstName|lastName|middleName|org|title|dept|note|emails|phones
 * Each field separated by |, emails/phones are comma-separated label:value pairs
 */
export function parseAppleScriptContacts(output: string): MacContact[] {
  if (!output || output.trim() === '') {
    logger.debug('No contact data to parse');
    return [];
  }

  const contacts: MacContact[] = [];
  const lines = output.split('\\n').filter((line) => line.trim() !== '');

  logger.debug(`Parsing ${lines.length} contact lines`);

  for (const line of lines) {
    try {
      const parts = line.split('|');

      if (parts.length < 10) {
        logger.warn('Invalid contact line format (expected 10 fields):', {
          line,
          parts: parts.length,
        });
        continue;
      }

      contacts.push(parseContactLine(parts));
    } catch (lineError) {
      logger.warn('Failed to parse contact line:', {
        line,
        error: lineError,
      });
      // Continue processing other contacts
    }
  }

  return contacts;
}
