/**
 * Sanitization helper functions for StructuredOutputValidator
 * Extracted to reduce complexity and improve maintainability
 */

/**
 * Sanitize Contact entity data
 */
export function sanitizeContactData(sanitized: any): void {
  if (!sanitized.properties) return;

  // Ensure full_name is constructed if missing
  ensureFullName(sanitized.properties);

  // Normalize email
  if (sanitized.properties.email) {
    sanitized.properties.email = sanitized.properties.email.toLowerCase();
  }
}

/**
 * Ensure full_name exists by combining first_name and last_name
 */
function ensureFullName(properties: any): void {
  const hasFullName = properties.full_name;
  const hasFirstOrLast = properties.first_name || properties.last_name;

  if (!hasFullName && hasFirstOrLast) {
    const firstName = properties.first_name || '';
    const lastName = properties.last_name || '';
    properties.full_name = `${firstName} ${lastName}`.trim();
  }
}

/**
 * Sanitize Company entity data
 */
export function sanitizeCompanyData(sanitized: any): void {
  // Ensure company_name exists
  if (!sanitized.properties?.company_name && sanitized.name) {
    sanitized.properties.company_name = sanitized.name;
  }
}

/**
 * Sanitize Email entity data
 */
export function sanitizeEmailData(sanitized: any): void {
  // Normalize email address
  if (sanitized.properties?.address) {
    sanitized.properties.address = sanitized.properties.address.toLowerCase();
    sanitized.name = sanitized.properties.address;

    // Extract domain
    const domain = sanitized.properties.address.split('@')[1];
    if (domain) {
      sanitized.properties.domain = domain;
    }
  }
}

/**
 * Type-specific sanitization dispatcher
 */
export function applyTypeSanitization(
  entityType: string,
  sanitized: any
): void {
  switch (entityType) {
    case 'Contact':
      sanitizeContactData(sanitized);
      break;
    case 'Company':
      sanitizeCompanyData(sanitized);
      break;
    case 'Email':
      sanitizeEmailData(sanitized);
      break;
    default:
      // No type-specific sanitization needed
      break;
  }
}

/**
 * Remove null values from object
 */
export function removeNullValues(obj: any): void {
  Object.keys(obj).forEach((key) => {
    if (obj[key] === null) {
      delete obj[key];
    }
  });
}

/**
 * Clean properties object by removing null/empty values and trimming strings
 */
export function cleanProperties(properties: any): void {
  if (!properties) return;

  Object.keys(properties).forEach((key) => {
    const value = properties[key];
    if (value === null || value === '' || value === undefined) {
      delete properties[key];
    } else if (typeof value === 'string') {
      properties[key] = value.trim();
    }
  });
}
