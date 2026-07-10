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
 *
 * Accepts, in addition to the plain `www.` form:
 *   - country/language subdomains (`ch.linkedin.com`, `de.linkedin.com`, ...)
 *   - trailing query strings and hash fragments (`?originalSubdomain=ch`, `#x`)
 * all of which normalize to `https://www.linkedin.com/in/<id>`.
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

  // Full LinkedIn URL: optional protocol, optional single subdomain label
  // (www / country code), then linkedin.com/in/<id>, optional trailing slash,
  // optional query string or hash fragment.
  const urlRegex =
    /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/([\w-]+)\/?(?:[?#].*)?$/i;
  const match = trimmed.match(urlRegex);

  if (match) {
    const profileId = match[1];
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
