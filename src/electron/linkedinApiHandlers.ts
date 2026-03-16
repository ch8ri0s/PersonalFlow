/**
 * LinkedIn API Handlers
 * Request handlers for LinkedIn Chrome extension API routes.
 * Extracted from linkedinApiServer.ts for file-size compliance.
 */

import { z } from 'zod';
import { logger } from '../utils/logger';

// Zod schemas for request validation
export const contactDataSchema = z.object({
  first_name: z.string().min(1, 'first_name is required'),
  last_name: z.string().min(1, 'last_name is required'),
  email: z.string().email().optional(),
  emails: z
    .array(
      z.union([
        z.string().email(),
        z.object({
          address: z.string().email(),
          type: z.string().optional(),
          is_primary: z.boolean().optional(),
        }),
      ])
    )
    .optional(),
  phone: z.string().optional(),
  phones: z
    .array(
      z.union([
        z.string(),
        z.object({
          number: z.string(),
          type: z.string().optional(),
          is_primary: z.boolean().optional(),
          country_code: z.string().optional(),
        }),
      ])
    )
    .optional(),
  job_title: z.string().optional(),
  company: z.string().optional(),
  linkedin_url: z.string().url().optional(),
  location: z.string().optional(),
  profile_photo_url: z.string().url().optional(),
  company_logo_url: z.string().url().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  source: z.string().optional(),
});

const contactImportSchema = z.object({
  contact_data: contactDataSchema,
  duplicate_handling: z
    .enum(['check', 'skip', 'create_anyway'])
    .default('check'),
});

const batchImportSchema = z.object({
  contacts: z.array(contactDataSchema).min(1).max(100),
  duplicate_handling: z
    .enum(['check', 'skip', 'create_anyway'])
    .default('skip'),
});

// Types for service callbacks
export type CreateContactFn = (options: any) => Promise<any>;
export type SearchByLinkedinUrlFn = (url: string) => Promise<any>;
export type SearchByNameFn = (
  firstName: string,
  lastName: string
) => Promise<any>;
export type UpdateContactFn = (contactId: string, options: any) => Promise<any>;

/**
 * Normalize email/phone arrays from mixed string/object to object-only.
 */
function normalizeEmails(emails: any[] | undefined) {
  return emails?.map((e: any) =>
    typeof e === 'string' ? { address: e, is_primary: false } : e
  );
}

function normalizePhones(phones: any[] | undefined) {
  return phones?.map((p: any) =>
    typeof p === 'string' ? { number: p, is_primary: false } : p
  );
}

/**
 * Single contact import handler
 */
export async function handleContactImport(
  body: any,
  createContact: CreateContactFn,
  _searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  const parsed = contactImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const { contact_data, duplicate_handling } = parsed.data;

  try {
    const result = await createContact({
      contact_data: {
        ...contact_data,
        emails: normalizeEmails(contact_data.emails),
        phones: normalizePhones(contact_data.phones),
      },
      auto_deduplicate: duplicate_handling === 'check',
      skip_deduplication: duplicate_handling === 'create_anyway',
      create_relations: true,
    });

    if (!result.success) {
      return {
        status: 500,
        body: {
          success: false,
          error: result.error || 'Contact creation failed',
        },
      };
    }

    return {
      status: 200,
      body: {
        success: true,
        data: {
          contact: result.data.contact,
          was_merged: result.data.was_merged,
          duplicates_found: result.data.duplicates_found || [],
          is_new:
            !result.data.was_merged &&
            (result.data.duplicates_found || []).length === 0,
        },
      },
    };
  } catch (error) {
    logger.error('LinkedIn contact import error', {
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    return {
      status: 500,
      body: { success: false, error: 'Internal server error' },
    };
  }
}

/**
 * Batch contact import handler
 */
export async function handleBatchImport(
  body: any,
  createContact: CreateContactFn,
  _searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  const parsed = batchImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const { contacts, duplicate_handling } = parsed.data;
  const results: Array<{ name: string; status: string; id?: string }> = [];
  let imported = 0;
  let skipped = 0;
  const duplicates: Array<{ name: string; match_reason: string }> = [];

  for (const contact of contacts) {
    try {
      const result = await createContact({
        contact_data: {
          ...contact,
          emails: normalizeEmails(contact.emails),
          phones: normalizePhones(contact.phones),
        },
        auto_deduplicate: duplicate_handling !== 'create_anyway',
        skip_deduplication: duplicate_handling === 'create_anyway',
        create_relations: true,
      });

      const name = `${contact.first_name} ${contact.last_name}`;
      if (result.success) {
        if (result.data.was_merged) {
          results.push({ name, status: 'merged', id: result.data.contact?.id });
          imported++;
        } else if (
          (result.data.duplicates_found || []).length > 0 &&
          duplicate_handling === 'skip'
        ) {
          results.push({ name, status: 'skipped_duplicate' });
          duplicates.push({ name, match_reason: 'existing_contact' });
          skipped++;
        } else {
          results.push({
            name,
            status: 'created',
            id: result.data.contact?.id,
          });
          imported++;
        }
      } else {
        results.push({ name, status: 'error' });
        skipped++;
      }
    } catch {
      const name = `${contact.first_name} ${contact.last_name}`;
      results.push({ name, status: 'error' });
      skipped++;
    }
  }

  return {
    status: 200,
    body: { success: true, data: { imported, skipped, duplicates, results } },
  };
}

/**
 * Duplicate check handler
 */
export async function handleDuplicateCheck(
  linkedinUrl: string,
  searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  if (!linkedinUrl) {
    return {
      status: 400,
      body: { success: false, error: 'linkedin_url parameter is required' },
    };
  }

  try {
    const result = await searchByLinkedinUrl(linkedinUrl);
    if (result && result.id) {
      return {
        status: 200,
        body: {
          exists: true,
          contact: {
            id: result.id,
            first_name: result.properties?.first_name,
            last_name: result.properties?.last_name,
          },
        },
      };
    }
    return { status: 200, body: { exists: false } };
  } catch (error) {
    logger.error('LinkedIn duplicate check error', {
      error: (error as Error).message,
      linkedinUrl,
    });
    return {
      status: 500,
      body: { success: false, error: 'Duplicate check failed' },
    };
  }
}

/**
 * Name lookup handler — find existing contact by first+last name
 */
export async function handleNameLookup(
  firstName: string,
  lastName: string,
  searchByName: SearchByNameFn
): Promise<{ status: number; body: any }> {
  if (!firstName || !lastName) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'first_name and last_name parameters are required',
      },
    };
  }

  try {
    const results = await searchByName(firstName, lastName);
    if (results && results.length > 0) {
      const contact = results[0];
      return {
        status: 200,
        body: {
          found: true,
          contact: {
            id: contact.id,
            first_name: contact.properties?.first_name,
            last_name: contact.properties?.last_name,
            job_title: contact.properties?.job_title,
            company: contact.properties?.company,
            linkedin_url: contact.properties?.linkedin_url,
          },
        },
      };
    }
    return { status: 200, body: { found: false } };
  } catch (error) {
    logger.error('LinkedIn name lookup error', {
      error: (error as Error).message,
    });
    return {
      status: 500,
      body: { success: false, error: 'Name lookup failed' },
    };
  }
}

/**
 * Contact update handler — update an existing contact
 */
export async function handleContactUpdate(
  contactId: string,
  body: any,
  updateContact: UpdateContactFn
): Promise<{ status: number; body: any }> {
  const parsed = contactDataSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const contactData = parsed.data;

  try {
    const result = await updateContact(contactId, {
      contact_data: { ...contactData, emails: undefined, phones: undefined },
      add_emails: normalizeEmails(contactData.emails),
      add_phones: normalizePhones(contactData.phones),
    });

    if (!result.success) {
      return {
        status: 500,
        body: {
          success: false,
          error: result.error || 'Contact update failed',
        },
      };
    }

    return {
      status: 200,
      body: {
        success: true,
        data: { contact: result.data?.contact, updated: true },
      },
    };
  } catch (error) {
    logger.error('LinkedIn contact update error', {
      error: (error as Error).message,
      contactId,
    });
    return {
      status: 500,
      body: { success: false, error: 'Internal server error' },
    };
  }
}
