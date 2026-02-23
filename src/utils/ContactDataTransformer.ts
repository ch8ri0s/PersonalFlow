// SPDX-License-Identifier: EUPL-1.2
import { ContactEmail, ContactPhone } from '../types/database';

/**
 * Utility class for transforming contact data between different formats
 * Eliminates duplication in email/phone mapping logic
 */
export class ContactDataTransformer {
  /**
   * Transform email objects to ContactEmail format
   */
  static toContactEmails(
    emails: Array<{ value: string; isPrimary?: boolean }> = []
  ): ContactEmail[] {
    return emails
      .filter((e) => e.value?.trim())
      .map((e) => ({
        id: '',
        contact_id: '',
        email: e.value,
        type: 'personal' as const,
        is_primary: e.isPrimary || false,
        created_at: new Date().toISOString(),
      }));
  }

  /**
   * Transform phone objects to ContactPhone format
   */
  static toContactPhones(
    phones: Array<{ value: string; isPrimary?: boolean; type?: string }> = []
  ): ContactPhone[] {
    return phones
      .filter((p) => p.value?.trim())
      .map((p) => ({
        id: '',
        contact_id: '',
        phone: p.value,
        type: (p.type as 'work' | 'mobile' | 'home' | 'other') || 'work',
        is_primary: p.isPrimary || false,
        is_whatsapp: false,
        created_at: new Date().toISOString(),
      }));
  }

  /**
   * Create update contact data object with proper transformations
   */
  static createUpdateContactData(informationData: {
    firstName: string;
    lastName: string;
    jobTitle?: string;
    notes?: string;
    emails?: Array<{ value: string; isPrimary?: boolean }>;
    phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  }) {
    return {
      firstName: informationData.firstName,
      lastName: informationData.lastName,
      jobTitle: informationData.jobTitle,
      notes: informationData.notes,
      emails: this.toContactEmails(informationData.emails),
      phones: this.toContactPhones(informationData.phones),
    };
  }

  /**
   * Create contact creation data object with proper transformations
   */
  static createContactCreationData(informationData: {
    firstName: string;
    lastName: string;
    jobTitle?: string;
    notes?: string;
    emails?: Array<{ value: string; isPrimary?: boolean }>;
    phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  }) {
    return {
      first_name: informationData.firstName,
      last_name: informationData.lastName,
      job_title: informationData.jobTitle,
      notes: informationData.notes,
      emails: this.toContactEmails(informationData.emails),
      phones: this.toContactPhones(informationData.phones),
    };
  }

  /**
   * Normalize email data for deduplication checks
   */
  static normalizeEmailsForDeduplication(
    emails: Array<{ value: string; isPrimary?: boolean }>
  ): Array<{ id: string; value: string; isPrimary: boolean }> {
    return emails
      .filter((e) => e.value?.trim())
      .map((email, index) => ({
        id: `email-${index}`,
        value: email.value,
        isPrimary: index === 0 || email.isPrimary === true,
      }));
  }

  /**
   * Normalize phone data for deduplication checks
   */
  static normalizePhonesForDeduplication(
    phones: Array<{ value: string; isPrimary?: boolean; type?: string }>
  ): Array<{ id: string; value: string; isPrimary: boolean; type: string }> {
    return phones
      .filter((p) => p.value?.trim())
      .map((phone, index) => ({
        id: `phone-${index}`,
        value: phone.value,
        isPrimary: index === 0 || phone.isPrimary === true,
        type: phone.type || 'work',
      }));
  }
}
