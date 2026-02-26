/**
 * LinkedIn Deep Link Handler
 * Parses com.personalflow.app://linkedin/import?data=<base64> URLs
 * and triggers contact creation in PersonalFLOW.
 */

import { logger } from '../utils/logger';

/**
 * Parse a LinkedIn import deep link URL.
 * Returns parsed contact data or null if the URL is not a LinkedIn import link.
 */
export function parseLinkedinImportUrl(
  url: string
): Record<string, any> | null {
  try {
    const parsed = new URL(url);

    // Only handle linkedin/import path
    if (parsed.hostname !== 'linkedin' || parsed.pathname !== '/import') {
      return null;
    }

    const dataParam = parsed.searchParams.get('data');
    if (!dataParam) {
      logger.warn('LinkedIn deep link missing data parameter');
      return null;
    }

    // Decode base64url → JSON
    const jsonStr = Buffer.from(dataParam, 'base64url').toString('utf-8');
    const contactData = JSON.parse(jsonStr);

    // Validate minimum required fields
    if (!contactData.first_name || !contactData.last_name) {
      logger.warn(
        'LinkedIn deep link missing required fields (first_name, last_name)'
      );
      return null;
    }

    return contactData;
  } catch (error) {
    logger.error('Failed to parse LinkedIn deep link:', error as Error);
    return null;
  }
}
