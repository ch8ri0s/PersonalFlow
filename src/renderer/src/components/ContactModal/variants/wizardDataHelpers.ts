/**
 * Wizard Variant Data Extraction and Transformation Helpers
 *
 * Functions for extracting step data and transforming contact data
 * for submission. Extracted for file size compliance.
 */

import { sanitizeText } from '../../../utils/sanitizer';
import type {
  ContactFormData,
  WorkflowData,
  InformationStepData,
  DeduplicationStepData,
  CompanyStepData,
  StepOutputData,
  BackendContactData,
  BackendEmailEntry,
  BackendPhoneEntry,
  EmailEntry,
  PhoneEntry,
} from '../types';

// =============================================================================
// Data Extraction Helpers
// =============================================================================

/**
 * Extract data for the information step
 */
export function extractInformationStepData(
  contactData: ContactFormData
): InformationStepData {
  return {
    firstName: contactData.firstName,
    lastName: contactData.lastName,
    jobTitle: contactData.jobTitle,
    companyName: contactData.companyName,
    notes: contactData.notes,
    emails: contactData.emails || [],
    phones: contactData.phones || [],
    meetingIds: contactData.meetingIds || [],
  };
}

/**
 * Extract data for the deduplication step
 */
export function extractDeduplicationStepData(
  workflowData: WorkflowData
): DeduplicationStepData {
  return (
    workflowData.deduplication || {
      skipDuplicateCheck: true,
      duplicateCheckResult: {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
      },
    }
  );
}

/**
 * Extract data for the company step
 */
export function extractCompanyStepData(
  contactData: ContactFormData
): CompanyStepData {
  return {
    company: { name: contactData.companyName || '' },
    companyName: contactData.companyName || '',
  };
}

/**
 * Extract step data based on step ID
 */
export function extractStepDataById(
  stepId: string,
  contactData: ContactFormData,
  workflowData: WorkflowData
): StepOutputData {
  if (stepId === 'information') {
    return extractInformationStepData(contactData);
  }
  if (stepId === 'deduplication') {
    return extractDeduplicationStepData(workflowData);
  }
  if (stepId === 'company') {
    return extractCompanyStepData(contactData);
  }
  return null;
}

// =============================================================================
// Sanitization Helpers
// =============================================================================

/**
 * Sanitize all text inputs in contact data before submission
 */
export function sanitizeContactData(
  data: InformationStepData | CompanyStepData
): InformationStepData {
  const sanitized = { ...data } as InformationStepData;

  // Sanitize text fields
  if (sanitized.firstName)
    sanitized.firstName = sanitizeText(sanitized.firstName);
  if (sanitized.lastName) sanitized.lastName = sanitizeText(sanitized.lastName);
  if (sanitized.jobTitle) sanitized.jobTitle = sanitizeText(sanitized.jobTitle);
  if (sanitized.notes) sanitized.notes = sanitizeText(sanitized.notes);
  if (sanitized.companyName)
    sanitized.companyName = sanitizeText(sanitized.companyName);

  // Sanitize email addresses
  if (sanitized.emails && Array.isArray(sanitized.emails)) {
    sanitized.emails = sanitized.emails.map((email: EmailEntry) => ({
      ...email,
      value: sanitizeText(email.value || ''),
    }));
  }

  // Sanitize phone numbers
  if (sanitized.phones && Array.isArray(sanitized.phones)) {
    sanitized.phones = sanitized.phones.map((phone: PhoneEntry) => ({
      ...phone,
      value: sanitizeText(phone.value || ''),
    }));
  }

  return sanitized;
}

// =============================================================================
// Backend Transformation Helpers
// =============================================================================

/**
 * Transform emails array to backend format
 */
export function transformEmailsToBackend(
  emails: EmailEntry[]
): BackendEmailEntry[] {
  return (emails || [])
    .filter((e: EmailEntry) => e.value && e.value.trim())
    .map((e: EmailEntry) => ({
      address: e.value || '',
      type: e.type || 'work',
      is_primary: e.isPrimary || false,
      is_verified: e.isVerified || false,
    }));
}

/**
 * Transform phones array to backend format
 */
export function transformPhonesToBackend(
  phones: PhoneEntry[]
): BackendPhoneEntry[] {
  return (phones || [])
    .filter((p: PhoneEntry) => p.value && p.value.trim())
    .map((p: PhoneEntry) => ({
      number: p.value || '',
      type: p.type || 'mobile',
      is_primary: p.isPrimary || false,
      country_code: p.countryCode || '',
    }));
}

/**
 * Build backend contact data from sanitized information
 */
export function buildBackendContactData(
  sanitizedInfo: InformationStepData,
  companyName?: string
): BackendContactData {
  const contactData: BackendContactData = {
    first_name: sanitizedInfo.firstName || '',
    last_name: sanitizedInfo.lastName || '',
    job_title: sanitizedInfo.jobTitle || '',
    notes: sanitizedInfo.notes || '',
    emails: transformEmailsToBackend(sanitizedInfo.emails || []),
    phones: transformPhonesToBackend(sanitizedInfo.phones || []),
    meeting_ids: sanitizedInfo.meetingIds || [],
  };

  if (companyName) {
    contactData.company = companyName;
  }

  return contactData;
}

/**
 * Resolve company name from various possible sources
 */
export function resolveCompanyName(contactData: ContactFormData): string {
  const companyValue = contactData.company;
  return (
    contactData.companyName ||
    (typeof companyValue === 'string' ? companyValue : companyValue?.name) ||
    ''
  );
}

/**
 * Build information step data from contact data and workflow data
 *
 * IMPORTANT: contactData is the source of truth for current form values.
 * workflowData.information is only used as a fallback for values not in contactData.
 * This ensures that changes made via handleStepChange are always reflected.
 */
export function buildInformationStepData(
  contactData: ContactFormData,
  workflowData: WorkflowData
): InformationStepData {
  const resolvedCompanyName = resolveCompanyName(contactData);
  const workflowInfo = workflowData.information;

  // contactData is the source of truth - use workflowData only as fallback
  return {
    firstName:
      contactData.firstName ||
      contactData.first_name ||
      workflowInfo?.firstName ||
      '',
    lastName:
      contactData.lastName ||
      contactData.last_name ||
      workflowInfo?.lastName ||
      '',
    jobTitle:
      contactData.jobTitle ||
      contactData.job_title ||
      workflowInfo?.jobTitle ||
      '',
    notes: contactData.notes || workflowInfo?.notes || '',
    companyName: resolvedCompanyName || workflowInfo?.companyName || '',
    emails: contactData.emails || workflowInfo?.emails || [],
    phones: contactData.phones || workflowInfo?.phones || [],
    meetingIds: contactData.meetingIds || workflowInfo?.meetingIds || [],
  };
}
