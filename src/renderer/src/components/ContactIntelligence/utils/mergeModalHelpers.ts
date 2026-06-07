// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Modal Helpers
 *
 * Utility functions for merge modal UI components
 */

import {
  User,
  Mail,
  Phone,
  Building2,
  FileText,
  Calendar,
  type LucideIcon,
} from 'lucide-react';
import { LinkedInIcon } from '../../icons/LinkedInIcon';

/**
 * Fields that can be merged between contacts
 */
export const MERGE_FIELDS = [
  'name',
  'email',
  'phone',
  'company',
  'linkedin',
  'notes',
] as const;

export type MergeField = (typeof MERGE_FIELDS)[number];

/**
 * Format a date string for display
 */
export function formatDate(
  dateInput: string | number | Date | undefined | null
): string {
  if (!dateInput) return '—';

  try {
    const date = new Date(dateInput);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString();
  } catch {
    return '—';
  }
}

/**
 * Get the appropriate icon for a field
 */
export function getFieldIcon(field: string): LucideIcon {
  const iconMap: Record<string, LucideIcon> = {
    name: User,
    first_name: User,
    last_name: User,
    email: Mail,
    phone: Phone,
    company: Building2,
    linkedin: LinkedInIcon,
    notes: FileText,
    created_at: Calendar,
    updated_at: Calendar,
  };

  return iconMap[field] || FileText;
}

/**
 * Get the value of a field from a contact object
 */
export function getFieldValue(
  contact: Record<string, unknown> | undefined | null,
  field: string
): string | undefined {
  if (!contact) return undefined;

  const value = contact[field];

  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') return value || undefined;
  if (typeof value === 'number') return String(value);

  return undefined;
}
