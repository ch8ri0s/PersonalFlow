// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact method conversion utilities
 * Handles emails and phones extraction from suggestion data
 */

import { ContactMethodEntry } from '../../types/UnifiedContactModal';
import { generateContactMethodId } from '../contactValidation';
import { extractField } from './fieldExtractor';

/**
 * Extract and convert emails from suggestion data
 */
export function extractEmails(suggestionData: any): ContactMethodEntry[] {
  const emails: ContactMethodEntry[] = [];

  // Extract primary email
  const emailValue = extractField(suggestionData, [
    'email',
    'emailAddress',
    'mail',
    'primaryEmail',
    'email_address',
  ]);

  if (emailValue) {
    emails.push({
      id: generateContactMethodId('email'),
      value: emailValue,
      isPrimary: true,
    });
  }

  // Extract additional emails
  const additionalEmails = extractField(suggestionData, [
    'emails',
    'emailAddresses',
    'additionalEmails',
  ]);

  if (Array.isArray(additionalEmails)) {
    additionalEmails.forEach((email: any) => {
      const emailAddr =
        typeof email === 'string'
          ? email
          : email.address || email.email || email.value;
      if (emailAddr && !emails.some((e) => e.value === emailAddr)) {
        emails.push({
          id: generateContactMethodId('email'),
          value: emailAddr,
          isPrimary: false,
        });
      }
    });
  }

  // Return default empty email if no emails found
  return emails.length > 0
    ? emails
    : [{ id: generateContactMethodId('email'), value: '', isPrimary: true }];
}

/**
 * Extract and convert phones from suggestion data
 */
export function extractPhones(suggestionData: any): ContactMethodEntry[] {
  const phones: ContactMethodEntry[] = [];

  // Extract primary phone
  const phoneValue = extractField(suggestionData, [
    'phone',
    'phoneNumber',
    'mobile',
    'telephone',
    'phone_number',
    'additionalData.phone',
  ]);

  if (phoneValue) {
    phones.push({
      id: generateContactMethodId('phone'),
      value: phoneValue,
      isPrimary: true,
    });
  }

  // Extract additional phones
  const additionalPhones = extractField(suggestionData, [
    'phones',
    'phoneNumbers',
    'additionalPhones',
  ]);

  if (Array.isArray(additionalPhones)) {
    additionalPhones.forEach((phone: any) => {
      const phoneNum =
        typeof phone === 'string'
          ? phone
          : phone.number || phone.phone || phone.value;
      if (phoneNum && !phones.some((p) => p.value === phoneNum)) {
        phones.push({
          id: generateContactMethodId('phone'),
          value: phoneNum,
          isPrimary: false,
        });
      }
    });
  }

  // Return default empty phone if no phones found
  return phones.length > 0
    ? phones
    : [{ id: generateContactMethodId('phone'), value: '', isPrimary: true }];
}
