// SPDX-License-Identifier: EUPL-1.2
/**
 * Name extraction and parsing utilities
 */

import { extractField, parseFullName } from './fieldExtractor';

/**
 * Extract name information from suggestion data
 */
export function extractNameData(suggestionData: any): {
  firstName: string;
  lastName: string;
  displayName: string;
} {
  // Extract individual name fields
  const firstName = extractField(suggestionData, [
    'firstName',
    'first_name',
    'givenName',
    'name_first',
    'suggestedFirstName',
    'additionalData.suggestedFirstName',
  ]);

  const lastName = extractField(suggestionData, [
    'lastName',
    'last_name',
    'familyName',
    'surname',
    'name_last',
    'suggestedLastName',
    'additionalData.suggestedLastName',
  ]);

  const fullName = extractField(suggestionData, [
    'name',
    'displayName',
    'fullName',
    'display_name',
  ]);

  // Parse name if we have full name but not first/last
  let finalFirstName = firstName || '';
  let finalLastName = lastName || '';

  if (fullName && (!firstName || !lastName)) {
    const nameParts = parseFullName(fullName);
    finalFirstName = firstName || nameParts.firstName;
    finalLastName = lastName || nameParts.lastName;
  }

  // Extract display name
  const displayName =
    extractField(suggestionData, [
      'displayName',
      'display_name',
      'preferredName',
    ]) || '';

  return {
    firstName: finalFirstName,
    lastName: finalLastName,
    displayName,
  };
}
