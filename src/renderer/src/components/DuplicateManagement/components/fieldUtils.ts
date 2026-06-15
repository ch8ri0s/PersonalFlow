// SPDX-License-Identifier: EUPL-1.2
/**
 * Utility functions for field comparison in duplicate management
 */

/** Mapping of field names to human-readable labels */
const FIELD_LABELS: Record<string, string> = {
  first_name: 'First Name',
  last_name: 'Last Name',
  email: 'Email',
  emails: 'Emails',
  phone: 'Phone',
  phones: 'Phones',
  company: 'Company',
  job_title: 'Job Title',
  linkedin_url: 'LinkedIn',
  bio: 'Bio',
  location: 'Location',
  website: 'Website',
};

/** Preferred display order for contact fields */
export const FIELD_ORDER = [
  'first_name',
  'last_name',
  'email',
  'emails',
  'phone',
  'phones',
  'company',
  'job_title',
  'linkedin_url',
  'bio',
  'location',
  'website',
];

/**
 * Convert snake_case field name to human-readable label
 */
export function fieldNameToLabel(fieldName: string): string {
  return (
    FIELD_LABELS[fieldName] ||
    fieldName
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  );
}
