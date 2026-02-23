// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Data Transformers
 * Provides utilities to transform contact data between frontend and backend formats
 * Ensures consistency across all contact creation workflows (Topbar, Contacts page, etc.)
 */

import { Contact } from '../types';

export interface StreamlinedContactData {
  first_name: string;
  last_name: string;
  job_title?: string;
  notes?: string;
  company?: string;
  company_id?: string;
  linkedin_url?: string;
  emails: Array<{
    address: string;
    type: string;
    is_primary: boolean;
    is_verified: boolean;
  }>;
  phones: Array<{
    number: string;
    type: string;
    is_primary: boolean;
    country_code: string;
  }>;
  meeting_ids?: string[];
}

export interface ContactWorkflowOptions {
  skipDuplicateCheck: boolean;
  skipCompanyExtraction: boolean;
  backgroundMode: boolean;
}

/**
 * Transform Contact data to the streamlined format expected by the backend
 * @param contact - Partial contact data from frontend
 * @param options - Optional workflow options
 * @returns Streamlined data ready for IPC call
 */
/* eslint-disable complexity -- Transform function requires handling multiple data formats */
export function toStreamlinedContactData(
  contact: Partial<Contact>,
  options?: Partial<ContactWorkflowOptions>
): {
  streamlinedData: StreamlinedContactData;
  workflowOptions: ContactWorkflowOptions;
} {
  // Handle both array and single email/phone formats
  const emails = Array.isArray(contact.emails)
    ? contact.emails
    : contact.email
      ? [{ email: contact.email, is_primary: true }]
      : [];

  const phones = Array.isArray(contact.phones)
    ? contact.phones
    : contact.phone
      ? [{ phone: contact.phone, is_primary: true }]
      : [];

  return {
    streamlinedData: {
      first_name: contact.first_name || '',
      last_name: contact.last_name || '',
      job_title: contact.job_title || '',
      notes: contact.notes || '',
      company: contact.company || '',
      company_id: contact.company_id ?? undefined,
      linkedin_url: contact.linkedin ?? undefined,
      emails: emails.map((e: any) => ({
        address: typeof e === 'string' ? e : e.email || e.value || e.address,
        type: (typeof e === 'object' && e.type) || 'work',
        is_primary: (typeof e === 'object' && e.is_primary) || false,
        is_verified: (typeof e === 'object' && e.is_verified) || false,
      })),

      phones: phones.map((p: any) => ({
        number: typeof p === 'string' ? p : p.phone || p.value || p.number,
        type: (typeof p === 'object' && p.type) || 'work',
        is_primary: (typeof p === 'object' && p.is_primary) || false,
        country_code:
          (typeof p === 'object' && (p.countryCode || p.country_code)) || '',
      })),
      meeting_ids: Array.isArray(contact.meeting_ids)
        ? contact.meeting_ids.map((m: any) =>
            typeof m === 'string' ? m : m.meeting_id
          )
        : [],
    },
    workflowOptions: {
      skipDuplicateCheck: options?.skipDuplicateCheck ?? false,
      skipCompanyExtraction: options?.skipCompanyExtraction ?? false,
      backgroundMode: options?.backgroundMode ?? false,
    },
  };
}

/**
 * Validate that data is already in streamlined format
 * Used by UnifiedDataService to ensure consistency
 */
export function isStreamlinedFormat(data: any): boolean {
  return (
    data &&
    typeof data === 'object' &&
    'streamlinedData' in data &&
    'workflowOptions' in data &&
    data.streamlinedData &&
    typeof data.streamlinedData === 'object' &&
    data.workflowOptions &&
    typeof data.workflowOptions === 'object'
  );
}
