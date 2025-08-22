/**
 * PII Sanitization Utility
 * 
 * Provides methods to sanitize personally identifiable information (PII)
 * from log outputs while preserving useful debugging information.
 */

export interface Contact {
  id?: string;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  linkedin?: string | null;
  notes?: string | null;
  [key: string]: any;
}

export interface SanitizedContact {
  id: string;
  hasFirstName: boolean;
  hasLastName: boolean;
  hasEmail: boolean;
  hasPhone: boolean;
  hasCompany: boolean;
  hasLinkedIn: boolean;
  hasNotes: boolean;
  firstNameLength?: number;
  lastNameLength?: number;
  emailDomain?: string;
  phoneCountryCode?: string;
  notesLength?: number;
}

export interface SanitizedDebugInfo {
  [key: string]: any;
}

/**
 * Sanitizes a contact object for safe logging
 */
export function sanitizeContactForLog(contact: Contact | null | undefined): SanitizedContact | null {
  if (!contact || typeof contact !== 'object') {
    return null;
  }

  const sanitized: SanitizedContact = {
    id: contact.id || 'unknown',
    hasFirstName: Boolean(contact.first_name && contact.first_name.trim()),
    hasLastName: Boolean(contact.last_name && contact.last_name.trim()),
    hasEmail: Boolean(contact.email && contact.email.trim()),
    hasPhone: Boolean(contact.phone && contact.phone.trim()),
    hasCompany: Boolean(contact.company && contact.company.trim()),
    hasLinkedIn: Boolean(contact.linkedin && contact.linkedin.trim()),
    hasNotes: Boolean(contact.notes && contact.notes.trim()),
  };

  // Add useful debugging info without exposing PII
  if (contact.first_name) {
    sanitized.firstNameLength = contact.first_name.trim().length;
  }
  
  if (contact.last_name) {
    sanitized.lastNameLength = contact.last_name.trim().length;
  }

  if (contact.email) {
    const emailParts = contact.email.split('@');
    if (emailParts.length === 2) {
      sanitized.emailDomain = emailParts[1];
    }
  }

  if (contact.phone) {
    // Extract country code if it starts with +
    const phoneMatch = contact.phone.match(/^\+(\d{1,3})/);
    if (phoneMatch) {
      sanitized.phoneCountryCode = `+${phoneMatch[1]}`;
    }
  }

  if (contact.notes) {
    sanitized.notesLength = contact.notes.trim().length;
  }

  return sanitized;
}

/**
 * Sanitizes an array of contacts for safe logging
 */
export function sanitizeContactsForLog(contacts: Contact[]): SanitizedContact[] {
  if (!Array.isArray(contacts)) {
    return [];
  }

  return contacts.map(contact => sanitizeContactForLog(contact)).filter(Boolean) as SanitizedContact[];
}

/**
 * Sanitizes contact name for safe logging (provides initials only)
 */
export function sanitizeContactName(firstName?: string | null, lastName?: string | null): string {
  const firstInitial = firstName && firstName.trim() ? firstName.trim()[0].toUpperCase() : '';
  const lastInitial = lastName && lastName.trim() ? lastName.trim()[0].toUpperCase() : '';
  
  if (firstInitial && lastInitial) {
    return `${firstInitial}.${lastInitial}.`;
  } else if (firstInitial) {
    return `${firstInitial}.`;
  } else if (lastInitial) {
    return `${lastInitial}.`;
  }
  
  return 'Unknown';
}

/**
 * Sanitizes email for safe logging (keeps domain only)
 */
export function sanitizeEmail(email?: string): string {
  if (!email || typeof email !== 'string') {
    return 'no-email';
  }

  const emailParts = email.split('@');
  if (emailParts.length === 2) {
    const username = emailParts[0];
    const domain = emailParts[1];
    return `${username.length > 0 ? `${username[0]}***` : '***'}@${domain}`;
  }

  return 'invalid-email';
}

/**
 * Sanitizes phone number for safe logging
 */
export function sanitizePhone(phone?: string): string {
  if (!phone || typeof phone !== 'string') {
    return 'no-phone';
  }

  // Keep country code and last 2 digits only
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length >= 4) {
    const countryCode = cleaned.startsWith('1') ? '+1' : '+XX';
    const lastTwo = cleaned.slice(-2);
    return `${countryCode}-***-**${lastTwo}`;
  }

  return 'phone-provided';
}

/**
 * Helper: Check if a field key contains PII
 */
function isPIIField(key: string): boolean {
  const lowerKey = key.toLowerCase();
  return lowerKey.includes('email') || 
         lowerKey.includes('phone') || 
         lowerKey.includes('name') || 
         lowerKey === 'first_name' || 
         lowerKey === 'last_name' ||
         lowerKey.includes('note') || 
         lowerKey.includes('description') ||
         lowerKey.includes('address');
}

/**
 * Helper: Sanitize PII value based on field type
 */
function sanitizePIIValue(key: string, value: any): any {
  const lowerKey = key.toLowerCase();
  
  if (lowerKey.includes('email')) {
    return sanitizeEmail(value as string);
  } else if (lowerKey.includes('phone')) {
    return sanitizePhone(value as string);
  } else if (lowerKey.includes('name') || lowerKey === 'first_name' || lowerKey === 'last_name') {
    return typeof value === 'string' && value.trim() 
      ? `${(value as string)[0]}***` 
      : value;
  } else if (lowerKey.includes('note') || lowerKey.includes('description')) {
    return typeof value === 'string' 
      ? `${value.length} chars` 
      : value;
  } else if (lowerKey.includes('address')) {
    return typeof value === 'string' 
      ? 'address-provided' 
      : value;
  }
  
  return value;
}

/**
 * Helper: Sanitize array objects
 */
function sanitizeArray(obj: any[], depth: number, maxDepth: number, preserveArrayLength: boolean, sanitizeRecursive: Function): any {
  if (preserveArrayLength) {
    return obj.map((item, index) => {
      if (index < 3) {
        return sanitizeRecursive(item, depth + 1);
      }
      return `... ${obj.length - 3} more items`;
    });
  }
  return `Array[${obj.length}]`;
}

/**
 * Helper: Sanitize object properties
 */
function sanitizeObject(obj: any, depth: number, sanitizeRecursive: Function): any {
  const sanitized: any = {};
  
  for (const [key, value] of Object.entries(obj)) {
    if (isPIIField(key)) {
      sanitized[key] = sanitizePIIValue(key, value);
    } else {
      sanitized[key] = sanitizeRecursive(value, depth + 1);
    }
  }
  
  return sanitized;
}

/**
 * Helper: Check if sanitization should stop
 */
function shouldStopSanitization(depth: number, maxDepth: number, obj: any): boolean {
  return depth >= maxDepth || obj === null || obj === undefined;
}

/**
 * General purpose sanitizer for any object that might contain PII
 */
export function sanitizeForLog(data: any, options: { 
  preserveArrayLength?: boolean;
  maxDepth?: number;
} = {}): any {
  const { preserveArrayLength = true, maxDepth = 3 } = options;

  function sanitizeRecursive(obj: any, depth: number): any {
    if (shouldStopSanitization(depth, maxDepth, obj)) {
      return obj;
    }

    if (Array.isArray(obj)) {
      return sanitizeArray(obj, depth, maxDepth, preserveArrayLength, sanitizeRecursive);
    }

    if (typeof obj === 'object') {
      return sanitizeObject(obj, depth, sanitizeRecursive);
    }

    return obj;
  }

  return sanitizeRecursive(data, 0);
}

/**
 * Creates a debug-safe version of contact comparison data
 */
export function sanitizeContactComparisonForLog(contact1: Contact, contact2: Contact, confidence?: number): SanitizedDebugInfo {
  return {
    contact1: sanitizeContactForLog(contact1),
    contact2: sanitizeContactForLog(contact2),
    confidence: confidence,
    comparison: {
      contact1Name: sanitizeContactName(contact1.first_name, contact1.last_name),
      contact2Name: sanitizeContactName(contact2.first_name, contact2.last_name),
      sameDomain: contact1.email && contact2.email 
        ? contact1.email.split('@')[1] === contact2.email.split('@')[1]
        : false,
      sameCompany: Boolean(contact1.company && contact2.company && 
        contact1.company.toLowerCase() === contact2.company.toLowerCase())
    }
  };
}

/**
 * Sanitizes form data for safe logging
 */
export function sanitizeFormDataForLog(formData: any): any {
  if (!formData || typeof formData !== 'object') {
    return formData;
  }

  const sanitized: any = {};
  
  for (const [key, value] of Object.entries(formData)) {
    if (key.toLowerCase().includes('email')) {
      sanitized[key] = sanitizeEmail(value as string);
    } else if (key.toLowerCase().includes('phone')) {
      sanitized[key] = sanitizePhone(value as string);
    } else if (key.toLowerCase().includes('name')) {
      sanitized[key] = typeof value === 'string' && value ? `${value[0]}***` : value;
    } else if (key.toLowerCase().includes('note') || key.toLowerCase().includes('description')) {
      sanitized[key] = typeof value === 'string' ? `${(value as string).length} chars` : value;
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Sanitizes search query for safe logging (useful for LinkedIn/API searches)
 */
export function sanitizeSearchQueryForLog(query: string): string {
  if (!query || typeof query !== 'string') {
    return 'empty-query';
  }

  const trimmed = query.trim();
  if (!trimmed) return 'empty-query';

  // If long query (>= 30 chars), return summary like 'query-<length>-chars'
  if (trimmed.length >= 30) {
    return `query-${trimmed.length}-chars`;
  }

  // Mask names: split by spaces, keep first letter and replace the rest with *** for each token
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const masked = parts
    .map((p) => (p.length > 0 ? `${p[0]}***` : ''))
    .join(' ')
    .trim();

  return masked || 'empty-query';
} 