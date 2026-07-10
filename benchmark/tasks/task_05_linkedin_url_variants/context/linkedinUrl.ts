// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn URL validation + normalization.
 *
 * Extracted verbatim from src/services/kg/schemas/ContactValidationSchemas.ts
 * (`validateLinkedInUrl` + `LinkedInUrlSchema`) for focused work.
 */
import { z } from 'zod';

/**
 * Validate a LinkedIn URL (full URL or bare profile ID) and return its
 * canonical form.
 */
export function validateLinkedInUrl(url: string): {
  isValid: boolean;
  normalized?: string;
  isProfileId?: boolean;
} {
  if (!url || !url.trim()) {
    return { isValid: false };
  }

  const trimmed = url.trim();

  // Check if it's just a profile ID (e.g., "johndoe" or "john-doe-123")
  const profileIdRegex = /^[a-zA-Z0-9][\w-]{2,99}$/;
  if (
    profileIdRegex.test(trimmed) &&
    !trimmed.includes('.') &&
    !trimmed.includes('/')
  ) {
    return {
      isValid: true,
      normalized: `https://www.linkedin.com/in/${trimmed}`,
      isProfileId: true,
    };
  }

  // Check if it's a full LinkedIn URL
  const urlRegex = /^(https?:\/\/)?(www\.)?linkedin\.com\/in\/([\w-]+)\/?$/;
  const match = trimmed.match(urlRegex);

  if (match) {
    const profileId = match[3];
    return {
      isValid: true,
      normalized: `https://www.linkedin.com/in/${profileId}`,
      isProfileId: false,
    };
  }

  return { isValid: false };
}

/**
 * Zod field: accepts a full URL or bare profile ID, normalizes to the canonical
 * `https://www.linkedin.com/in/<id>` form. Optional.
 */
export const LinkedInUrlSchema = z
  .string()
  .optional()
  .refine((val) => !val || validateLinkedInUrl(val).isValid, {
    message:
      'Invalid LinkedIn URL. Use: https://linkedin.com/in/profile-id or just profile-id',
  })
  .transform((val) => {
    if (!val) return undefined;
    const result = validateLinkedInUrl(val);
    return result.normalized || val;
  });
