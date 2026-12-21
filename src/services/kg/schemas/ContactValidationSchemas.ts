// SPDX-License-Identifier: EUPL-1.2
/**
 * Zod Validation Schemas for Contact Modal
 * Comprehensive validation with regional format support (US/EU)
 */

import { z } from 'zod';

// ============================================================================
// Regional Configuration
// ============================================================================

export type RegionalFormat = 'US' | 'EU' | 'AUTO';

export interface ValidationContext {
  region?: RegionalFormat;
  skipDeduplication?: boolean;
  allowPartialData?: boolean; // For drafts/autosave
}

// ============================================================================
// Helper Validation Functions
// ============================================================================

/**
 * Validate email format (RFC 5322 compliant)
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailRegex.test(email);
}

/**
 * Validate phone number with regional format support
 */
// eslint-disable-next-line complexity, sonarjs/cognitive-complexity
export function isValidPhone(
  phone: string,
  region: RegionalFormat = 'AUTO'
): {
  isValid: boolean;
  formatted?: string;
  region?: 'US' | 'EU' | 'INTERNATIONAL';
} {
  // Remove all non-digit characters except + for international prefix
  const cleaned = phone.replaceAll(/[^\d+]/g, '');

  // Must have at least 7 digits, max 15 (E.164 standard)
  const digitsOnly = cleaned.replaceAll('+', '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    return { isValid: false };
  }

  // Detect region if AUTO
  let detectedRegion: 'US' | 'EU' | 'INTERNATIONAL' = 'INTERNATIONAL';

  if (region === 'AUTO') {
    if (cleaned.startsWith('+1') && digitsOnly.length === 11) {
      detectedRegion = 'US';
    } else if (
      cleaned.startsWith('+') &&
      (cleaned.startsWith('+3') || cleaned.startsWith('+4'))
    ) {
      detectedRegion = 'EU';
    } else if (!cleaned.startsWith('+')) {
      // No country code - check length to guess region
      if (digitsOnly.length === 10) {
        detectedRegion = 'US'; // Likely US without country code
      } else if (digitsOnly.length >= 9 && digitsOnly.length <= 11) {
        detectedRegion = 'EU'; // Likely EU
      }
    }
  } else {
    detectedRegion = region === 'US' ? 'US' : 'EU';
  }

  // Format based on detected region
  let formatted: string;

  if (detectedRegion === 'US') {
    // US format: +1 (XXX) XXX-XXXX or (XXX) XXX-XXXX
    if (digitsOnly.length === 10) {
      formatted = `+1 (${digitsOnly.slice(0, 3)}) ${digitsOnly.slice(3, 6)}-${digitsOnly.slice(6)}`;
    } else if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) {
      formatted = `+${digitsOnly[0]} (${digitsOnly.slice(1, 4)}) ${digitsOnly.slice(4, 7)}-${digitsOnly.slice(7)}`;
    } else {
      formatted = cleaned;
    }
  } else if (detectedRegion === 'EU') {
    // EU format: +XX XXX XXX XXX
    formatted = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  } else {
    // International: keep + and digits
    formatted = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  }

  return {
    isValid: true,
    formatted,
    region: detectedRegion,
  };
}

/**
 * Validate LinkedIn URL (full URL or profile ID)
 */
export function validateLinkedInUrl(url: string): {
  isValid: boolean;
  normalized?: string;
  isProfileId?: boolean;
} {
  if (!url?.trim()) {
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
 * Validate meeting ID format for various platforms
 */
export function validateMeetingId(id: string, platform: string): boolean {
  const trimmed = id.trim();

  switch (platform.toLowerCase()) {
    case 'zoom':
      // Zoom: 9-11 digits, possibly with spaces/dashes
      return /^\d{9,11}$/.test(trimmed.replaceAll(/[\s-]/g, ''));

    case 'google-meet':
      // Google Meet: xxx-xxxx-xxx format
      return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(trimmed);

    case 'teams':
      // Microsoft Teams: 19-character alphanumeric
      return /^[a-zA-Z0-9_-]{10,50}$/.test(trimmed);

    case 'webex':
      // Webex: 9-10 digits
      return /^\d{9,10}$/.test(trimmed);

    case 'other':
      // Generic: any non-empty string
      return trimmed.length > 0 && trimmed.length <= 100;

    default:
      return false;
  }
}

// ============================================================================
// Zod Schemas
// ============================================================================

/**
 * Email field with snake_case validation
 */
export const EmailFieldSchema = z.object({
  id: z.string().uuid().optional(),
  address: z
    .string()
    .min(1, 'Email is required')
    .refine(isValidEmail, {
      message: 'Invalid email format. Must be in format: user@domain.com',
    })
    .transform((val) => val.toLowerCase().trim()), // Normalize to lowercase
  is_primary: z.boolean().optional().default(false),
  type: z.string().optional(),
  is_verified: z.boolean().optional(),
});

/**
 * Phone field with regional validation and snake_case
 */
export function createPhoneFieldSchema(region: RegionalFormat = 'AUTO') {
  return z.object({
    id: z.string().uuid().optional(),
    number: z
      .string()
      .min(1, 'Phone number is required')
      .refine((val) => isValidPhone(val, region).isValid, {
        message:
          region === 'US'
            ? 'Invalid US phone format. Use: (XXX) XXX-XXXX or +1-XXX-XXX-XXXX'
            : region === 'EU'
              ? 'Invalid EU phone format. Use: +XX XXX XXX XXX'
              : 'Invalid phone format. Must be 7-15 digits',
      })
      .transform((val) => {
        const result = isValidPhone(val, region);
        return result.formatted || val;
      }),
    is_primary: z.boolean().optional().default(false),
    type: z.string().optional(),
    country_code: z.string().optional(),
  });
}

/**
 * Meeting ID with platform and snake_case
 */
export const MeetingIdSchema = z
  .object({
    id: z.string().uuid().optional(),
    platform: z.enum(['zoom', 'google-meet', 'teams', 'webex', 'other'], {
      message:
        'Invalid platform. Must be: zoom, google-meet, teams, webex, or other',
    }),
    meeting_id: z.string().min(1, 'Meeting ID is required'),
    is_primary: z.boolean().optional().default(false),
  })
  .refine((data) => validateMeetingId(data.meeting_id, data.platform), {
    message: 'Invalid meeting ID format for selected platform',
    path: ['meeting_id'],
  });

export type MeetingId = z.infer<typeof MeetingIdSchema>;

/**
 * LinkedIn URL field (accepts full URL or profile ID)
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

/**
 * Tag validation
 */
export const TagSchema = z
  .string()
  .min(1, 'Tag cannot be empty')
  .max(50, 'Tag must be at most 50 characters')
  .regex(
    /^[\w\s-]+$/,
    'Tag can only contain letters, numbers, spaces, and hyphens'
  );

/**
 * Video Account Field Schema
 */
export const VideoAccountFieldSchema = z.object({
  platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
  account_id: z.string().min(1, 'Account ID is required'),
  personal_link: z.string().url('Invalid URL').optional(),
  display_name: z.string().max(100, 'Display name too long').optional(),
  is_primary: z.boolean().optional().default(false),
  type: z.enum(['personal', 'work']).optional().default('work'),
});

/** The contact form's per-name maximum length. */
export const CONTACT_FORM_NAME_MAX_LENGTH = 100;
/** The contact form's cap on `emails`, and on `phones`. */
export const CONTACT_FORM_MAX_METHODS = 5;
/** The contact form's maximum length for `company`, and for `job_title`. */
export const CONTACT_FORM_MAX_PROFESSIONAL_LENGTH = 200;

/**
 * Complete Contact Form Data Schema
 */
export function createContactFormSchema(context: ValidationContext = {}) {
  const { region = 'AUTO', allowPartialData = false } = context;

  return z.object({
    // Required fields - snake_case
    first_name: allowPartialData
      ? z.string().optional()
      : z
          .string()
          .min(1, 'First name is required')
          .max(CONTACT_FORM_NAME_MAX_LENGTH, 'First name too long'),

    last_name: allowPartialData
      ? z.string().optional()
      : z
          .string()
          .min(1, 'Last name is required')
          .max(CONTACT_FORM_NAME_MAX_LENGTH, 'Last name too long'),

    // Contact methods (arrays)
    emails: z
      .array(EmailFieldSchema)
      .max(
        CONTACT_FORM_MAX_METHODS,
        `Maximum ${CONTACT_FORM_MAX_METHODS} email addresses allowed`
      )
      .optional()
      .default([])
      .refine(
        (emails) => {
          // At most one primary email
          const primaryCount = emails.filter((e) => e.is_primary).length;
          return primaryCount <= 1;
        },
        { message: 'Only one email can be marked as primary' }
      ),

    phones: z
      .array(createPhoneFieldSchema(region))
      .max(
        CONTACT_FORM_MAX_METHODS,
        `Maximum ${CONTACT_FORM_MAX_METHODS} phone numbers allowed`
      )
      .optional()
      .default([])
      .refine(
        (phones) => {
          // At most one primary phone
          const primaryCount = phones.filter((p) => p.is_primary).length;
          return primaryCount <= 1;
        },
        { message: 'Only one phone can be marked as primary' }
      ),

    // Video conference accounts
    video_accounts: z
      .array(VideoAccountFieldSchema)
      .max(5, 'Maximum 5 video accounts allowed')
      .optional()
      .nullable()
      .default([])
      .transform((val) => val ?? []) // Convert null/undefined to empty array
      .refine(
        (accounts) => {
          // At most one primary video account
          const primaryCount = accounts.filter((a) => a.is_primary).length;
          return primaryCount <= 1;
        },
        { message: 'Only one video account can be marked as primary' }
      ),

    // Professional information - snake_case
    company: z
      .string()
      .max(CONTACT_FORM_MAX_PROFESSIONAL_LENGTH, 'Company name too long')
      .optional(),
    company_id: z.string().uuid('Invalid company ID').optional(),
    job_title: z
      .string()
      .max(CONTACT_FORM_MAX_PROFESSIONAL_LENGTH, 'Job title too long')
      .optional(),
    linkedin_url: LinkedInUrlSchema,

    // Communication - snake_case
    meeting_ids: z
      .array(MeetingIdSchema)
      .max(10, 'Maximum 10 meeting IDs allowed')
      .optional()
      .default([]),

    notes: z
      .string()
      .max(10000, 'Notes too long (max 10,000 characters)')
      .optional()
      .transform((val) => val?.trim()), // Trim whitespace

    // Metadata — 'outlook': Story 54.2 contact sync creates through this form
    source: z
      .enum([
        'manual',
        'gmail',
        'linkedin',
        'linkedin-extension',
        'import',
        'outlook',
      ])
      .optional()
      .default('manual'),
    source_id: z.string().optional(),
    tags: z
      .array(TagSchema)
      .max(20, 'Maximum 20 tags allowed')
      .optional()
      .default([]),
  });
  // Note: Removed requirement for at least one contact method
  // CRM systems should allow creating contacts with just a name,
  // contact methods can be added later
}

export type ContactFormData = z.infer<
  ReturnType<typeof createContactFormSchema>
>;

/**
 * The name rule for a caller that opts into a partial name (Story 54.2
 * `allow_partial_name`): either name may be absent, but at least one must be
 * non-blank and each keeps the form's length cap — the parts of the
 * both-names rule that `allowPartialData` alone would drop.
 */
export const PartialContactNameSchema = z
  .object({
    first_name: z
      .string()
      .max(CONTACT_FORM_NAME_MAX_LENGTH, 'First name too long')
      .optional(),
    last_name: z
      .string()
      .max(CONTACT_FORM_NAME_MAX_LENGTH, 'Last name too long')
      .optional(),
  })
  .refine(
    (names) => Boolean(names.first_name?.trim() || names.last_name?.trim()),
    { message: 'First or last name is required', path: ['first_name'] }
  );

/** The partial-name rule's messages for `contactData` (empty when it holds). */
export function partialContactNameErrors(contactData: unknown): string[] {
  const result = PartialContactNameSchema.safeParse(contactData);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

/**
 * Workflow options schema
 */
export const WorkflowOptionsSchema = z.object({
  skipDeduplication: z.boolean().optional().default(false),
  skipCompanyExtraction: z.boolean().optional().default(false),
  backgroundMode: z.boolean().optional().default(false),
  userId: z.string().optional(),
});

export type WorkflowOptions = z.infer<typeof WorkflowOptionsSchema>;

/**
 * Complete contact creation request schema
 */
export function createContactCreationRequestSchema(
  context: ValidationContext = {}
) {
  return z.object({
    contactData: createContactFormSchema(context),
    workflowOptions: WorkflowOptionsSchema.optional(),
  });
}

// ============================================================================
// Entity Validation Schemas (for backend entities)
// ============================================================================

/**
 * Contact Entity Schema (for database storage)
 * Permissive schema that allows arrays and additional properties
 * At least first_name OR last_name should be provided for validation tests
 */
export const ContactEntitySchema = z
  .object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).optional(),
    full_name: z.string().optional(), // Auto-generated
    company: z.string().optional(),
    job_title: z.string().optional(),
    title: z.string().optional(),
    linkedin_url: z.string().url().optional().or(z.literal('')),
    twitter_handle: z
      .string()
      .regex(/^@[a-zA-Z0-9_]+$/)
      .optional()
      .or(z.literal('')),
    email: z.string().email().optional().or(z.literal('')), // Allow email field directly on contact for tests
    phone: z.string().optional(), // Allow phone field directly on contact for tests
    notes: z.string().optional(),
    source: z.string().optional(),
    source_id: z.string().optional(),
    bio: z.string().optional(),
    location: z.string().optional(),
    avatar_url: z.string().optional(),
  })
  .passthrough() // Allow all additional properties (including emails, phones, video_accounts arrays)
  .transform((data) => {
    // Post-process arrays: convert undefined/null to empty arrays
    return {
      ...data,
      emails: data.emails ?? [],
      phones: data.phones ?? [],
      video_accounts: data.video_accounts ?? [],
      tags: data.tags ?? [],
      meeting_ids: data.meeting_ids ?? [],
    };
  });

/**
 * Email Entity Schema
 */
export const EmailEntitySchema = z.object({
  address: z
    .string()
    .min(1, 'Email address is required')
    .refine(isValidEmail, 'Invalid email format')
    .transform((val) => val.toLowerCase().trim()),
  is_primary: z.boolean().optional().default(false),
  type: z.enum(['work', 'personal', 'other']).optional(),
  is_verified: z.boolean().optional().default(false),
  verified: z.boolean().optional(), // Alias for is_verified
});

/**
 * Phone Entity Schema - Uses custom isValidPhone for validation
 * Supports US, EU, and international formats with AUTO region detection
 */
export function createPhoneEntitySchema(region: RegionalFormat = 'AUTO') {
  return z.object({
    number: z
      .string()
      .min(1, 'Phone number is required')
      .refine(
        (val) => {
          const result = isValidPhone(val, region);
          return result.isValid;
        },
        {
          message:
            region === 'US'
              ? 'Invalid US phone format. Use: (XXX) XXX-XXXX or +1-XXX-XXX-XXXX'
              : region === 'EU'
                ? 'Invalid EU phone format. Use: +XX XXX XXX XXX'
                : 'Invalid phone format. Must be 7-15 digits',
        }
      )
      .transform((val) => {
        const result = isValidPhone(val, region);
        return result.formatted || val;
      }),
    is_primary: z.boolean().optional().default(false),
    type: z.enum(['mobile', 'work', 'home', 'other']).optional(),
    country_code: z
      .string()
      .regex(
        /^\+\d{1,4}$/,
        'Country code must start with + and have 1-4 digits'
      )
      .optional(),
  });
}

/**
 * Meeting Entity Schema
 */
export const MeetingEntitySchema = z.object({
  title: z.string().min(1, 'Meeting title is required'),
  start_time: z.string().datetime().optional(),
  end_time: z.string().datetime().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  meeting_ids: z.array(MeetingIdSchema).optional(),
});

/**
 * Video Conference Platform Entity Schema
 */
export const VideoConferencePlatformEntitySchema = z.object({
  platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
  account_id: z.string().min(1, 'Account ID required').max(200),
  personal_link: z.string().url().optional(),
  display_name: z.string().max(200).optional(),
  is_primary: z.boolean().optional().default(false),
  type: z.enum(['personal', 'work']).optional(),
  is_active: z.boolean().optional().default(true),
});

/**
 * Company Entity Schema
 */
export const CompanyEntitySchema = z
  .object({
    name: z.string().min(1, 'Company name is required').max(200).optional(),
    company_name: z
      .string()
      .min(1, 'Company name is required')
      .max(200)
      .optional(),
    domain: z.string().optional(),
    website: z.string().url().optional().or(z.literal('')),
    industry: z.string().optional(),
    size: z
      .enum(['startup', 'small', 'medium', 'large', 'enterprise'])
      .optional(),
    founded: z.number().optional(),
    founded_year: z.number().min(1800).max(new Date().getFullYear()).optional(),
    employee_count: z.number().min(0).optional(),
    description: z.string().optional(),
  })
  .refine((data) => data.name || data.company_name, {
    message: 'Either name or company_name is required',
    path: ['name'],
  });

// ============================================================================
// Validation Error Formatting
// ============================================================================

/**
 * Format Zod errors for user-friendly display
 */
export function formatZodErrors(error: z.ZodError): {
  fieldErrors: Record<string, string[]>;
  errorCount: number;
  generalErrors: string[];
} {
  const fieldErrors: Record<string, string[]> = {};
  const generalErrors: string[] = [];
  let errorCount = 0;

  error.issues.forEach((err) => {
    errorCount++;

    if (err.path.length === 0) {
      // General error (no specific field)
      generalErrors.push(err.message);
    } else {
      // Field-specific error
      const fieldPath = err.path.join('.');

      if (!fieldErrors[fieldPath]) {
        fieldErrors[fieldPath] = [];
      }

      fieldErrors[fieldPath].push(err.message);
    }
  });

  return { fieldErrors, errorCount, generalErrors };
}

/**
 * Validate and transform contact form data
 */
export function validateContactFormData(
  data: unknown,
  context: ValidationContext = {}
): {
  success: boolean;
  data?: ContactFormData;
  fieldErrors?: Record<string, string[]>;
  generalErrors?: string[];
  errorCount?: number;
} {
  const schema = createContactFormSchema(context);
  const result = schema.safeParse(data);

  if (result.success) {
    return {
      success: true,
      data: result.data,
    };
  } else {
    const formatted = formatZodErrors(result.error);
    return {
      success: false,
      ...formatted,
    };
  }
}
