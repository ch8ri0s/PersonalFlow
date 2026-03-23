// SPDX-License-Identifier: EUPL-1.2
/**
 * Utility functions for Contact Intelligence Panel
 * Shared helper functions for formatting, validation, and data processing
 */

import type {
  ConfidenceColorFunction,
  FormatLastContactFunction,
  FormatRelevanceScoreFunction,
  GetFrequencyBadgeFunction,
  GetRelevanceBadgeFunction,
} from '../types/contactIntelligenceTypes';

/**
 * Get color class based on confidence score
 */
export const getConfidenceColor: ConfidenceColorFunction = (
  confidence: number
): string => {
  if (confidence >= 0.8) return 'text-success-600';
  if (confidence >= 0.6) return 'text-warning-600';
  if (confidence >= 0.4) return 'text-orange-600';
  return 'text-error-600';
};

/**
 * Format last contact date for display
 */
export const formatLastContact: FormatLastContactFunction = (
  date: Date | string
): string => {
  if (!date) return 'Never';

  const contactDate = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffMs = now.getTime() - contactDate.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;

  return `${Math.floor(diffDays / 365)} years ago`;
};

/**
 * Format relevance score for display
 */
export const formatRelevanceScore: FormatRelevanceScoreFunction = (
  score: number
): string => {
  if (!score || score < 0) return '0%';
  return `${Math.round(score * 100)}%`;
};

/**
 * Get frequency badge configuration
 */
export const getFrequencyBadge: GetFrequencyBadgeFunction = (
  frequency: number
) => {
  if (frequency >= 20) {
    return { variant: 'success', text: 'Very High' };
  }
  if (frequency >= 10) {
    return { variant: 'info', text: 'High' };
  }
  if (frequency >= 5) {
    return { variant: 'warning', text: 'Medium' };
  }
  if (frequency >= 2) {
    return { variant: 'default', text: 'Low' };
  }
  return { variant: 'danger', text: 'Very Low' };
};

/**
 * Get badge based on relationship type
 */
const getRelationshipTypeBadge = (relationshipType: string) => {
  const type = relationshipType.toLowerCase();

  if (type === 'colleague' || type === 'coworker') {
    return {
      variant: 'success',
      text: 'Colleague',
      tooltip: 'Work-related contact',
    };
  }
  if (type === 'client' || type === 'customer') {
    return {
      variant: 'info',
      text: 'Client',
      tooltip: 'Business customer or client',
    };
  }
  if (type === 'vendor' || type === 'supplier') {
    return {
      variant: 'warning',
      text: 'Vendor',
      tooltip: 'Service provider or supplier',
    };
  }
  if (type === 'partner') {
    return { variant: 'success', text: 'Partner', tooltip: 'Business partner' };
  }
  if (type === 'prospect') {
    return { variant: 'info', text: 'Prospect', tooltip: 'Potential customer' };
  }

  return null;
};

/**
 * Get badge based on relevance score
 */
const getScoreBasedBadge = (score: number) => {
  if (score >= 0.8) {
    return {
      variant: 'success',
      text: 'High',
      tooltip: `${formatRelevanceScore(score)} relevance`,
    };
  }
  if (score >= 0.6) {
    return {
      variant: 'info',
      text: 'Medium',
      tooltip: `${formatRelevanceScore(score)} relevance`,
    };
  }
  if (score >= 0.4) {
    return {
      variant: 'warning',
      text: 'Low',
      tooltip: `${formatRelevanceScore(score)} relevance`,
    };
  }

  return null;
};

/**
 * Get relevance badge configuration
 */
export const getRelevanceBadge: GetRelevanceBadgeFunction = (
  score?: number,
  relationshipType?: string
) => {
  // Base on relationship type if available
  if (relationshipType) {
    const typeBadge = getRelationshipTypeBadge(relationshipType);
    if (typeBadge) return typeBadge;
  }

  // Fall back to score-based relevance
  if (score !== undefined) {
    const scoreBadge = getScoreBasedBadge(score);
    if (scoreBadge) return scoreBadge;
  }

  return {
    variant: 'default',
    text: 'Unknown',
    tooltip: 'Relevance not determined',
  };
};

/**
 * Truncate text to specified length with ellipsis
 */
export const truncateText = (text: string, maxLength: number = 50): string => {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return `${text.substring(0, maxLength)}...`;
};

/**
 * Generate avatar color based on email/name
 */
export const getAvatarColor = (identifier: string): string => {
  if (!identifier) return '#6B7280'; // Default gray

  const colors = [
    '#EF4444', // red
    '#F97316', // orange
    '#F59E0B', // amber
    '#EAB308', // yellow
    '#84CC16', // lime
    '#22C55E', // green
    '#10B981', // emerald
    '#14B8A6', // teal
    '#06B6D4', // cyan
    '#0EA5E9', // sky
    '#3B82F6', // blue
    '#6366F1', // indigo
    '#8B5CF6', // violet
    '#A855F7', // purple
    '#D946EF', // fuchsia
    '#EC4899', // pink
    '#F43F5E', // rose
  ];

  let hash = 0;
  for (let i = 0; i < identifier.length; i++) {
    hash = identifier.charCodeAt(i) + ((hash << 5) - hash);
  }

  return colors[Math.abs(hash) % colors.length];
};

/**
 * Get initials from name or email
 */
export const getInitials = (name: string, email?: string): string => {
  if (name && name.trim()) {
    const nameParts = name.trim().split(' ');
    if (nameParts.length >= 2) {
      return `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`.toUpperCase();
    }
    return nameParts[0].substring(0, 2).toUpperCase();
  }

  if (email) {
    const emailPart = email.split('@')[0];
    return emailPart.substring(0, 2).toUpperCase();
  }

  return '??';
};

/**
 * Sanitize contact data for display (remove sensitive info)
 */
export const sanitizeContactForDisplay = (contact: any): any => {
  if (!contact) return null;

  return {
    ...contact,
    // Keep safe fields, omit potentially sensitive ones
    email: contact.email
      ? `${contact.email.substring(0, 3)}***@${contact.email.split('@')[1]}`
      : '',
    phone: contact.phone
      ? '***-***-' + (contact.phone.slice(-4) || 'XXXX')
      : '',
    // Keep non-sensitive fields as-is
    first_name: contact.first_name,
    last_name: contact.last_name,
    company: contact.company,
    title: contact.title,
  };
};

/**
 * Validate email format
 */
export const isValidEmail = (email: string): boolean => {
  if (!email) return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

/**
 * Validate phone number format (basic)
 */
export const isValidPhone = (phone: string): boolean => {
  if (!phone) return false;
  const phoneRegex = /^\+?[\d\s()-]{10,}$/;
  return phoneRegex.test(phone.replace(/\s/g, ''));
};

/**
 * Format phone number for display
 */
export const formatPhoneNumber = (phone: string): string => {
  if (!phone) return '';

  // Remove all non-digits
  const digits = phone.replace(/\D/g, '');

  // Format based on length
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits[0] === '1') {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }

  return phone; // Return original if can't format
};

/**
 * Calculate string similarity (Levenshtein distance)
 */
export const calculateSimilarity = (str1: string, str2: string): number => {
  if (!str1 || !str2) return 0;

  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;

  if (longer.length === 0) return 1;

  const editDistance = levenshteinDistance(longer, shorter);
  return (longer.length - editDistance) / longer.length;
};

/**
 * Levenshtein distance calculation
 */
const levenshteinDistance = (str1: string, str2: string): number => {
  const matrix: number[][] = [];

  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[str2.length][str1.length];
};

/**
 * Debounce function for search inputs
 */
export const debounce = <T extends (...args: any[]) => any>(
  func: T,
  wait: number
): ((...args: Parameters<T>) => void) => {
  let timeout: NodeJS.Timeout;

  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
};

/**
 * Deep clone object (simple version)
 */
export const deepClone = <T>(obj: T): T => {
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return new Date(obj.getTime()) as unknown as T;
  if (obj instanceof Array)
    return obj.map((item) => deepClone(item)) as unknown as T;
  if (typeof obj === 'object') {
    const clonedObj = {} as T;
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        clonedObj[key] = deepClone(obj[key]);
      }
    }
    return clonedObj;
  }
  return obj;
};

/**
 * Check if value is empty (null, undefined, empty string, empty array, empty object)
 */
export const isEmpty = (value: any): boolean => {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
};

/**
 * Safe JSON stringify with error handling
 */
export const safeStringify = (obj: any, indent?: number): string => {
  try {
    return JSON.stringify(obj, null, indent);
  } catch {
    return '[Unable to stringify object]';
  }
};

/**
 * Safe JSON parse with error handling
 */
export const safeParse = <T = any>(str: string, defaultValue?: T): T => {
  try {
    return JSON.parse(str);
  } catch {
    return defaultValue as T;
  }
};
