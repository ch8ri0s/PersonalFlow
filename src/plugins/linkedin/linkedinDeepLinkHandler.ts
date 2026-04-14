// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Deep Link Handler
 * Parses com.personalflow.app://linkedin/import?data=<base64> URLs
 * and triggers contact creation in PersonalFLOW.
 */

import { z } from 'zod';
import { logger } from '../../utils/logger';

// Zod schema for deep link contact data validation
const deepLinkContactSchema = z.object({
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  email: z.string().email().optional(),
  emails: z.array(z.string().email()).optional(),
  phone: z.string().optional(),
  phones: z.array(z.string()).optional(),
  job_title: z.string().optional(),
  company: z.string().optional(),
  linkedin_url: z.string().url().optional(),
  location: z.string().optional(),
  profile_photo_url: z.string().url().optional(),
  company_logo_url: z.string().url().optional(),
  source: z.string().optional(),
});

/**
 * Parse a LinkedIn import deep link URL.
 * Returns validated contact data or null if the URL is not a LinkedIn import link.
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
    const rawData = JSON.parse(jsonStr);

    // Validate with Zod schema
    const result = deepLinkContactSchema.safeParse(rawData);
    if (!result.success) {
      logger.warn('LinkedIn deep link data failed validation', {
        errors: result.error.flatten().fieldErrors,
      });
      return null;
    }

    return result.data;
  } catch (error) {
    logger.error('Failed to parse LinkedIn deep link', {
      error: (error as Error).message,
    });
    return null;
  }
}
